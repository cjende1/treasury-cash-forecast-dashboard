# Monthly Cash Flow Forecast vs. Prior Dashboard

An offline, dark-mode, fully interactive **Monthly Cash Flow Forecast vs. Prior Forecast** variance
dashboard for corporate treasury, built with **Python + Apache ECharts 5.6.0 bundled inline**
(zero CDN / network requests), plus a drop-in **Streamlit** page that also runs on Databricks Apps.

It compares two monthly forecast cycles (e.g. *Current: Dec 2026 Cycle* vs. *Prior: Nov 2026 Cycle*)
over a rolling 12-month horizon for **Consolidated**, **Onshore** and **Offshore**, and is designed to
sit next to a static PDF forecast package: review live in the browser, then use **Export PDF Snapshot**
(print → Save as PDF) for the frozen record.

The dashboard is a **pure view**: it renders one JSON payload (see [`DATA_CONTRACT.md`](DATA_CONTRACT.md)).
Keep your own shared-drive / OneDrive Daily Master loaders and forecast logic, and simply map their
output to that contract. `forecast_engine.py` is only an optional synthetic reference generator.

## Features

- **Controls:** entity pills (Consolidated / Onshore / Offshore) and period selector (FY, Q1–Q4, Jan–Dec).
- **Live what-if bar:** delay Q4 debt issuance by one month, pause Q3 share buybacks, operating receipts stress (−10% … +10%); recalculates KPIs and overlays a dashed What-If Scenario line.
- **5 KPI cards with micro-sparklines:** ending cash, net cash flow variance, minimum liquidity cushion vs. policy floor, timing vs. permanent split, total available liquidity.
- **Variance waterfall (Prior → Current ending cash)** with Period / Cumulative YTD toggle and opening carry-in.
- **12-month ending-cash trajectory:** Current vs. Prior lines, shaded variance gap, dashed minimum liquidity floor, optional scenario line.
- **Timing shift vs. permanent variance:** monthly variance bars + cumulative variance line, so a shift that reverses (e.g. −$220M in March, +$220M in April) is visible as timing, not a shortfall.
- **Total liquidity & funding headroom** stacked view (ending cash + committed headroom).
- **Heatmapped variance matrix:** full cash flow statement (Beginning → Operating → Investing → Financing → Ending) with `$ Variance | Current | Prior` toggle and hover driver notes.
- **1-click Export PDF Snapshot** via the browser print dialog and print stylesheet.
- Header title, desk, cycle names and scenario labels are configurable from the JSON.

## Print Ready & light PDF (Save as PDF)

The dashboard opens in the dark theme. To get a light-background PDF:

1. *(Optional preview)* Click **Print Ready** (top right, next to **Export PDF Snapshot**). The screen
   switches to a light, print-friendly theme with the same layout and numbers; the button label changes to
   **Dark Theme**, and clicking it returns to the dark theme.
2. Click **Export PDF Snapshot** (or press Ctrl+P / Cmd+P).
3. In the browser print dialog, set **Destination** to **Save as PDF** and click **Save**.
   Keep **Background graphics** enabled so the light card and heatmap colours are kept.

The PDF always uses the light palette, whether or not **Print Ready** was clicked: the print stylesheet
applies the light colours, and the charts are re-coloured to the light palette just before printing and
restored afterwards. Everything stays offline.

## Architecture (decoupled visual layer)

```
  Daily Master / forecast files (OneDrive, SharePoint or local)      <- your existing loaders, unchanged
                 |
                 v
  Your Python forecast logic  --->  adapter  --->  forecast_data.json   (DATA_CONTRACT.md)
                                   (small mapping)        |
                                                          v
                              forecast_renderer.validate_payload()  +  render_dashboard()
                                                          |
                                                          v
                    forecast_dashboard_template.html  (offline ECharts view, JSON injected)
                          |                                   |
                          v                                   v
          forecast_dashboard_preview.html        page_treasury_forecast.py (Streamlit /
             (standalone, any browser)            Cash_Forecast_Manager / Databricks Apps)

  Template sources (optional to touch):  src/dash_shell.html + src/echarts.min.js + src/dash_app.js
                                         --(python src/build_template.py)-->  forecast_dashboard_template.html
```

## Files

| File | Purpose |
|---|---|
| `forecast_dashboard_template.html` | Self-contained offline dashboard (ECharts inline). Contains the placeholder `/*__FORECAST_DATA_JSON__*/null`. |
| `forecast_renderer.py` | `validate_payload()`, `render_dashboard()`, `build_dashboard_html()` and `build_payload_from_snapshots()` for tidy Parquet snapshots. |
| `page_treasury_forecast.py` | Drop-in Streamlit page: `render_treasury_forecast_page(data_dict=None)`. |
| `forecast_engine.py` | **Optional** synthetic generator: writes the sample snapshots, `sample_data.json` and the preview HTML. |
| `sample_data.json` | Synthetic 12-month sample payload (two forecast cycles). |
| `sample_snapshots/` | Synthetic `snapshot_prior.parquet` and `snapshot_current.parquet` (tidy long format). |
| `src/` | Editable template sources and `build_template.py`. |
| `DATA_CONTRACT.md` | Exact JSON schema, reconciliation rules, snapshot format and a Python adapter skeleton. |

