# Data Contract — Monthly Cash Flow Forecast vs. Prior

`forecast_dashboard_template.html` is a **pure view**. It does no forecast data preparation; it renders
exactly one JSON object (available inside the template as `window.__FORECAST_DATA__`). Produce that
object with **your own** Daily Master loaders and forecast logic, map it to the shape below, and inject
it in place of the placeholder `/*__FORECAST_DATA_JSON__*/null`. `forecast_renderer.py` and the
Streamlit page `page_treasury_forecast.py` do the injection for you.

The bundled `sample_data.json` is a complete, valid example of this contract (synthetic data).

---

## 1. Top-level keys

| Key | Type | Required | Purpose |
|---|---|---|---|
| `meta` | object | **required** | Header labels, cycle names, months, entities, policy floors, headroom (see §2). |
| `lines` | list[object] | **required** | Line-item catalogue: order, labels, sections (see §3). |
| `flow_keys` | list[str] | **required** | The 10 driver (flow) line keys, in statement order (see §4). |
| `groups` | object | **required** | Which flow keys roll into Operating / Investing / Financing (see §4). |
| `prior` | object | **required** | Prior forecast cycle values, per entity, per line (see §5). |
| `current` | object | **required** | Current forecast cycle values, same shape as `prior`. |
| `notes` | object | optional | Driver commentary per cell, shown on hover (see §6). |
| `tags` | object | optional | `"timing"` / `"permanent"` tag per driver cell (see §6). |
| `scenarios` | object | optional | What-if scenario parameters and labels (see §7). |
| `verification` | object | optional | Informational only; not read by the template. |

**Units and signs.** All amounts are **USD millions** (e.g. `1820.0` = $1,820M), rounded to 0.1.
Inflows are positive, outflows negative. Balances are positive.

**Entities.** Exactly three entity keys are used everywhere: `"Consolidated"`, `"Onshore"`, `"Offshore"`.
Consolidated must equal Onshore + Offshore for every line and month (intercompany flows eliminate, so
Consolidated `intercompany` is 0). The entity names appear as the view pills.

**Months.** Exactly 12 months, index `0..11`. Every series is a list of 12 numbers.

---

## 2. `meta`

| Key | Type | Required | Notes |
|---|---|---|---|
| `title` | str | optional | Header title. Default text in the template: `"Monthly Cash Flow Forecast vs. Prior"`. |
| `desk` | str | optional | Eyebrow text, e.g. `"Corporate Treasury — Consolidated"`. |
| `prior_cycle` | str | **required** | Prior cycle label, e.g. `"Nov 2026 Cycle"`. Shown in the header badge, matrix titles and footer. |
| `current_cycle` | str | **required** | Current cycle label, e.g. `"Dec 2026 Cycle"`. |
| `unit` | str | optional | `"USD millions"`. |
| `months` | list[str] | recommended | 12 `"YYYY-MM"` strings. The year shown in period buttons, tooltips and the matrix header is taken from `months[0]`. |
| `month_labels` | list[str] | **required** | 12 short labels, e.g. `["Jan", ..., "Dec"]`. Also used as the month period selectors. |
| `quarters` | object | optional | `{"Q1": [0,1,2], "Q2": [3,4,5], "Q3": [6,7,8], "Q4": [9,10,11]}`. |
| `entities` | list[str] | recommended | `["Consolidated", "Onshore", "Offshore"]` — drives the entity pills. |
| `floors` | object | **required** | Minimum liquidity floor per entity, e.g. `{"Consolidated": 1500.0, "Onshore": 800.0, "Offshore": 700.0}`. Dashed floor line on the trajectory chart. |
| `headroom` | object | **required** | Committed revolver / CP headroom per entity (informational; the series itself is in the books). |
| `synthetic` | bool | optional | `true` shows the "Synthetic Prototype Data" badge and footer note; set `false` for real data. |
| `badge` | str | optional | Overrides the synthetic badge text. |

## 3. `lines`

List of `{"key", "label", "section", "kind"}` in statement order. `label` is shown in the variance
matrix and its tooltips. The keys are fixed (the template addresses series by key):

