#!/usr/bin/env python3
"""Build sample_data_tax.json: the sample payload with a synthetic Daily Master tax breakdown.

- Replaces the Income Taxes line with the sum of synthetic tax component rows
  (dummy data, USD millions). Domestic Tax is Onshore; the eight offshore rows are Offshore.
- Recomputes subtotals, balances and liquidity for every entity / cycle so the payload
  still rolls forward and consolidates.
- Adds payload["components"]: tax rows + a few dummy component rows for Payroll and Collections.
"""
import copy, json
from pathlib import Path

HERE = Path(__file__).resolve().parent
src = json.loads((HERE / "sample_data.json").read_text())
d = copy.deepcopy(src)
Z = [0.0] * 12

def row(**kw):
    a = Z[:]
    for m, v in kw.items():
        a[int(m[1:]) - 1] = float(v)
    return a

TAX_ROWS = [
    # key, label, entity, sign note
    ("domestic_tax", "Domestic Tax", "Onshore"),
    ("french_rebate", "French Rebate", "Offshore"),
    ("french_tax", "French Tax", "Offshore"),
    ("swiss_tax", "Swiss Tax", "Offshore"),
    ("swiss_tax_refund", "Swiss Tax Refund", "Offshore"),
    ("italian_rebate", "Italian Rebate", "Offshore"),
    ("belgian_rebate", "Belgian Rebate", "Offshore"),
    ("canada_tax", "Canada Tax", "Offshore"),
    ("japan_tax", "Japan Tax", "Offshore"),
]
TAX = {
 "current": {
  "domestic_tax":     row(m3=-420, m6=-440, m9=-400, m12=-410),
  "french_rebate":    row(m3=-1010, m6=-990, m9=-1005, m12=-985),
  "french_tax":       row(m5=-210),
  "swiss_tax":        row(m3=-1000, m7=-980, m11=-1020),
  "swiss_tax_refund": row(m8=180),
  "italian_rebate":   row(m6=-200),
  "belgian_rebate":   row(m10=-190),
  "canada_tax":       row(m4=-230),
  "japan_tax":        row(m9=-180, m12=-210),
 },
 "prior": {
  "domestic_tax":     row(m3=-420, m6=-450, m9=-400, m12=-410),
  "french_rebate":    row(m3=-1010, m6=-990, m9=-1005, m12=-985),
  "french_tax":       row(m5=-210),
  "swiss_tax":        row(m3=-1000, m6=-980, m11=-1020),   # timing: Jun (prior) -> Jul (current)
  "swiss_tax_refund": row(m8=165),
  "italian_rebate":   row(m6=-200),
  "belgian_rebate":   row(m10=-190),
  "canada_tax":       row(m4=-230),
  "japan_tax":        row(m9=-180, m12=-215),
 },
}

def split(vals, shares):
    """Split a monthly series into component rows by fixed shares; last row takes the rounding remainder."""
    out = []
    for s in shares[:-1]:
        out.append([round(v * s, 1) for v in vals])
    last = [round(v - sum(o[m] for o in out), 1) for m, v in enumerate(vals)]
    out.append(last)
    return out

PAY_ROWS = [("salaries", "Salaries & Wages", 0.62), ("benefits", "Benefits & Pension", 0.23), ("bonus", "Incentive Comp / Bonus", 0.15)]
COL_ROWS = [("us_rx", "U.S. Product Receipts", 0.55), ("intl_rx", "International Receipts", 0.30), ("other_rx", "Royalties & Other Receipts", 0.15)]

comp = {"taxes": {"rows": [{"key": k, "label": l, "entity": e, "refund": k == "swiss_tax_refund"} for k, l, e in TAX_ROWS],
                  "prior": {}, "current": {}},
        "payroll": {"rows": [{"key": k, "label": l} for k, l, _ in PAY_ROWS], "prior": {}, "current": {}},
        "collections": {"rows": [{"key": k, "label": l} for k, l, _ in COL_ROWS], "prior": {}, "current": {}}}

FLOW = d["flow_keys"]
# Opening-cash lift (same in both cycles) so the larger synthetic tax outflow keeps cash positive.
OPENING_LIFT = {"Onshore": 1000.0, "Offshore": 7500.0, "Consolidated": 8500.0}
for cyc in ("prior", "current"):
    for e in ("Onshore", "Offshore"):
        b = d[cyc][e]
        t = Z[:]
        comp["taxes"][cyc][e] = {}
        for k, l, ent in TAX_ROWS:
            vals = TAX[cyc][k][:] if ent == e else Z[:]
            comp["taxes"][cyc][e][k] = vals
            t = [round(x + y, 1) for x, y in zip(t, vals)]
        b["taxes"] = t
        comp["payroll"][cyc][e] = dict(zip([k for k, _, _ in PAY_ROWS], split(b["payroll"], [s for _, _, s in PAY_ROWS])))
        comp["collections"][cyc][e] = dict(zip([k for k, _, _ in COL_ROWS], split(b["collections"], [s for _, _, s in COL_ROWS])))
    # consolidated = onshore + offshore
    for grp in ("taxes", "payroll", "collections"):
        comp[grp][cyc]["Consolidated"] = {k: [round(a + c, 1) for a, c in zip(comp[grp][cyc]["Onshore"][k], comp[grp][cyc]["Offshore"][k])]
                                          for k in comp[grp][cyc]["Onshore"]}
    lifts = OPENING_LIFT
    d[cyc]["Consolidated"]["taxes"] = [round(a + c, 1) for a, c in zip(d[cyc]["Onshore"]["taxes"], d[cyc]["Offshore"]["taxes"])]
    for e in ("Onshore", "Offshore", "Consolidated"):
        b = d[cyc][e]
        b["cfo"] = [round(sum(b[k][m] for k in d["groups"]["Operating"]), 1) for m in range(12)]
        b["cfi"] = [round(sum(b[k][m] for k in d["groups"]["Investing"]), 1) for m in range(12)]
        b["cff"] = [round(sum(b[k][m] for k in d["groups"]["Financing"]), 1) for m in range(12)]
        b["ncf"] = [round(b["cfo"][m] + b["cfi"][m] + b["cff"][m], 1) for m in range(12)]
        beg = b["beginning"][0] + lifts[e]
        b["beginning"], b["ending"] = [], []
        for m in range(12):
            b["beginning"].append(round(beg, 1)); beg = round(beg + b["ncf"][m], 1); b["ending"].append(beg)
        b["liquidity"] = [round(b["ending"][m] + b["headroom"][m], 1) for m in range(12)]

d["components"] = comp
d["meta"]["components_note"] = "Synthetic Daily Master component rows for Income Taxes, Payroll & Benefits and Customer Collections (drill-down mockup)."
(HERE / "sample_data_tax.json").write_text(json.dumps(d, indent=1))
for cyc in ("prior", "current"):
    for e in ("Consolidated", "Onshore", "Offshore"):
        print(cyc, e, "taxes", d[cyc][e]["taxes"], round(sum(d[cyc][e]["taxes"]), 1), "endDec", d[cyc][e]["ending"][11])
