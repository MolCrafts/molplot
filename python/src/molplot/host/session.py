"""An editable Matplotlib figure session, reused by the multi-figure host."""

from __future__ import annotations

import hashlib
import logging
import threading
from pathlib import Path
from typing import Any

from molplot.engines.matplotlib import MatplotlibEngine
from molplot.host.style import (
    LATEX_HINT,
    SCRIPT_SOURCE,
    StyleError,
    apply_source,
    disable_usetex,
    is_latex_error,
)
from molplot.host.style import payload as style_payload
from molplot.semantic import Node
from molplot.semantic.codec import (
    apply_result_to_json,
    command_from_json,
    render_result_to_json,
)
from molplot.semantic.engine import fail, ok, render_result

logger = logging.getLogger(__name__)


def _targets(root: Node, path: tuple = ()):
    path = (*path, (root.role, root.label))
    yield root.id, path
    for child in root.children:
        yield from _targets(child, path)


class Session:
    def __init__(
        self,
        fig: Any,
        script: str | None,
        figure_index: int | None = None,
        *,
        source_hash: str | None = None,
    ) -> None:
        import matplotlib as mpl

        self.rc = mpl.rcParams.copy()
        self.figure_index = figure_index
        self.engine = MatplotlibEngine(fig)
        self.script = script
        self.source_hash = source_hash
        self.figure_signature: str | None = None
        self.edits: list[dict] = []
        self.cursor = 0
        self.unversioned_style_requests: set[str] = set()
        # A native checkpoint at the beginning and after each script style reload.
        # Property edits between checkpoints only retain their small commands.
        self.checkpoints: dict[int, tuple] = {}
        self.lock = threading.Lock()
        self.style_source = SCRIPT_SOURCE
        self.style_name = SCRIPT_SOURCE

    @property
    def stem(self) -> str:
        if self.script:
            stem = Path(self.script).stem
            return (
                f"{stem}-{self.figure_index + 1}"
                if self.figure_index is not None
                else stem
            )
        return "figure"

    def _decorate(self, payload: dict[str, Any]) -> dict[str, Any]:
        payload["script"] = self.script
        payload["canSave"] = self.source_hash is not None
        payload["history"] = {
            "canUndo": self.cursor > 0 and 0 in self.checkpoints,
            "canRedo": self.cursor < len(self.edits),
        }
        payload["figureCount"] = len(getattr(self.engine, "_figs", [None]))
        payload.update(self.engine.workbench_extras())
        payload["style"] = style_payload(self.style_source, self.style_name)
        return payload

    def _render_json(self, request_id: str) -> dict[str, Any]:
        try:
            return render_result_to_json(render_result(self.engine, request_id))
        except Exception as exc:
            if not is_latex_error(exc):
                raise
            disable_usetex()
            return render_result_to_json(render_result(self.engine, request_id))

    def result_payload(self, request_id: str) -> dict[str, Any]:
        return self._decorate(self._render_json(request_id))

    def document(self) -> dict:
        if self.source_hash is None:
            raise ValueError(
                "Open the source script with molplot serve to save this figure."
            )
        return {
            "format": "molplot.matplotlib/1",
            "script": self.script,
            "sha256": self.source_hash,
            "figureSignature": self.figure_signature,
            "figureIndex": self.figure_index,
            "edits": self.edits[: self.cursor],
        }

    def _checkpoint(self) -> tuple:
        return (
            self.engine.fork(self.engine.revision()),
            self.rc.copy(),
            self.style_source,
            self.style_name,
        )

    def apply(self, raw: dict, request_id: str) -> dict:
        kind = raw.get("type", "set")
        base = raw.get("baseRevision")
        unversioned_style = kind == "style" and base is None
        if (unversioned_style and request_id in self.unversioned_style_requests) or (
            not unversioned_style and base != self.engine.revision()
        ):
            return apply_result_to_json(
                fail(request_id, "stale_revision", "Figure has changed.")
            )
        if kind in ("undo", "redo"):
            return self._move_history(
                self.cursor + (1 if kind == "redo" else -1), request_id
            )
        entry = {**raw, "type": kind}
        if kind == "set":
            try:
                command = command_from_json(raw)
            except (KeyError, TypeError, ValueError) as exc:
                return apply_result_to_json(fail(request_id, "invalid_value", str(exc)))
            paths = dict(_targets(self.engine.reflect().root))
            entry["target"] = paths.get(command.node_id)
        elif kind != "style":
            return apply_result_to_json(
                fail(request_id, "invalid_value", "Unknown figure command.")
            )

        needs_checkpoint = (
            self.cursor == 0 or self.edits[self.cursor - 1]["type"] == "style"
        )
        if needs_checkpoint and self.cursor not in self.checkpoints:
            try:
                self.checkpoints[self.cursor] = self._checkpoint()
            except Exception:
                # User Figure subclasses may contain native resources that cannot be copied.
                logger.warning("Figure cannot be copied for undo", exc_info=True)
        if kind == "style":
            result = self.apply_style(
                request_id,
                raw.get("source") or "",
                raw.get("name") or "",
                raw.get("rc"),
            )
        else:
            result = apply_result_to_json(self.engine.apply(command, request_id))
        if result.get("ok"):
            if unversioned_style:
                self.unversioned_style_requests.add(request_id)
            self.edits[self.cursor :] = [entry]
            self.checkpoints = {
                i: checkpoint
                for i, checkpoint in self.checkpoints.items()
                if i <= self.cursor
            }
            self.cursor += 1
            self._decorate(result["result"])
        return result

    def _move_history(self, cursor: int, request_id: str) -> dict:
        import matplotlib as mpl
        import matplotlib.pyplot as plt

        if not 0 <= cursor <= len(self.edits) or not self.checkpoints:
            return apply_result_to_json(
                fail(request_id, "invalid_value", "No history at this position.")
            )
        try:
            if (
                self.cursor
                and self.edits[self.cursor - 1]["type"] == "style"
                and self.cursor not in self.checkpoints
            ):
                self.checkpoints[self.cursor] = self._checkpoint()
            start = max(i for i in self.checkpoints if i <= cursor)
            base, rc, source, name = self.checkpoints[start]
            # Replaying into an isolated figure keeps a failed restore invisible.
            engine = base.fork(self.engine.revision() + 1)
            with mpl.rc_context(rc=rc):
                for step in self.edits[start:cursor]:
                    if step["type"] != "set":
                        raise ValueError("Missing style checkpoint.")
                    cmd = command_from_json({**step, "baseRevision": engine.revision()})
                    changed = engine.apply(cmd, request_id)
                    if not changed.ok:
                        raise ValueError(changed.error.message)
                rendered = render_result(engine, request_id)
        except Exception as exc:  # noqa: BLE001 -- native Artist restore failures become command errors.
            return apply_result_to_json(fail(request_id, "apply_failed", str(exc)))
        for old in self.engine._figs:
            plt.close(old)
        self.engine, self.rc, self.style_source, self.style_name = (
            engine,
            rc.copy(),
            source,
            name,
        )
        mpl.rcParams.update(rc)
        self.cursor = cursor
        result = apply_result_to_json(ok(request_id, rendered))
        self._decorate(result["result"])
        return result

    def replay(self, edits: list) -> None:
        """Replay a saved document into a new, unpublished session."""
        for number, step in enumerate(edits, start=1):
            if not isinstance(step, dict) or step.get("type") not in ("set", "style"):
                raise ValueError(f"Invalid edit {number}.")
            raw = {**step, "baseRevision": self.engine.revision()}
            if step["type"] == "set":
                target = tuple(tuple(part) for part in step["target"])
                matches = [
                    node_id
                    for node_id, path in _targets(self.engine.reflect().root)
                    if path == target
                ]
                if len(matches) != 1:
                    raise ValueError(
                        f"Edit {number}: expected one match for {target!r}, found {len(matches)}."
                    )
                raw["nodeId"] = matches[0]
            applied = self.apply(raw, f"restore-{number}")
            if not applied.get("ok"):
                raise ValueError(f"Edit {number}: {applied['error']['message']}")

    def apply_style(
        self,
        request_id: str,
        source: str,
        name: str,
        rc: dict[str, Any] | None,
    ) -> dict[str, Any]:
        script = self.script
        if not script or not Path(script).is_file():
            payload = apply_result_to_json(
                fail(request_id, "apply_failed", "No figure script to reload.")
            )
            payload["script"] = self.script
            return payload
        import matplotlib as mpl
        import matplotlib.pyplot as plt

        from molplot.host.figures import load_script

        previous_rc = mpl.rcParams.copy()
        previous_source = self.style_source
        previous_name = self.style_name
        try:
            apply_source(source, name, rc if isinstance(rc, dict) else None)
            source_bytes = Path(script).read_bytes()
            figs = load_script(script, source=source_bytes)
            if self.figure_index is not None:
                if self.figure_index >= len(figs):
                    for fig in figs:
                        plt.close(fig)
                    raise RuntimeError("The script no longer creates this figure.")
                chosen = figs[self.figure_index]
                for fig in figs:
                    if fig is not chosen:
                        plt.close(fig)
                figs = [chosen]
        except StyleError as exc:
            mpl.rcParams.update(previous_rc)
            self.style_source = previous_source
            self.style_name = previous_name
            payload = apply_result_to_json(fail(request_id, exc.code, exc.message))
            payload["script"] = self.script
            return payload
        except Exception as exc:  # noqa: BLE001 -- user scripts and renderers can raise any exception.
            mpl.rcParams.update(previous_rc)
            self.style_source = previous_source
            self.style_name = previous_name
            if is_latex_error(exc):
                disable_usetex()
                payload = apply_result_to_json(
                    fail(request_id, "apply_failed", LATEX_HINT)
                )
            else:
                payload = apply_result_to_json(
                    fail(request_id, "apply_failed", str(exc))
                )
            payload["script"] = self.script
            return payload
        old_figs = list(getattr(self.engine, "_figs", []))
        new_engine = MatplotlibEngine(figs, revision=self.engine.revision() + 1)
        try:
            rendered = render_result(new_engine, request_id)
        except Exception as exc:  # noqa: BLE001 -- user scripts and renderers can raise any exception.
            mpl.rcParams.update(previous_rc)
            self.style_source = previous_source
            self.style_name = previous_name
            if is_latex_error(exc):
                disable_usetex()
                payload = apply_result_to_json(
                    fail(request_id, "apply_failed", LATEX_HINT)
                )
            else:
                payload = apply_result_to_json(
                    fail(request_id, "apply_failed", str(exc))
                )
            payload["script"] = self.script
            for fig in figs:
                try:
                    plt.close(fig)
                except Exception:
                    logger.exception("Could not close a failed style preview")
            return payload
        self.rc = mpl.rcParams.copy()
        if (
            self.source_hash
            and hashlib.sha256(source_bytes).hexdigest() != self.source_hash
        ):
            self.source_hash = None
        self.engine = new_engine
        self.style_source = source
        self.style_name = name if source != "custom" else "custom"
        for fig in old_figs:
            try:
                plt.close(fig)
            except Exception:
                logger.exception("Could not close a replaced figure")
        payload = apply_result_to_json(ok(request_id, rendered))
        payload["script"] = self.script
        if payload.get("result"):
            self._decorate(payload["result"])
        return payload