## Quick start

```bash
pip install -r requirements.txt

# 1) Standalone HTML: validate the sample payload and render a self-contained dashboard
python forecast_renderer.py --data sample_data.json --out forecast_dashboard_preview.html
# then open forecast_dashboard_preview.html in any browser (works offline)

# 2) Streamlit
streamlit run page_treasury_forecast.py
```

With no data passed in, the Streamlit page shows the synthetic `sample_data.json`.

To regenerate the synthetic sample itself: `python forecast_engine.py`.

## Wiring real Daily Master Parquet snapshots

If you save one Parquet snapshot per forecast cycle in the tidy format described in
`DATA_CONTRACT.md` §8 (`entity, month, line_key, amount_usd_m`, optional `cycle`):

```python
from forecast_renderer import build_payload_from_snapshots, validate_payload, render_dashboard

payload = build_payload_from_snapshots(
    "snapshots/snapshot_prior.parquet",
    "snapshots/snapshot_current.parquet",
    # optional: rename your own keys / entities to the contract names
    # line_key_map={"Customer Receipts": "collections"}, entity_map={"US": "Onshore"},
    # optional driver commentary and timing tags (DATA_CONTRACT.md section 6)
    # notes=my_notes, tags=my_tags,
)
payload["meta"]["synthetic"] = False
assert validate_payload(payload) == [], validate_payload(payload)
render_dashboard(payload, "forecast_dashboard.html")
```

Or from the command line:

```bash
python forecast_renderer.py --prior snapshots/snapshot_prior.parquet --current snapshots/snapshot_current.parquet --out forecast_dashboard.html
```

If your Daily Master has a different layout (wide monthly forecast, Excel workbook, etc.), keep your
existing loader and build the payload dict directly with the adapter skeleton in `DATA_CONTRACT.md` §9.

## Plug into an existing Streamlit app

```python
from page_treasury_forecast import render_treasury_forecast_page

# your_payload: dict produced by YOUR forecast engine, mapped to DATA_CONTRACT.md
render_treasury_forecast_page(your_payload)
```

## Ready-to-Paste Prompt for Your Local AI Agent

```text
Please add the Monthly Cash Flow Forecast vs. Prior dashboard from this repository to our existing
Streamlit Cash_Forecast_Manager app.

Rules:
1. Keep our existing shared-drive / OneDrive Daily Master loaders and our existing forecast logic
   exactly as they are. Do NOT replace them with forecast_engine.py (that file is only an optional
   synthetic reference generator).
2. Use forecast_dashboard_template.html (offline dark-mode Apache ECharts), forecast_renderer.py and
   page_treasury_forecast.py as the visual layer. Do not edit the HTML/JS.
3. Write a small adapter (see DATA_CONTRACT.md sections 8 and 9) that converts OUR prior-cycle and
   current-cycle Daily Master forecast snapshots into the JSON payload described in DATA_CONTRACT.md:
   meta, lines, flow_keys, groups, prior, current, and optionally notes, tags and scenarios.
   Amounts are USD millions, inflows positive and outflows negative; every series has 12 monthly values;
   entities are Consolidated, Onshore and Offshore, with Consolidated = Onshore + Offshore.
4. Validate with validate_payload(payload) from forecast_renderer.py; it must return an empty list.
   Fix mapping issues it reports (roll-forward, subtotals, consolidation) before rendering.
5. Add a new page that calls render_treasury_forecast_page(payload).
6. Set labels locally via payload["meta"]["prior_cycle"], ["current_cycle"], ["title"] and ["desk"],
   and set payload["meta"]["synthetic"] = False for real data.
7. Keep everything offline: do not add CDN links or network calls to the dashboard.
```

## Data

All sample data in this repository is fully synthetic. No real Daily Master files, forecasts or
account information are included.

## License note

Apache ECharts is bundled inline and is licensed under the Apache License 2.0.

## Tax drill-down and Budget 2027 (budget-only mode)

- `forecast_dashboard_tax_drill_preview.html` — vs-prior mockup with the Income Taxes drill-down (synthetic).
- `forecast_dashboard_budget_2027_preview.html` — the same dashboard in **budget-only mode** on the synthetic
  `sample_data_budget_2027.json` (no prior, no variance).
- Budget-only mode is selected by the data: `meta.comparison: "none"`, or `meta.scenario: "budget"`,
  or no top-level `prior`. See DATA_CONTRACT.md §11–§12.

Rebuild:

```bash
python src/assemble.py          # dash_app_base.js + budget_detect.js + drill.js + budget_views.js -> dash_app.js
python src/build_template.py    # -> forecast_dashboard_template.html
python make_tax_sample.py       # -> sample_data_tax.json
python make_budget_sample.py    # -> sample_data_budget_2027.json
python forecast_renderer.py --data sample_data_tax.json --out forecast_dashboard_tax_drill_preview.html
python forecast_renderer.py --data sample_data_budget_2027.json --out forecast_dashboard_budget_2027_preview.html
```
