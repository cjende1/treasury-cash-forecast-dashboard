#!/usr/bin/env python3
"""Build sample_data_budget_2027.json: a SYNTHETIC Budget 2027 payload with NO prior forecast.

- Starts from sample_data_tax.json (the vs-prior tax drill-down sample) and keeps only the budget book.
- Budget figures are derived from the synthetic Dec 2026 cycle with fixed budget factors, so they
  differ from the monthly forecast sample but stay clearly dummy data.
- Same tax row structure (Domestic Tax + eight offshore rows) and the same sign convention:
  every tax row is negative except the Swiss Tax Refund, which is positive.
- Output has no "prior" key; meta.comparison = "none", meta.scenario = "budget",
  meta.budget_cycle = "Budget 2027" -> the dashboard runs in budget-only mode.
"""
import copy, json
from pathlib import Path

HERE = Path(__file__).resolve().parent
src = json.loads((HERE / "sample_data_tax.json").read_text())
d = copy.deepcopy(src)

FACTOR = {"collections": 1.035, "payroll": 1.03, "vendor": 1.02, "capex": 1.08, "ma": 1.0,
          "debt": 1.0, "dividends": 1.04, "buybacks": 0.9, "intercompany": 1.0}
TAX_BUDGET = {  # month (1-12) -> USD millions, dummy
    "domestic_tax":     {3: -435, 6: -455, 9: -415, 12: -425},
    "french_rebate":    {3: -1020, 6: -1000, 9: -1015, 12: -995},
    "french_tax":       {5: -220},
    "swiss_tax":        {3: -1010, 6: -1000, 11: -1030},
    "swiss_tax_refund": {8: 175},
    "italian_rebate":   {6: -205},
    "belgian_rebate":   {10: -195},
    "canada_tax":       {4: -240},
    "japan_tax":        {9: -185, 12: -220},
}
PAY_SHARE = {"salaries": 0.62, "benefits": 0.23, "bonus": 0.15}
COL_SHARE = {"us_rx": 0.55, "intl_rx": 0.30, "other_rx": 0.15}

def split(vals, shares):
    keys = list(shares)
    out = {k: [round(v * shares[k], 1) for v in vals] for k in keys[:-1]}
    out[keys[-1]] = [round(v - sum(out[k][m] for k in keys[:-1]), 1) for m, v in enumerate(vals)]
    return out

book = copy.deepcopy(d["current"])
comp_src = d["components"]
rows = comp_src["taxes"]["rows"]
taxes = {"rows": rows, "current": {}}
for e in ("Onshore", "Offshore"):
    taxes["current"][e] = {}
    for r in rows:
        vals = [0.0] * 12
        if r["entity"] == e:
            for m, v in TAX_BUDGET[r["key"]].items():
                vals[m - 1] = float(v)
        taxes["current"][e][r["key"]] = vals
    book[e]["taxes"] = [round(sum(taxes["current"][e][k][m] for k in taxes["current"][e]), 1) for m in range(12)]
    for k, f in FACTOR.items():
        book[e][k] = [round(x * f, 1) for x in book[e][k]]

pay = {"rows": comp_src["payroll"]["rows"], "current": {}}
col = {"rows": comp_src["collections"]["rows"], "current": {}}
for e in ("Onshore", "Offshore"):
    pay["current"][e] = split(book[e]["payroll"], PAY_SHARE)
    col["current"][e] = split(book[e]["collections"], COL_SHARE)

for grp in (taxes, pay, col):
    grp["current"]["Consolidated"] = {k: [round(a + c, 1) for a, c in zip(grp["current"]["Onshore"][k], grp["current"]["Offshore"][k])]
                                      for k in grp["current"]["Onshore"]}
book["Consolidated"] = {}
for k in d["current"]["Onshore"]:
    if k in ("floor", "headroom"):
        book["Consolidated"][k] = d["current"]["Consolidated"][k]
    else:
        book["Consolidated"][k] = [round(a + c, 1) for a, c in zip(book["Onshore"][k], book["Offshore"][k])]
for e in ("Onshore", "Offshore", "Consolidated"):
    b = book[e]
    b["cfo"] = [round(sum(b[k][m] for k in d["groups"]["Operating"]), 1) for m in range(12)]
    b["cfi"] = [round(sum(b[k][m] for k in d["groups"]["Investing"]), 1) for m in range(12)]
    b["cff"] = [round(sum(b[k][m] for k in d["groups"]["Financing"]), 1) for m in range(12)]
    b["ncf"] = [round(b["cfo"][m] + b["cfi"][m] + b["cff"][m], 1) for m in range(12)]
    beg = d["current"][e]["beginning"][0]
    b["beginning"], b["ending"] = [], []
    for m in range(12):
        b["beginning"].append(round(beg, 1)); beg = round(beg + b["ncf"][m], 1); b["ending"].append(beg)
    b["liquidity"] = [round(b["ending"][m] + b["headroom"][m], 1) for m in range(12)]

meta = copy.deepcopy(d["meta"])
meta.update({
    "title": "Budget 2027 Cash Flow Forecast",
    "comparison": "none",
    "scenario": "budget",
    "budget_cycle": "Budget 2027",
    "current_cycle": "Budget 2027",
    "synthetic": True,
    "badge": "Synthetic Budget 2027 Data",
    "components_note": "Synthetic Daily Master component rows for the Budget 2027 drill-down mockup.",
})
meta.pop("prior_cycle", None)

out = {
    "meta": meta,
    "lines": d["lines"],
    "flow_keys": d["flow_keys"],
    "groups": d["groups"],
    "current": book,
    "scenarios": d.get("scenarios"),
    "components": {"taxes": taxes, "payroll": pay, "collections": col},
}
(HERE / "sample_data_budget_2027.json").write_text(json.dumps(out, indent=1))
for e in ("Consolidated", "Onshore", "Offshore"):
    t = taxes["current"][e]
    print(e, "taxes FY", round(sum(book[e]["taxes"]), 1), "components FY", round(sum(sum(t[k]) for k in t), 1),
          "beg", book[e]["beginning"][0], "endDec", book[e]["ending"][11])
    for k in t:
        vals = [x for x in t[k] if abs(x) > 0.01]
        print("   ", k, vals)
