"""Open with molplot serve examples/figures/locality.py.

For the web, run python examples/figures/locality.py --spec and pass the
output to a molplot-chart spec attribute or molab runs figure RUN locality -.
"""

import csv
import json
import sys
from pathlib import Path

import molplot as mp


def locality():
    """Compare local and full pair contributions in two reference frames."""
    with Path(__file__).with_suffix(".csv").open(encoding="utf-8") as source:
        rows = list(csv.DictReader(source))
    pairs = list(dict.fromkeys(r["pair"] for r in rows))

    def values(frame, pair, field):
        return [
            float(r[field]) for r in rows if r["pair"] == pair and r["frame"] == frame
        ]

    def local(field):
        return values("peo", pairs[0], field)

    x = local("cutoff_A")
    y = local("local_mean_1e-10_m2_s")
    full = local("full_mean_1e-10_m2_s")[0]
    left = mp.line_spec(
        [dict(id="LI-TFS", x=x, y=y, band=dict(sd=local("local_sd_1e-10_m2_s")))],
        x_label="Cutoff distance (Å)",
        y_label="Local contribution · 局部贡献",
        x_domain=[0, 46],
        y_domain=[-100, 700],
    )
    left = mp.annotate_spec(
        left,
        [
            dict(type="rule", axis="y", at=full, label=f"Full  {full:.2f}"),
            dict(
                type="bracket",
                x=x[8],
                x2=x[8],
                y=full,
                y2=y[8],
                label=f"Δ {y[8] - full:.2f}",
            ),
        ],
    )
    groups = [
        dict(
            id=frame,
            label=label,
            values=[values(frame, p, "full_mean_1e-10_m2_s")[0] for p in pairs],
            xerr=[values(frame, p, "full_sd_1e-10_m2_s")[0] for p in pairs],
        )
        for frame, label in [("peo", "PEO frame"), ("system", "System frame")]
    ]
    right = mp.interval_spec(
        pairs,
        groups,
        labels=True,
        x_label="Full contribution · 总贡献",
        x_domain=[-380, 550],
    )
    right = mp.annotate_spec(
        right,
        [
            dict(type="span", axis="y", at=pairs[0], end=pairs[0], opacity=0.06),
            dict(type="rule", axis="x", at=0),
        ],
    )
    return mp.panels_spec(
        [
            dict(spec=left, title="LI–TFS by cutoff", ratio=1.15),
            dict(spec=right, title="Pair contributions"),
        ],
        title="Ion transport in PEO · 离子输运",
        subtitle="Locality and reference-frame dependence",
        caption="Band and bars show ±1 SD. Contributions in 10⁻¹⁰ m² s⁻¹.",
        width=360,
    )


spec = locality()
if __name__ == "__main__" and "--spec" in sys.argv:
    print(json.dumps(spec, ensure_ascii=False))
else:
    fig, axes = mp.render(spec)
