#!/usr/bin/env python3
"""
Monthly Cash Flow Forecast vs. Prior Forecast — Synthetic Parquet Engine
=======================================================================
Builds realistic corporate-treasury monthly cash-flow forecasts for 12 rolling
months (2027-01 .. 2027-12) across Onshore, Offshore and Consolidated
(exact sum of Onshore + Offshore) for two forecast cycles:

  * Prior Forecast   — Nov 2026 Cycle  -> snapshot_prior.parquet
  * Current Forecast — Dec 2026 Cycle  -> snapshot_current.parquet

and writes the dashboard payload forecast_data.json (line items, values,
cell-level driver notes, timing/permanent tags, policy floors, headroom and
the what-if scenario definitions).

Run:  python forecast_engine.py      (needs pandas + pyarrow)

Outputs (relative to this file):
  sample_snapshots/snapshot_prior.parquet     prior-cycle tidy snapshot
  sample_snapshots/snapshot_current.parquet   current-cycle tidy snapshot
  sample_data.json                            dashboard payload (DATA_CONTRACT.md)
  forecast_dashboard_preview.html             standalone dashboard (via forecast_renderer.py)

This generator is OPTIONAL. If you already have Daily Master snapshots, keep your own loaders
and map them to DATA_CONTRACT.md (see forecast_renderer.build_payload_from_snapshots).

All amounts are USD millions, rounded to 0.1 (i.e. exact to $100k).
Sign convention: inflows positive, outflows negative.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from forecast_renderer import render_dashboard, validate_payload

import pandas as pd

BASE = Path(__file__).resolve().parent
SNAPSHOT_DIR = BASE / "sample_snapshots"
MONTHS = [f"2027-{m:02d}" for m in range(1, 13)]
MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
QUARTERS = {"Q1": [0, 1, 2], "Q2": [3, 4, 5], "Q3": [6, 7, 8], "Q4": [9, 10, 11]}
ENTITIES = ["Consolidated", "Onshore", "Offshore"]
PRIOR_CYCLE, CURRENT_CYCLE = "Nov 2026 Cycle", "Dec 2026 Cycle"

# ---------------------------------------------------------------- line items
# key, label, section, kind
LINES = [
    ("beginning",    "Beginning Cash",                                "Balance",   "balance_begin"),
    ("collections",  "Customer Collections / Receipts",               "Operating", "flow"),
    ("payroll",      "Payroll & Benefits",                            "Operating", "flow"),
    ("vendor",       "Vendor AP & Operating Expenses",                "Operating", "flow"),
    ("taxes",        "Income Taxes",                                  "Operating", "flow"),
    ("cfo",          "Operating Cash Flow",                           "Operating", "subtotal"),
    ("capex",        "Capital Expenditures (CapEx)",                  "Investing", "flow"),
    ("ma",           "M&A / Licensing Milestones",                    "Investing", "flow"),
    ("cfi",          "Investing Cash Flow",                           "Investing", "subtotal"),
    ("debt",         "Commercial Paper & Debt Issuance / Maturities", "Financing", "flow"),
    ("dividends",    "Quarterly Dividends",                           "Financing", "flow"),
    ("buybacks",     "Share Repurchases (Buybacks)",                  "Financing", "flow"),
    ("intercompany", "Intercompany / Repatriation",                   "Financing", "flow"),
    ("cff",          "Financing Cash Flow",                           "Financing", "subtotal"),
    ("ncf",          "Net Cash Flow",                                 "Total",     "total"),
    ("ending",       "Ending Cash",                                   "Balance",   "balance_end"),
    ("floor",        "Minimum Liquidity Floor",                       "Policy",    "policy"),
    ("headroom",     "Committed Revolver / CP Headroom",              "Policy",    "policy"),
    ("liquidity",    "Total Available Liquidity",                     "Policy",    "policy"),
]
FLOW_KEYS = [k for k, _, _, kind in LINES if kind == "flow"]
OPERATING = ["collections", "payroll", "vendor", "taxes"]
INVESTING = ["capex", "ma"]
FINANCING = ["debt", "dividends", "buybacks", "intercompany"]
LABEL = {k: l for k, l, _, _ in LINES}

FLOORS = {"Consolidated": 1500.0, "Onshore": 800.0, "Offshore": 700.0}
HEADROOM = {"Consolidated": 3000.0, "Onshore": 2000.0, "Offshore": 1000.0}
OPENING = {"Onshore": 1650.0, "Offshore": 2050.0}

# ----------------------------------------------------- prior-cycle baseline
PRIOR = {
    "Onshore": {
        "collections":  [1060, 1090, 1140, 1080, 1105, 1170, 1075, 1085, 1190, 1120, 1155, 1260],
        "payroll":      [-285, -280, -290, -282, -284, -296, -286, -283, -292, -285, -288, -330],
        "vendor":       [-520, -505, -540, -515, -525, -560, -510, -520, -555, -530, -545, -600],
        "taxes":        [0, 0, -260, 0, 0, -275, 0, 0, -290, 0, 0, -285],
        "capex":        [-120, -125, -140, -130, -135, -150, -130, -135, -145, -140, -150, -165],
        "ma":           [0, 0, -40, 0, 0, 0, 0, -60, 0, 0, 0, 0],
        "debt":         [150, -100, 200, -150, 100, -250, 120, -80, 150, -100, 100, -180],
        "dividends":    [0, 0, -310, 0, 0, -310, 0, 0, -310, 0, 0, -310],
        "buybacks":     [-90, -90, -70, -100, -100, -80, -100, -100, -90, -90, -90, -70],
        "intercompany": [0, 0, 300, 0, 0, 350, 0, 0, 330, 0, 0, 380],
    },
    "Offshore": {
        "collections":  [760, 745, 800, 770, 785, 830, 755, 765, 845, 790, 815, 900],
        "payroll":      [-150, -148, -152, -149, -150, -156, -151, -149, -153, -150, -152, -170],
        "vendor":       [-380, -370, -395, -375, -385, -410, -372, -380, -405, -388, -398, -440],
        "taxes":        [0, 0, -140, 0, 0, -150, 0, 0, -160, 0, 0, -155],
        "capex":        [-70, -72, -80, -75, -78, -85, -74, -76, -82, -80, -84, -95],
        "ma":           [0, -30, 0, 0, -50, 0, 0, 0, -40, 0, 0, 0],
        "debt":         [60, -40, 80, -50, 40, -90, 50, -30, 60, -70, -40, 90],
        "dividends":    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        "buybacks":     [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        "intercompany": [0, 0, -300, 0, 0, -350, 0, 0, -330, 0, 0, -380],
    },
}

# ------------------------------------------- current vs prior variance items
# (entity, line, month_idx, delta, kind, driver note)
VARIANCES = [
    # 1. Classic timing shift: an Onshore estimated tax payment pulled forward from April into March
    ("Onshore", "taxes", 2, -220.0, "timing",
     "TIMING SHIFT: Q1 estimated income-tax payment pulled forward from April into March per revised tax-calendar guidance (-$220M). Fully reverses in April."),
    ("Onshore", "taxes", 3, +220.0, "timing",
     "TIMING SHIFT REVERSAL: April estimated-tax payment no longer due (paid in March) (+$220M). Cumulative timing effect returns to zero."),
    # 2. Permanent variances
    ("Onshore", "collections", 4, 45.0, "permanent", "Stronger customer collections on key-account restocking plus price realization and faster DSO (+$45M)."),
    ("Onshore", "collections", 5, 25.0, "permanent", "Q2 demand outperformance; receivables collected ahead of plan (+$25M)."),
    ("Onshore", "collections", 6, 20.0, "permanent", "Sustained Q3 volume upside in collections (+$20M)."),
    ("Onshore", "collections", 7, 10.0, "permanent", "Continued collection strength vs. Nov cycle (+$10M)."),
    ("Offshore", "collections", 5, 20.0, "permanent", "International tender receipts collected earlier and larger than planned (+$20M)."),
    ("Offshore", "collections", 6, 15.0, "permanent", "FX-favorable international collections (+$15M)."),
    ("Offshore", "collections", 7, 10.0, "permanent", "Emerging-market distributor collections above plan (+$10M)."),
    ("Onshore", "capex", 6, -20.0, "permanent", "Accelerated manufacturing expansion milestone pulled into July (-$20M)."),
    ("Onshore", "capex", 7, -25.0, "permanent", "Accelerated manufacturing capacity spend (-$25M)."),
    ("Onshore", "capex", 8, -15.0, "permanent", "Accelerated Q3 equipment deliveries (-$15M)."),
    ("Offshore", "capex", 7, -15.0, "permanent", "Accelerated offshore fill-finish facility spend (-$15M)."),
    ("Offshore", "capex", 8, -10.0, "permanent", "Accelerated Q3 site construction payments (-$10M)."),
    ("Offshore", "ma", 4, -180.0, "permanent", "Opportunistic licensing / M&A milestone signed in May, not in Nov cycle (-$180M Offshore)."),
    ("Onshore", "debt", 10, 150.0, "permanent", "Upsized Q4 term-debt / CP issuance window in November to pre-fund 2028 maturities (+$150M)."),
    ("Onshore", "buybacks", 11, -100.0, "permanent", "Incremental December accelerated share repurchase tranche approved (-$100M)."),
]

BASE_NOTES = {
    "taxes": "Quarterly estimated income-tax payment.",
    "dividends": "Quarterly common dividend.",
    "intercompany": "Quarterly intercompany dividend / repatriation from Offshore to Onshore (eliminates on Consolidated).",
    "debt": "Net CP issuance / (maturities) and term-debt activity.",
}


def r1(x: float) -> float:
    return round(float(x) + 0.0, 1)


def build_flows() -> tuple[dict, dict, dict]:
    prior = {e: {k: [float(v) for v in PRIOR[e][k]] for k in FLOW_KEYS} for e in ("Onshore", "Offshore")}
    current = {e: {k: list(v) for k, v in prior[e].items()} for e in prior}
    notes = {c: {e: {k: [""] * 12 for k in FLOW_KEYS} for e in ("Onshore", "Offshore")} for c in ("prior", "current")}
    tags = {e: {k: [""] * 12 for k in FLOW_KEYS} for e in ("Onshore", "Offshore")}
    for e, k, m, d, kind, note in VARIANCES:
        current[e][k][m] = r1(current[e][k][m] + d)
        notes["current"][e][k][m] = note
        tags[e][k][m] = kind
    for cyc in ("prior", "current"):
        for e in ("Onshore", "Offshore"):
            for k, txt in BASE_NOTES.items():
                src = prior if cyc == "prior" else current
                for m in range(12):
                    if src[e][k][m] != 0 and not notes[cyc][e][k][m]:
                        notes[cyc][e][k][m] = txt
    # Consolidated = Onshore + Offshore (intercompany nets to zero)
    for book in (prior, current):
        book["Consolidated"] = {k: [r1(book["Onshore"][k][m] + book["Offshore"][k][m]) for m in range(12)] for k in FLOW_KEYS}
    for cyc in ("prior", "current"):
        notes[cyc]["Consolidated"] = {}
        for k in FLOW_KEYS:
            col = []
            for m in range(12):
                parts = []
                for e in ("Onshore", "Offshore"):
                    n = notes[cyc][e][k][m]
                    if n:
                        parts.append(n if n in BASE_NOTES.values() else f"{e}: {n}")
                if k == "intercompany":
                    parts = ["Intercompany / repatriation flows eliminate on consolidation (nets to $0)."] if any(prior[e][k][m] for e in ("Onshore", "Offshore")) else []
                col.append(" | ".join(dict.fromkeys(parts)))
            notes[cyc]["Consolidated"][k] = col
    tags["Consolidated"] = {k: [tags["Onshore"][k][m] or tags["Offshore"][k][m] for m in range(12)] for k in FLOW_KEYS}
    return prior, current, {"notes": notes, "tags": tags}


def roll(entity: str, flows: dict) -> dict:
    """Compute subtotals, net cash flow and the beginning/ending cash roll-forward."""
    out = {k: [r1(v) for v in flows[k]] for k in FLOW_KEYS}
    out["cfo"] = [r1(sum(out[k][m] for k in OPERATING)) for m in range(12)]
    out["cfi"] = [r1(sum(out[k][m] for k in INVESTING)) for m in range(12)]
    out["cff"] = [r1(sum(out[k][m] for k in FINANCING)) for m in range(12)]
    out["ncf"] = [r1(out["cfo"][m] + out["cfi"][m] + out["cff"][m]) for m in range(12)]
    beg, end = [], []
    b = OPENING["Onshore"] + OPENING["Offshore"] if entity == "Consolidated" else OPENING[entity]
    for m in range(12):
        beg.append(r1(b))
        b = r1(b + out["ncf"][m])
        end.append(b)
    out["beginning"], out["ending"] = beg, end
    out["floor"] = [FLOORS[entity]] * 12
    out["headroom"] = [HEADROOM[entity]] * 12
    out["liquidity"] = [r1(end[m] + HEADROOM[entity]) for m in range(12)]
    return out


def to_frame(cycle: str, books: dict) -> pd.DataFrame:
    rows = []
    for e in ENTITIES:
        for order, (k, label, section, kind) in enumerate(LINES):
            for m in range(12):
                rows.append(dict(cycle=cycle, entity=e, month=MONTHS[m], month_index=m + 1,
                                 line_order=order, line_key=k, line_item=label, section=section,
                                 line_kind=kind, amount_usd_m=books[e][k][m]))
    return pd.DataFrame(rows)


def verify(prior: dict, current: dict) -> dict:
    rep = {"checks": 0, "max_abs_error": 0.0, "failures": []}

    def chk(name, a, b):
        rep["checks"] += 1
        err = abs(a - b)
        rep["max_abs_error"] = max(rep["max_abs_error"], err)
        if err > 1e-6:
            rep["failures"].append(f"{name}: {a} vs {b}")

    for cname, book in (("prior", prior), ("current", current)):
        for e in ENTITIES:
            b = book[e]
            for m in range(12):
                chk(f"{cname} {e} {MONTHS[m]} begin+net=end", b["beginning"][m] + b["ncf"][m], b["ending"][m])
                if m < 11:
                    chk(f"{cname} {e} {MONTHS[m]} roll", b["ending"][m], b["beginning"][m + 1])
                chk(f"{cname} {e} {MONTHS[m]} subtotals", b["cfo"][m] + b["cfi"][m] + b["cff"][m], b["ncf"][m])
            chk(f"{cname} {e} opening identical", prior[e]["beginning"][0], current[e]["beginning"][0])
    # Consolidated = Onshore + Offshore for every line; intercompany nets to zero
    for book in (prior, current):
        for k, *_ in LINES:
            if k == "floor" or k == "headroom":
                continue
            for m in range(12):
                chk("consol sum", book["Consolidated"][k][m], book["Onshore"][k][m] + book["Offshore"][k][m])
        for m in range(12):
            chk("intercompany nets to 0", book["Consolidated"]["intercompany"][m], 0.0)
    # Bridge: Prior ending + sum(driver variances) == Current ending, per entity & period
    periods = {"FY": list(range(12)), **QUARTERS, **{MONTH_LABELS[m]: [m] for m in range(12)}}
    bridges = {}
    for e in ENTITIES:
        for pname, idx in periods.items():
            last = idx[-1]
            cum = sum(current[e][k][m] - prior[e][k][m] for k in FLOW_KEYS for m in range(last + 1))
            chk(f"bridge cumulative {e} {pname}", prior[e]["ending"][last] + cum, current[e]["ending"][last])
            # period view: prior period-end ending + beginning-of-period variance carry-in + in-period drivers
            carry = current[e]["beginning"][idx[0]] - prior[e]["beginning"][idx[0]]
            inper = sum(current[e][k][m] - prior[e][k][m] for k in FLOW_KEYS for m in idx)
            chk(f"bridge period {e} {pname}", prior[e]["ending"][last] + carry + inper, current[e]["ending"][last])
            bridges[f"{e}|{pname}"] = dict(prior_end=prior[e]["ending"][last], current_end=current[e]["ending"][last],
                                           carry_in=r1(carry), in_period=r1(inper), variance=r1(current[e]["ending"][last] - prior[e]["ending"][last]))
    rep["max_abs_error"] = round(rep["max_abs_error"], 9)
    return rep, bridges


def main(out_dir: Path = BASE) -> None:
    snap_dir = out_dir / "sample_snapshots"
    snap_dir.mkdir(parents=True, exist_ok=True)
    prior_f, current_f, meta = build_flows()
    prior = {e: roll(e, prior_f[e]) for e in ENTITIES}
    current = {e: roll(e, current_f[e]) for e in ENTITIES}
    rep, bridges = verify(prior, current)

    to_frame(PRIOR_CYCLE, prior).to_parquet(snap_dir / "snapshot_prior.parquet", index=False)
    to_frame(CURRENT_CYCLE, current).to_parquet(snap_dir / "snapshot_current.parquet", index=False)

    payload = {
        "meta": {
            "title": "Monthly Cash Flow Forecast vs. Prior",
            "desk": "Corporate Treasury — Consolidated",
            "prior_cycle": PRIOR_CYCLE, "current_cycle": CURRENT_CYCLE,
            "unit": "USD millions", "months": MONTHS, "month_labels": MONTH_LABELS,
            "quarters": QUARTERS, "entities": ENTITIES,
            "floors": FLOORS, "headroom": HEADROOM,
            "synthetic": True,
        },
        "lines": [dict(key=k, label=l, section=s, kind=kind) for k, l, s, kind in LINES],
        "flow_keys": FLOW_KEYS,
        "groups": {"Operating": OPERATING, "Investing": INVESTING, "Financing": FINANCING},
        "prior": prior, "current": current,
        "notes": meta["notes"], "tags": meta["tags"],
        "scenarios": {
            "delay_debt": {"label": "Delay Q4 Debt Issuance by 1 Month", "line": "debt", "from_month": 10, "to_month": 11, "amount": 250.0,
                           "note": "Moves the $250M November Onshore issuance (incl. the $150M upsize) into December; no effect on Offshore."},
            "pause_buybacks": {"label": "Pause Q3 Share Buybacks", "line": "buybacks", "months": [6, 7, 8],
                               "note": "Sets July–September buyback outflows to zero."},
            "receipts_stress": {"label": "Operating Receipts Stress", "line": "collections", "min": -10, "max": 10, "step": 1,
                                "note": "Scales Customer Collections / Receipts in every month."},
        },
        "verification": rep,
    }
    (out_dir / "sample_data.json").write_text(json.dumps(payload, indent=1), encoding="utf-8")
    problems = validate_payload(payload)
    if problems:
        raise SystemExit("payload failed validation:\n- " + "\n- ".join(problems))
    render_dashboard(payload, out_dir / "forecast_dashboard_preview.html")
    
    print(json.dumps(rep, indent=1))
    for e in ENTITIES:
        print(f"\n{e}: ending prior   ", prior[e]["ending"])
        print(f"{e}: ending current ", current[e]["ending"])
        print(f"{e}: var            ", [r1(current[e]["ending"][m] - prior[e]["ending"][m]) for m in range(12)])


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Generate synthetic forecast snapshots, sample_data.json and the preview dashboard.")
    ap.add_argument("--out-dir", type=Path, default=BASE, help="output folder (default: repository root)")
    main(ap.parse_args().out_dir)
