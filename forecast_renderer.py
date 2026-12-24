#!/usr/bin/env python3
"""
Monthly Cash Flow Forecast vs. Prior — payload validation, snapshot loading and HTML rendering
=============================================================================================
The dashboard (forecast_dashboard_template.html) is a pure view: it renders ONE JSON payload
that follows DATA_CONTRACT.md. This module is the thin, decoupled bridge between your data and
that view:

    load_snapshot_parquet(path)                  -> tidy DataFrame of one forecast cycle
    books_from_snapshot(df)                      -> {entity: {line_key: [12 monthly values]}}
    build_payload_from_snapshots(prior, current) -> contract payload built from two Parquet snapshots
    validate_payload(payload)                    -> list of problems (empty list = valid)
    render_dashboard(payload, out_path)          -> writes a self-contained offline HTML file
    build_dashboard_html(payload)                -> the same HTML as a string (used by Streamlit)

Command line:
    python forecast_renderer.py --data sample_data.json --out forecast_dashboard_preview.html
    python forecast_renderer.py --prior sample_snapshots/snapshot_prior.parquet \
                                --current sample_snapshots/snapshot_current.parquet \
                                --out forecast_dashboard_preview.html

Requires: Python 3.9+. pandas + pyarrow are only needed to read Parquet snapshots.
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Any, Dict, List, Optional, Union

BASE_DIR = Path(__file__).resolve().parent
TEMPLATE_PATH = BASE_DIR / "forecast_dashboard_template.html"
DATA_PLACEHOLDER = "/*__FORECAST_DATA_JSON__*/null"

ENTITIES = ["Consolidated", "Onshore", "Offshore"]
N_MONTHS = 12
FLOW_KEYS = ["collections", "payroll", "vendor", "taxes", "capex", "ma",
             "debt", "dividends", "buybacks", "intercompany"]
GROUPS = {"Operating": ["collections", "payroll", "vendor", "taxes"],
          "Investing": ["capex", "ma"],
          "Financing": ["debt", "dividends", "buybacks", "intercompany"]}
SUBTOTALS = {"cfo": "Operating", "cfi": "Investing", "cff": "Financing"}
BALANCE_KEYS = ["beginning", "ending"]
POLICY_KEYS = ["floor", "headroom", "liquidity"]
ALL_KEYS = ["beginning"] + FLOW_KEYS[:4] + ["cfo"] + FLOW_KEYS[4:6] + ["cfi"] + FLOW_KEYS[6:] + ["cff", "ncf", "ending"] + POLICY_KEYS
TOL = 0.051  # amounts are rounded to 0.1

DEFAULT_LINES = [
    ("beginning", "Beginning Cash", "Balance", "balance_begin"),
    ("collections", "Customer Collections / Receipts", "Operating", "flow"),
    ("payroll", "Payroll & Benefits", "Operating", "flow"),
    ("vendor", "Vendor AP & Operating Expenses", "Operating", "flow"),
    ("taxes", "Income Taxes", "Operating", "flow"),
    ("cfo", "Operating Cash Flow", "Operating", "subtotal"),
    ("capex", "Capital Expenditures (CapEx)", "Investing", "flow"),
    ("ma", "M&A / Licensing Milestones", "Investing", "flow"),
    ("cfi", "Investing Cash Flow", "Investing", "subtotal"),
    ("debt", "Commercial Paper & Debt Issuance / Maturities", "Financing", "flow"),
    ("dividends", "Quarterly Dividends", "Financing", "flow"),
    ("buybacks", "Share Repurchases (Buybacks)", "Financing", "flow"),
    ("intercompany", "Intercompany / Repatriation", "Financing", "flow"),
    ("cff", "Financing Cash Flow", "Financing", "subtotal"),
    ("ncf", "Net Cash Flow", "Total", "total"),
    ("ending", "Ending Cash", "Balance", "balance_end"),
    ("floor", "Minimum Liquidity Floor", "Policy", "policy"),
    ("headroom", "Committed Revolver / CP Headroom", "Policy", "policy"),
    ("liquidity", "Total Available Liquidity", "Policy", "policy"),
]
MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

PathLike = Union[str, Path]


# --------------------------------------------------------------------------- helpers
def _is_num(x: Any) -> bool:
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(float(x))


def _json_safe(obj: Any) -> Any:
    """Convert numpy / pandas scalars, dates and NaN/Inf to plain JSON values."""
    if isinstance(obj, dict):
        return {str(k): _json_safe(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_json_safe(v) for v in obj]
    if hasattr(obj, "tolist") and not isinstance(obj, (str, bytes)):
        return _json_safe(obj.tolist())
    if hasattr(obj, "item") and not isinstance(obj, (str, bytes)):
        try:
            obj = obj.item()
        except Exception:  # pragma: no cover
            pass
    if isinstance(obj, float) and (math.isnan(obj) or math.isinf(obj)):
        return None
    if hasattr(obj, "isoformat") and not isinstance(obj, str):
        return obj.isoformat()
    return obj


# --------------------------------------------------------------------------- validation
def is_budget_only(data: Any) -> bool:
    """Budget-only mode (single forecast, no prior): meta.comparison == 'none', meta.scenario == 'budget',
    or no top-level 'prior'. Mirrors the rule in the dashboard (src/budget_detect.js)."""
    if not isinstance(data, dict):
        return False
    meta = data.get("meta") if isinstance(data.get("meta"), dict) else {}
    cmp_ = str(meta.get("comparison") or "").lower()
    scen = str(meta.get("scenario") or "").lower()
    return cmp_ == "none" or scen == "budget" or data.get("prior") is None


def validate_payload(data: Dict[str, Any], strict_reconciliation: bool = True) -> List[str]:
    """Return a list of human-readable problems with a forecast payload (empty list = valid).

    Checks structure (required keys, entities, 12-month lists), the 12-month roll-forward
    (Beginning + Net Cash Flow = Ending, Ending(m) = Beginning(m+1), subtotals),
    Consolidated = Onshore + Offshore, and the Prior -> Current variance bridge.
    """
    p: List[str] = []
    if not isinstance(data, dict):
        return ["payload must be a dict / JSON object"]

    budget_only = is_budget_only(data)
    required = ("meta", "lines", "flow_keys", "groups", "current") if budget_only else ("meta", "lines", "flow_keys", "groups", "prior", "current")
    for key in required:
        if key not in data:
            p.append(f"missing top-level key '{key}'")
    if p:
        return p

    meta = data["meta"]
    if not isinstance(meta, dict):
        return ["'meta' must be an object"]
    meta_required = ("current_cycle", "month_labels", "floors", "headroom") if budget_only else ("prior_cycle", "current_cycle", "month_labels", "floors", "headroom")
    for key in meta_required:
        if key not in meta:
            p.append(f"'meta.{key}' is missing")
    ml = meta.get("month_labels")
    if not isinstance(ml, list) or len(ml) != N_MONTHS:
        p.append("'meta.month_labels' must be a list of 12 labels")
    months = meta.get("months")
    if months is not None and (not isinstance(months, list) or len(months) != N_MONTHS):
        p.append("'meta.months' must be a list of 12 'YYYY-MM' strings")
    for key in ("floors", "headroom"):
        v = meta.get(key)
        if isinstance(v, dict):
            for e in ENTITIES:
                if not _is_num(v.get(e)):
                    p.append(f"'meta.{key}.{e}' must be a number")

    if list(data.get("flow_keys") or []) != FLOW_KEYS:
        p.append(f"'flow_keys' must be exactly {FLOW_KEYS} (the template relies on these keys)")
    groups = data.get("groups")
    if not isinstance(groups, dict) or any(list(groups.get(g) or []) != ks for g, ks in GROUPS.items()):
        p.append("'groups' must be {'Operating': [...4 keys], 'Investing': [...2 keys], 'Financing': [...4 keys]} as in DATA_CONTRACT.md")
    lines = data.get("lines")
    if not isinstance(lines, list) or not all(isinstance(l, dict) and "key" in l and "label" in l and "section" in l for l in lines):
        p.append("'lines' must be a list of {key, label, section, kind} objects")
    else:
        have = {l["key"] for l in lines}
        for k in ALL_KEYS:
            if k not in have:
                p.append(f"'lines' is missing line key '{k}'")

    # books
    ok_books = True
    for cyc in (("current",) if budget_only else ("prior", "current")):
        book = data.get(cyc)
        if not isinstance(book, dict):
            p.append(f"'{cyc}' must be an object keyed by entity")
            ok_books = False
            continue
        for e in ENTITIES:
            b = book.get(e)
            if not isinstance(b, dict):
                p.append(f"'{cyc}.{e}' is missing")
                ok_books = False
                continue
            for k in ALL_KEYS:
                v = b.get(k)
                if not isinstance(v, list) or len(v) != N_MONTHS or not all(_is_num(x) for x in v):
                    p.append(f"'{cyc}.{e}.{k}' must be a list of 12 finite numbers")
                    ok_books = False

    # notes / tags (optional but, if present, must be shaped correctly)
    notes = data.get("notes")
    if notes is not None:
        if not isinstance(notes, dict):
            p.append("'notes' must be an object with 'prior' and 'current'")
        else:
            for cyc, byent in notes.items():
                if not isinstance(byent, dict):
                    p.append(f"'notes.{cyc}' must be keyed by entity")
                    continue
                for e, byline in byent.items():
                    if not isinstance(byline, dict):
                        p.append(f"'notes.{cyc}.{e}' must be keyed by line")
                        continue
                    for k, arr in byline.items():
                        if not isinstance(arr, list) or len(arr) != N_MONTHS:
                            p.append(f"'notes.{cyc}.{e}.{k}' must be a list of 12 strings")
    tags = data.get("tags")
    if tags is not None:
        if not isinstance(tags, dict):
            p.append("'tags' must be an object keyed by entity")
        else:
            for e, byline in tags.items():
                if not isinstance(byline, dict):
                    p.append(f"'tags.{e}' must be keyed by line")
                    continue
                for k, arr in byline.items():
                    if not isinstance(arr, list) or len(arr) != N_MONTHS:
                        p.append(f"'tags.{e}.{k}' must be a list of 12 values")
                    elif any(t not in ("", None, "timing", "permanent") for t in arr):
                        p.append(f"'tags.{e}.{k}' values must be '', 'timing' or 'permanent'")

    scen = data.get("scenarios")
    if scen is not None:
        if not isinstance(scen, dict):
            p.append("'scenarios' must be an object")
        elif "delay_debt" in scen and not _is_num((scen.get("delay_debt") or {}).get("amount")):
            p.append("'scenarios.delay_debt.amount' must be a number (USD millions)")

    if not ok_books or not strict_reconciliation:
        return p

    # ---- reconciliation
    def chk(name: str, a: float, b: float) -> None:
        if abs(float(a) - float(b)) > TOL:
            p.append(f"reconciliation failed: {name}: {round(float(a), 3)} vs {round(float(b), 3)}")

    for cyc in (("current",) if budget_only else ("prior", "current")):
        book = data[cyc]
        for e in ENTITIES:
            b = book[e]
            for m in range(N_MONTHS):
                for sub, g in SUBTOTALS.items():
                    chk(f"{cyc}.{e}.{sub}[{m}] = sum of {g}", b[sub][m], sum(b[k][m] for k in GROUPS[g]))
                chk(f"{cyc}.{e}.ncf[{m}] = cfo + cfi + cff", b["ncf"][m], b["cfo"][m] + b["cfi"][m] + b["cff"][m])
                chk(f"{cyc}.{e}[{m}] beginning + ncf = ending", b["beginning"][m] + b["ncf"][m], b["ending"][m])
                if m < N_MONTHS - 1:
                    chk(f"{cyc}.{e} roll ending[{m}] = beginning[{m + 1}]", b["ending"][m], b["beginning"][m + 1])
                chk(f"{cyc}.{e}.liquidity[{m}] = ending + headroom", b["liquidity"][m], b["ending"][m] + b["headroom"][m])
            if not budget_only:
                chk(f"{e} opening cash identical in prior and current", data["prior"][e]["beginning"][0], data["current"][e]["beginning"][0])
        for k in ALL_KEYS:
            if k in ("floor", "headroom"):
                continue
            for m in range(N_MONTHS):
                chk(f"{cyc}.Consolidated.{k}[{m}] = Onshore + Offshore", book["Consolidated"][k][m],
                    book["Onshore"][k][m] + book["Offshore"][k][m])
        for m in range(N_MONTHS):
            chk(f"{cyc}.Consolidated.intercompany[{m}] nets to 0", book["Consolidated"]["intercompany"][m], 0.0)

    # variance bridge: prior ending + cumulative driver variances = current ending (vs-prior payloads only)
    for e in ENTITIES if not budget_only else ():
        for last in range(N_MONTHS):
            cum = sum(data["current"][e][k][m] - data["prior"][e][k][m] for k in FLOW_KEYS for m in range(last + 1))
            chk(f"bridge {e} month {last}: prior ending + cumulative variances = current ending",
                data["prior"][e]["ending"][last] + cum, data["current"][e]["ending"][last])
    return p


# --------------------------------------------------------------------------- parquet snapshots
def load_snapshot_parquet(path: PathLike):
    """Read one forecast-cycle snapshot (tidy long format) into a pandas DataFrame."""
    import pandas as pd  # local import: only needed for Parquet
    return pd.read_parquet(path)


def books_from_snapshot(df, line_key_map: Optional[Dict[str, str]] = None,
                        entity_map: Optional[Dict[str, str]] = None) -> Dict[str, Dict[str, List[float]]]:
    """Pivot a tidy snapshot into {entity: {line_key: [12 values ordered by month]}}.

    Expected columns: entity, month (YYYY-MM), line_key, amount_usd_m.
    line_key_map / entity_map optionally rename YOUR keys/entities to the contract names.
    """
    df = df.copy()
    for col in ("entity", "month", "line_key", "amount_usd_m"):
        if col not in df.columns:
            raise ValueError(f"snapshot is missing column '{col}' (found {list(df.columns)})")
    if entity_map:
        df["entity"] = df["entity"].map(lambda x: entity_map.get(x, x))
    if line_key_map:
        df["line_key"] = df["line_key"].map(lambda x: line_key_map.get(x, x))
    months = sorted(df["month"].astype(str).unique())
    if len(months) != N_MONTHS:
        raise ValueError(f"snapshot must contain exactly 12 months, found {len(months)}: {months}")
    books: Dict[str, Dict[str, List[float]]] = {}
    for e in ENTITIES:
        sub = df[df["entity"] == e]
        if sub.empty:
            raise ValueError(f"snapshot has no rows for entity '{e}'")
        books[e] = {}
        for k in ALL_KEYS:
            rows = sub[sub["line_key"] == k]
            if rows.empty:
                continue
            s = rows.assign(month=rows["month"].astype(str)).groupby("month")["amount_usd_m"].sum()
            books[e][k] = [round(float(s.get(m, 0.0)), 1) for m in months]
    return books


def _complete_derived(books: Dict[str, Dict[str, List[float]]], floors: Dict[str, float],
                      headroom: Dict[str, float]) -> None:
    """Fill subtotals / balances / policy rows that a snapshot does not carry (in place)."""
    r1 = lambda x: round(float(x) + 0.0, 1)
    for e in ENTITIES:
        b = books[e]
        missing = [k for k in FLOW_KEYS + ["beginning"] if k not in b]
        if missing and "ending" not in b:
            raise ValueError(f"{e}: snapshot is missing line keys {missing}")
        if missing:
            raise ValueError(f"{e}: snapshot is missing line keys {missing}")
        for sub, g in SUBTOTALS.items():
            b.setdefault(sub, [r1(sum(b[k][m] for k in GROUPS[g])) for m in range(N_MONTHS)])
        b.setdefault("ncf", [r1(b["cfo"][m] + b["cfi"][m] + b["cff"][m]) for m in range(N_MONTHS)])
        if "ending" not in b:
            end, cur = [], b["beginning"][0]
            for m in range(N_MONTHS):
                cur = r1(cur + b["ncf"][m])
                end.append(cur)
            b["ending"] = end
        b.setdefault("floor", [float(floors[e])] * N_MONTHS)
        b.setdefault("headroom", [float(headroom[e])] * N_MONTHS)
        b.setdefault("liquidity", [r1(b["ending"][m] + b["headroom"][m]) for m in range(N_MONTHS)])


def build_payload_from_snapshots(
    prior_path: PathLike,
    current_path: PathLike,
    *,
    floors: Optional[Dict[str, float]] = None,
    headroom: Optional[Dict[str, float]] = None,
    notes: Optional[Dict[str, Any]] = None,
    tags: Optional[Dict[str, Any]] = None,
    scenarios: Optional[Dict[str, Any]] = None,
    meta: Optional[Dict[str, Any]] = None,
    line_key_map: Optional[Dict[str, str]] = None,
    entity_map: Optional[Dict[str, str]] = None,
) -> Dict[str, Any]:
    """Build a DATA_CONTRACT.md payload from two tidy Parquet snapshots (prior and current cycle).

    floors / headroom default to the 'floor' / 'headroom' rows in the current snapshot.
    Cycle names default to the 'cycle' column of each snapshot when present.
    """
    prior_df = load_snapshot_parquet(prior_path)
    current_df = load_snapshot_parquet(current_path)
    prior = books_from_snapshot(prior_df, line_key_map, entity_map)
    current = books_from_snapshot(current_df, line_key_map, entity_map)

    def const_row(books, key, default):
        return {e: (books[e][key][0] if key in books[e] else default) for e in ENTITIES}

    floors = floors or const_row(current, "floor", 0.0)
    headroom = headroom or const_row(current, "headroom", 0.0)
    _complete_derived(prior, floors, headroom)
    _complete_derived(current, floors, headroom)

    months = sorted(current_df["month"].astype(str).unique())
    labels = []
    for m in months:
        try:
            labels.append(MONTH_LABELS[int(m[5:7]) - 1])
        except Exception:
            labels.append(m)

    def cycle_name(df, fallback):
        if "cycle" in df.columns and len(df):
            return str(df["cycle"].iloc[0])
        return fallback

    payload_meta = {
        "title": "Monthly Cash Flow Forecast vs. Prior",
        "desk": "Corporate Treasury — Consolidated",
        "prior_cycle": cycle_name(prior_df, "Prior Forecast"),
        "current_cycle": cycle_name(current_df, "Current Forecast"),
        "unit": "USD millions",
        "months": months,
        "month_labels": labels,
        "quarters": {"Q1": [0, 1, 2], "Q2": [3, 4, 5], "Q3": [6, 7, 8], "Q4": [9, 10, 11]},
        "entities": ENTITIES,
        "floors": {e: float(floors[e]) for e in ENTITIES},
        "headroom": {e: float(headroom[e]) for e in ENTITIES},
        "synthetic": False,
    }
    payload_meta.update(meta or {})

    def empty_notes():
        return {c: {e: {k: [""] * N_MONTHS for k in FLOW_KEYS} for e in ENTITIES} for c in ("prior", "current")}

    payload = {
        "meta": payload_meta,
        "lines": [dict(key=k, label=l, section=s, kind=kind) for k, l, s, kind in DEFAULT_LINES],
        "flow_keys": FLOW_KEYS,
        "groups": GROUPS,
        "prior": prior,
        "current": current,
        "notes": notes if notes is not None else empty_notes(),
        "tags": tags if tags is not None else {e: {k: [""] * N_MONTHS for k in FLOW_KEYS} for e in ENTITIES},
    }
    if scenarios is not None:
        payload["scenarios"] = scenarios
    else:
        payload["scenarios"] = {
            "delay_debt": {"label": "Delay Debt Issuance (Nov -> Dec)", "amount": 0.0},
            "pause_buybacks": {"label": "Pause Q3 Share Buybacks"},
            "receipts_stress": {"label": "Operating Receipts Stress", "min": -10, "max": 10, "step": 1},
        }
    return _json_safe(payload)


# --------------------------------------------------------------------------- rendering
def build_dashboard_html(data: Dict[str, Any], template_path: PathLike = TEMPLATE_PATH) -> str:
    """Inject a payload into the offline template and return the full self-contained HTML."""
    template = Path(template_path).read_text(encoding="utf-8")
    if template.count(DATA_PLACEHOLDER) != 1:
        raise ValueError(f"Template {template_path} must contain the data placeholder {DATA_PLACEHOLDER} exactly once")
    payload = json.dumps(_json_safe(data), allow_nan=False, ensure_ascii=False).replace("</", "<\\/")
    return template.replace(DATA_PLACEHOLDER, payload)


def render_dashboard(data: Dict[str, Any], out_path: PathLike = BASE_DIR / "forecast_dashboard_preview.html",
                     template_path: PathLike = TEMPLATE_PATH, validate: bool = True) -> Path:
    """Validate (optional) and write a self-contained offline HTML dashboard. Returns the path."""
    if validate:
        problems = validate_payload(data)
        if problems:
            raise ValueError("payload does not match DATA_CONTRACT.md:\n- " + "\n- ".join(problems))
    out = Path(out_path)
    out.write_text(build_dashboard_html(data, template_path), encoding="utf-8")
    return out


def _main() -> None:
    ap = argparse.ArgumentParser(description="Validate a forecast payload and render the offline HTML dashboard.")
    ap.add_argument("--data", type=Path, help="forecast_data.json payload (DATA_CONTRACT.md)")
    ap.add_argument("--prior", type=Path, help="prior-cycle snapshot Parquet (alternative to --data)")
    ap.add_argument("--current", type=Path, help="current-cycle snapshot Parquet (alternative to --data)")
    ap.add_argument("--out", type=Path, default=BASE_DIR / "forecast_dashboard_preview.html")
    ap.add_argument("--validate-only", action="store_true")
    a = ap.parse_args()
    if a.data:
        data = json.loads(a.data.read_text(encoding="utf-8"))
    elif a.prior and a.current:
        data = build_payload_from_snapshots(a.prior, a.current)
    else:
        data = json.loads((BASE_DIR / "sample_data.json").read_text(encoding="utf-8"))
    problems = validate_payload(data)
    print(f"validate_payload: {len(problems)} problem(s)")
    for x in problems:
        print("  -", x)
    if problems:
        raise SystemExit(1)
    if not a.validate_only:
        print("wrote", render_dashboard(data, a.out))


if __name__ == "__main__":
    _main()