| key | label (sample) | section | kind |
|---|---|---|---|
| `beginning` | Beginning Cash | Balance | balance_begin |
| `collections` | Customer Collections / Receipts | Operating | flow |
| `payroll` | Payroll & Benefits | Operating | flow |
| `vendor` | Vendor AP & Operating Expenses | Operating | flow |
| `taxes` | Income Taxes | Operating | flow |
| `cfo` | Operating Cash Flow | Operating | subtotal |
| `capex` | Capital Expenditures (CapEx) | Investing | flow |
| `ma` | M&A / Licensing Milestones | Investing | flow |
| `cfi` | Investing Cash Flow | Investing | subtotal |
| `debt` | Commercial Paper & Debt Issuance / Maturities | Financing | flow |
| `dividends` | Quarterly Dividends | Financing | flow |
| `buybacks` | Share Repurchases (Buybacks) | Financing | flow |
| `intercompany` | Intercompany / Repatriation | Financing | flow |
| `cff` | Financing Cash Flow | Financing | subtotal |
| `ncf` | Net Cash Flow | Total | total |
| `ending` | Ending Cash | Balance | balance_end |
| `floor` | Minimum Liquidity Floor | Policy | policy |
| `headroom` | Committed Revolver / CP Headroom | Policy | policy |
| `liquidity` | Total Available Liquidity | Policy | policy |

You may rename `label` values to your own Daily Master line names; do not rename `key` values.

## 4. `flow_keys` and `groups`

```json
"flow_keys": ["collections", "payroll", "vendor", "taxes", "capex", "ma", "debt", "dividends", "buybacks", "intercompany"],
"groups": {
  "Operating": ["collections", "payroll", "vendor", "taxes"],
  "Investing": ["capex", "ma"],
  "Financing": ["debt", "dividends", "buybacks", "intercompany"]
}
```

The variance bridge (waterfall) has one step per flow key, so each driver variance =
`current[entity][key][m] - prior[entity][key][m]`.

## 5. `prior` and `current`

```json
"current": {
  "Consolidated": { "beginning": [..12..], "collections": [..12..], "...": [], "ending": [..12..], "floor": [..12..], "headroom": [..12..], "liquidity": [..12..] },
  "Onshore":      { "...": "all 19 line keys" },
  "Offshore":     { "...": "all 19 line keys" }
}
```

Each entity object holds all 19 line keys from §3, each a list of 12 numbers.

Identities the validator enforces (tolerance 0.05):

1. `cfo = collections + payroll + vendor + taxes`; `cfi = capex + ma`; `cff = debt + dividends + buybacks + intercompany`.
2. `ncf = cfo + cfi + cff`.
3. Roll-forward: `beginning[m] + ncf[m] = ending[m]` and `ending[m] = beginning[m+1]`.
4. `beginning[0]` is identical in `prior` and `current` for each entity.
5. `liquidity[m] = ending[m] + headroom[m]`.
6. `Consolidated[k][m] = Onshore[k][m] + Offshore[k][m]` for every line except `floor`/`headroom`; Consolidated `intercompany` = 0.
7. Bridge: `prior.ending[last] + Σ driver variances from month 0..last = current.ending[last]`.

The dashboard derives everything else (variances, cumulative variance, timing vs. permanent split,
minimum cushion, bridge carry-in) from these series in the browser.

## 6. `notes` and `tags`

```json
"notes": {
  "prior":   { "Onshore": { "taxes": ["", "", "...", "..."] }, "Offshore": {}, "Consolidated": {} },
  "current": { "Onshore": { "taxes": ["", "", "TIMING SHIFT: ...", "..."] }, "Offshore": {}, "Consolidated": {} }
},
"tags": { "Onshore": { "taxes": ["", "", "timing", "timing", "", "", "", "", "", "", "", ""] }, "Offshore": {}, "Consolidated": {} }
```

- `notes[cycle][entity][flow_key]` = 12 strings (`""` = no note). The template shows `notes.current`
  in bridge, trajectory and matrix hover tooltips.
- `tags[entity][flow_key]` = 12 values, each `""`, `"timing"` or `"permanent"`. Cells tagged
  `"timing"` feed the **Timing Shift vs. Permanent Variance** chart and the timing KPI; untagged
  non-zero variances are treated as permanent.
- Both are optional; if omitted, tooltips simply show no commentary and nothing is classed as timing.

## 7. `scenarios` (what-if bar)

```json
"scenarios": {
  "delay_debt":      { "label": "Delay Q4 Debt Issuance by 1 Month", "amount": 250.0 },
  "pause_buybacks":  { "label": "Pause Q3 Share Buybacks" },
  "receipts_stress": { "label": "Operating Receipts Stress", "min": -10, "max": 10, "step": 1 }
}
```

