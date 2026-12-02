"""A running workbench owns independent figure sessions from any number of scripts."""

from __future__ import annotations

import hashlib
import json
import os
import secrets
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from molplot.host.figures import load_script
from molplot.host.session import Session


class FigureNotFound(LookupError):
    pass


@dataclass
class FigureEntry:
    id: str
    title: str
    session: Session
    cwd: str

    def metadata(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "title": self.title,
            "script": self.session.script,
            "revision": self.session.engine.revision(),
        }


class Workspace:
    """Serialize Matplotlib's process-global state, while keeping every figure's edits and rc independent."""

    def __init__(self, session: Session | None = None) -> None:
        self.lock = threading.RLock()
        self.token = secrets.token_urlsafe(32)
        self.instance_id = secrets.token_hex(16)
        self.entries: dict[str, FigureEntry] = {}
        self.revision = 0
        if session is not None:
            self._entry(
                session,
                Path(session.script).stem if session.script else "Figure",
                os.getcwd(),
            )

    def _entry(self, session: Session, title: str, cwd: str) -> FigureEntry:
        entry = FigureEntry(secrets.token_hex(12), title, session, cwd)
        self.entries[entry.id] = entry
        self.revision += 1
        return entry

    def catalog(self) -> dict[str, Any]:
        with self.lock:
            return {
                "service": "molplot",
                "instanceId": self.instance_id,
                "revision": self.revision,
                "figures": [entry.metadata() for entry in self.entries.values()],
            }

    def add_scripts(
        self, scripts: list[str], cwd: str | None = None
    ) -> list[dict[str, Any]]:
        import matplotlib as mpl
        import matplotlib.pyplot as plt

        with self.lock:
            previous_cwd = os.getcwd()
            before = set(plt.get_fignums())
            staged: list[tuple[Session, str, str]] = []
            directory = str(Path(cwd or previous_cwd).resolve(strict=True))
            try:
                for script in scripts:
                    os.chdir(directory)
                    path = Path(script).resolve(strict=True)
                    document = None
                    working_dir = directory
                    if path.name.endswith(".molplot.json"):
                        document = json.loads(path.read_bytes())
                        if (
                            not isinstance(document, dict)
                            or document.get("format") != "molplot.matplotlib/1"
                        ):
                            raise ValueError(f"Unknown MolPlot document format: {path}")
                        working_dir = str(Path(document["cwd"]).resolve(strict=True))
                        os.chdir(working_dir)
                        path = Path(document["script"]).resolve(strict=True)
                    source = path.read_bytes()
                    fingerprint = hashlib.sha256(source).hexdigest()
                    if document is not None and document.get("sha256") != fingerprint:
                        raise ValueError(f"Source script changed: {path}")
                    with mpl.rc_context():
                        figs = load_script(str(path), source=source)
                        if document is not None and document.get(
                            "figureIndex"
                        ) not in range(len(figs)):
                            raise ValueError(f"Saved figure is missing from {path}.")
                        for index, fig in enumerate(figs):
                            if (
                                document is not None
                                and index != document["figureIndex"]
                            ):
                                plt.close(fig)
                                continue
                            session = Session(
                                fig, str(path), index, source_hash=fingerprint
                            )
                            initial = session.result_payload("load")
                            session.figure_signature = hashlib.sha256(
                                json.dumps(
                                    [
                                        fig.get_label(),
                                        initial.get("datasets", []),
                                        [
                                            (
                                                ax.get_title(),
                                                ax.get_xlabel(),
                                                ax.get_ylabel(),
                                            )
                                            for ax in fig.axes
                                        ],
                                    ],
                                    sort_keys=True,
                                    separators=(",", ":"),
                                ).encode()
                            ).hexdigest()
                            if document is not None:
                                if session.figure_signature != document.get(
                                    "figureSignature"
                                ):
                                    raise ValueError(
                                        f"Figure {index + 1} or its input data changed in {path}."
                                    )
                                session.replay(document["edits"])
                            title = fig.get_label() or next(
                                (ax.get_title() for ax in fig.axes if ax.get_title()),
                                "",
                            )
                            staged.append(
                                (
                                    session,
                                    title or f"{path.stem} · {index + 1}",
                                    working_dir,
                                )
                            )
            except BaseException:
                for number in set(plt.get_fignums()) - before:
                    plt.close(number)
                raise
            finally:
                os.chdir(previous_cwd)
            return [
                self._entry(session, title, working_dir).metadata()
                for session, title, working_dir in staged
            ]

    @contextmanager
    def operation(self, figure_id: str | None = None) -> Iterator[FigureEntry]:
        import matplotlib as mpl

        with self.lock:
            entry = (
                self.entries.get(figure_id)
                if figure_id
                else next(iter(self.entries.values()), None)
            )
            if entry is None:
                raise FigureNotFound(figure_id or "No figures in this workbench")
            previous_cwd = os.getcwd()
            try:
                os.chdir(entry.cwd)
                with mpl.rc_context(rc=entry.session.rc):
                    yield entry
            finally:
                os.chdir(previous_cwd)
