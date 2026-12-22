#!/usr/bin/env python3
"""Rebuild ../forecast_dashboard_template.html from the editable sources in src/.

    python src/build_template.py

Inputs (all in this folder):
  dash_shell.html   page skeleton: <head>, CSS, header, controls, card containers
  echarts.min.js    Apache ECharts 5.6.0 (Apache-2.0), bundled inline for offline use
  dash_app.js       dashboard logic: reads window.__FORECAST_DATA__ and draws everything

The data placeholder /*__FORECAST_DATA_JSON__*/null is filled by forecast_renderer.py.
"""
from pathlib import Path

SRC = Path(__file__).resolve().parent
OUT = SRC.parent / "forecast_dashboard_template.html"
PLACEHOLDER = "/*__FORECAST_DATA_JSON__*/null"


def build() -> Path:
    close = "<" + "/script>"
    shell = (SRC / "dash_shell.html").read_text(encoding="utf-8")
    ech = (SRC / "echarts.min.js").read_text(encoding="utf-8")
    app = (SRC / "dash_app.js").read_text(encoding="utf-8")
    tpl = (
        shell
        + "\n<script>\n" + ech + "\n" + close
        + "\n<script>\nwindow.__FORECAST_DATA__ = " + PLACEHOLDER + ";\n" + close
        + "\n<script>\n" + app + "\n" + close
        + "\n</body>\n</html>\n"
    )
    if tpl.count(PLACEHOLDER) != 1:
        raise SystemExit("expected exactly one data placeholder in the built template")
    OUT.write_text(tpl, encoding="utf-8")
    return OUT


if __name__ == "__main__":
    print("built", build())