The what-if logic is fixed in the template:

- **Delay debt issuance**: moves `scenarios.delay_debt.amount` of `debt` from month index 10 (Nov) to 11 (Dec), Onshore and Consolidated only.
- **Pause Q3 buybacks**: sets `buybacks` to 0 for month indices 6–8 (Jul–Sep), Onshore and Consolidated only.
- **Receipts stress**: scales `collections` by the slider percentage (−10% … +10%) in every month, all entities.

Set `delay_debt.amount` to `0` to make the delay toggle a no-op. `label` overrides the toggle text.

---

## 8. Snapshot Parquet format (optional convenience)

`forecast_renderer.build_payload_from_snapshots()` can build the payload from two tidy snapshots
(`snapshot_prior.parquet`, `snapshot_current.parquet`) with these columns:

| column | type | meaning |
|---|---|---|
| `cycle` | str | optional cycle label (becomes `meta.prior_cycle` / `meta.current_cycle`) |
| `entity` | str | `Consolidated` / `Onshore` / `Offshore` |
| `month` | str | `YYYY-MM` (exactly 12 distinct months) |
| `month_index` | int | optional, 1..12 |
| `line_order` | int | optional |
| `line_key` | str | one of the 19 keys in §3 |
| `line_item`, `section`, `line_kind` | str | optional descriptive columns |
| `amount_usd_m` | float | USD millions, signed |

Only the 10 flow keys and `beginning` are strictly required; subtotals, `ending`, `floor`,
`headroom` and `liquidity` are taken from the snapshot if present and derived otherwise.
Use `line_key_map` / `entity_map` to rename your own Daily Master labels to these keys.
If your Daily Master has a different layout, skip this helper and build the dict directly (§9).

## 9. Python adapter skeleton

```python
from forecast_renderer import validate_payload, render_dashboard

MONTHS = 12
FLOW = ["collections", "payroll", "vendor", "taxes", "capex", "ma", "debt", "dividends", "buybacks", "intercompany"]

def series(daily_master, cycle, entity, line_key):
    """Return 12 monthly USD-millions values from YOUR Daily Master / forecast tables."""
    ...

def book(daily_master, cycle, entity):
    b = {k: series(daily_master, cycle, entity, k) for k in FLOW}
    b["beginning"] = series(daily_master, cycle, entity, "beginning")
    # subtotals, ncf, ending, floor, headroom, liquidity: take from your model or compute as in section 5
    ...
    return b

payload = {
    "meta": {...},          # section 2
    "lines": [...],         # section 3 (copy from sample_data.json and relabel if needed)
    "flow_keys": FLOW,
    "groups": {"Operating": FLOW[:4], "Investing": FLOW[4:6], "Financing": FLOW[6:]},
    "prior":   {e: book(daily_master, "prior", e)   for e in ["Consolidated", "Onshore", "Offshore"]},
    "current": {e: book(daily_master, "current", e) for e in ["Consolidated", "Onshore", "Offshore"]},
    "notes": {...},         # optional, section 6
    "tags": {...},          # optional, section 6
}
assert validate_payload(payload) == []
render_dashboard(payload, "forecast_dashboard.html")
```

## 10. Injecting without the helper

```python
import json
tpl = open("forecast_dashboard_template.html", encoding="utf-8").read()
html = tpl.replace("/*__FORECAST_DATA_JSON__*/null", json.dumps(payload).replace("</", "<\\/"))
open("forecast_dashboard.html", "w", encoding="utf-8").write(html)
```

---

## 11. Drill-down components (`components`, optional)

Daily Master rows behind a waterfall bar. Used by the click-to-drill views.

```json
"components": {
  "taxes": {
    "rows": [ {"key": "domestic_tax", "label": "Domestic Tax", "entity": "Onshore", "refund": false},
               {"key": "swiss_tax_refund", "label": "Swiss Tax Refund", "entity": "Offshore", "refund": true} ],
    "prior":   { "Onshore": {"domestic_tax": [..12..]}, "Offshore": {...}, "Consolidated": {...} },
    "current": { "Onshore": {...}, "Offshore": {...}, "Consolidated": {...} }
  },
  "payroll": { "rows": [...], "prior": {...}, "current": {...} },
  "collections": { "rows": [...], "prior": {...}, "current": {...} }
}
```

