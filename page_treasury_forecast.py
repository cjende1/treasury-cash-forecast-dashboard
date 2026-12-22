"""
Monthly Cash Flow Forecast vs. Prior: drop-in Streamlit page
============================================================
Renders the offline, self-contained dark-mode Apache ECharts dashboard
(forecast_dashboard_template.html) from ONE JSON payload that follows
DATA_CONTRACT.md.

The page does no forecast math. Any Python calculation engine can feed it:
pass the dict your engine produces (mapped to DATA_CONTRACT.md) as data_dict.
If no dict is given, the bundled synthetic sample_data.json is shown.

Standalone preview:
    streamlit run page_treasury_forecast.py

Inside an existing Streamlit app (e.g. Cash_Forecast_Manager) or Databricks Apps:
    from page_treasury_forecast import render_treasury_forecast_page
    render_treasury_forecast_page(my_forecast_payload_dict)

Requires: streamlit (no network access; ECharts is bundled inline in the template).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, Optional

import streamlit as st
import streamlit.components.v1 as components

from forecast_renderer import build_dashboard_html, validate_payload  # noqa: F401  (re-exported)

BASE_DIR = Path(__file__).resolve().parent
SAMPLE_DATA_PATH = BASE_DIR / "sample_data.json"


def load_sample_data() -> Dict[str, Any]:
    """Load the bundled synthetic sample payload."""
    return json.loads(SAMPLE_DATA_PATH.read_text(encoding="utf-8"))


def render_treasury_forecast_page(
    data_dict: Optional[Dict[str, Any]] = None,
    height: int = 2400,
    show_validation: bool = True,
) -> None:
    """Render the Monthly Cash Flow Forecast vs. Prior dashboard.

    Parameters
    ----------
    data_dict:
        Any dict matching DATA_CONTRACT.md (e.g. the mapped output of your own
        Daily Master forecast engine). None falls back to sample_data.json.
    height:
        Iframe height in pixels (default 2400).
    show_validation:
        Show a Streamlit warning listing contract problems, if any.
    """
    data = data_dict if data_dict is not None else load_sample_data()
    if show_validation:
        problems = validate_payload(data)
        if problems:
            st.warning("Forecast payload does not fully match DATA_CONTRACT.md:\n\n- " + "\n- ".join(problems))
    components.html(build_dashboard_html(data), height=height, scrolling=True)


if __name__ == "__main__":
    st.set_page_config(page_title="Monthly Cash Flow Forecast vs. Prior", layout="wide", initial_sidebar_state="collapsed")
    render_treasury_forecast_page()