- For each group and each snapshot, the component rows of an entity must sum to that entity's line
  (`taxes`, `payroll`, `collections`) in every month.
- Tax sign convention: tax payments and rebates are negative (cash out); only a refund row
  (`"refund": true`, the Swiss Tax Refund) is positive.
- In budget-only mode (§12) the `prior` block inside each component group is omitted; the budget
  rows go under `current` (or `budget`, which is accepted as an alias for `current`).

## 12. Budget-only mode (single forecast, no prior, no variance)

For a budget cycle such as **Budget 2027** there is one forecast and nothing to compare it with.
The same template renders it in **budget-only mode**.

**How the mode is selected (from the data, no UI switch).** The dashboard runs in budget-only mode if
any of these is true:

1. `meta.comparison` is `"none"`;
2. `meta.scenario` is `"budget"`;
3. the top-level `prior` key is missing or `null`.

Otherwise (a `prior` book is present and neither flag is set) it runs the existing
**vs-prior mode** unchanged. `forecast_renderer.validate_payload()` applies the same rule
(`is_budget_only()`).

**Keys in budget-only mode**

| Key | Required | Notes |
|---|---|---|
| `prior` | **optional** (omit it) | Not read. If present together with `comparison: "none"` or `scenario: "budget"`, it is ignored. |
| `current` | **required** | Holds the budget book, same shape as §5. `budget` is accepted as an alias if `current` is absent. |
| `meta.prior_cycle` | optional | Not shown. |
| `meta.current_cycle` | recommended | Budget label if `meta.budget_cycle` is absent. |
| `meta.budget_cycle` | optional | Label used everywhere, e.g. `"Budget 2027"`. Falls back to `meta.current_cycle`, then `"Budget " + year`. |
| `meta.comparison` | optional | `"none"` selects budget-only mode. `"prior"` or omitted = vs-prior (when `prior` exists). |
| `meta.scenario` | optional | `"budget"` selects budget-only mode. (Unrelated to the top-level `scenarios` what-if object.) |
| `notes`, `tags` | optional | Timing tags have no meaning without a prior; they are ignored in budget-only mode. |

Identities 1–3, 5 and 6 of §5 apply to the budget book. Identity 4 (opening cash identical in prior and
current) and identity 7 (variance bridge) apply only in vs-prior mode.

**What changes on screen in budget-only mode**

- Header: title `"<label> Cash Flow Forecast"`, one badge with the budget label, no Prior badge.
- KPI tiles show budget levels (ending cash vs opening cash, net cash flow, minimum cushion,
  income taxes with the domestic / offshore split, total liquidity). No "vs Prior" figures.
- Waterfall: the **Cash Flow Levels** waterfall (opening cash + each cash flow line = ending cash).
  The Period View and Cumulative YTD variance modes are hidden.
- Trajectory: budget ending cash only. The *Timing Shift vs. Permanent Variance* panel is replaced by
  *Monthly Net Cash Flow* (operating / investing / financing stacked bars + cumulative line).
- Liquidity chart: no Prior Total Liquidity line.
- Matrix: budget cash flow statement by month; the $ Variance / Current / Prior switch is hidden.
- Drill-downs (Income Taxes, Payroll, Collections, and bars without components): budget by month only.
  The Current | Prior | Variance toggle and the "vs Prior" tile are hidden.
- Entity, period, what-if scenarios, Back, month highlight, row isolation, dark theme and
  Print Ready light printing all keep working.

Later monthly forecasts that compare with the prior month use the normal vs-prior payload
(`prior` = previous month's forecast, `current` = this month's forecast), with no flags.

Minimal budget payload:

```json
{
  "meta": { "title": "Budget 2027 Cash Flow Forecast", "comparison": "none", "scenario": "budget",
            "budget_cycle": "Budget 2027", "month_labels": ["Jan", "...", "Dec"], "floors": {...}, "headroom": {...} },
  "lines": [...], "flow_keys": [...], "groups": {...},
  "current": { "Consolidated": {...}, "Onshore": {...}, "Offshore": {...} },
  "components": { "taxes": { "rows": [...], "current": {...} } }
}
```

Example: `sample_data_budget_2027.json` (synthetic), rendered to `forecast_dashboard_budget_2027_preview.html`.
