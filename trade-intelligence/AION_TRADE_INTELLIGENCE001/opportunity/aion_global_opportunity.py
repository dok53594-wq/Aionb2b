#!/usr/bin/env python3
"""AION GLOBAL OPPORTUNITY 001 – offline, evidence-conditioned industrial trade radar.
Uses unmodified EOG WORLD010 / OPPORTUNITY010 modules. No network, emails,
orders, model training or deployment. Human-declared evidence is not authenticated.
Python >=3.9; standard library only.
"""
from __future__ import annotations
import argparse
import csv
import hashlib
import json
import sys
from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from fractions import Fraction
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "native"))
from world_origin import utc
from world_extract import Snapshot, uri_ok
from world_temporal import ObservationBounds, temporal_lineage
from oi_discovery import Event, Interval, Timing, discover
from forecast_robustness import expectation_bounds

VERSION = "AION-GLOBAL-OPPORTUNITY-001"
TARGET = "AION_INDUSTRIAL_TRADE"
ROUTE_RULES = {
    "FACILITY_EXPANSION": ("R01", "sales", 1, ["Published expansion", "Potential equipment use", "Research procurement needs"]),
    "PROCUREMENT_NOTICE": ("R02", "sales", 1, ["Public procurement notice", "Product specification match", "Verify eligibility and deadline"]),
    "DISTRIBUTOR_EXPANSION": ("R03", "sales", 2, ["Distributor line expansion", "Product portfolio fit", "Research channel partnership"]),
    "EQUIPMENT_UPGRADE": ("R04", "sales", 2, ["Published equipment upgrade", "Potential complementary equipment", "Confirm technical fit"]),
    "COMPETITOR_CHANGE": ("R05", "monitor", 3, ["Reported competitor change", "Check equivalent product and terms", "Review competitive strategy"]),
    "TRADE_POLICY_CHANGE": ("R06", "monitor", 3, ["Reported trade policy change", "Confirm HS/origin/effective date", "Review landed cost"]),
}
ROUTES = [
    {"route_id": rid, "parent": "AION_001", "source_kind": kind, "target": TARGET,
     "owner": "AION", "economic_mode": mode, "mechanism": mechanism,
     "research_priority": priority,
     "controls": ["same cutoff; no event", "existing buyer research baseline"],
     "falsifiers": ["source is stale, duplicate or contradicted",
                    "product/market mismatch or opportunity expired",
                    "no incremental qualified lead or economic value in later evaluation"],
     "required": ["documentary source and observation time", "human-reviewed event classification",
                  "company and product identity", "independently observed outcome for performance claims"],
     "literature": []}
    for kind, (rid, mode, priority, mechanism) in ROUTE_RULES.items()
]
SOURCE_WEIGHTS = {"official": 25, "company": 25, "industry": 15, "news": 10, "other": 0}
MONEY_FIELDS = ("unit_invoice_price", "unit_fob_value", "manufacturing_per_unit",
                "packaging_per_unit", "seller_logistics_total", "seller_duty_tax_total",
                "other_seller_cost_total", "risk_reserve_total", "commission_rate")

def require(condition, message):
    if not condition:
        raise ValueError(message)

def digest(value):
    return hashlib.sha256(value).hexdigest()

def canonical(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False)

def text_field(obj, key):
    value = obj.get(key)
    require(isinstance(value, str) and bool(value.strip()) and "\n" not in value and "\r" not in value,
            f"Missing or invalid {key}")
    return value.strip()

def timestamp(obj, key):
    try:
        return utc(text_field(obj, key))
    except (ValueError, TypeError, OverflowError) as exc:
        raise ValueError(f"Invalid time {key}; timezone required") from exc

def iso(dt):
    return dt.isoformat().replace("+00:00", "Z")

def epoch(dt):
    # Exact microseconds from UTC epoch, expressed as rational seconds.
    delta = dt - datetime(1970, 1, 1, tzinfo=timezone.utc)
    return Fraction(delta.days * 86400 + delta.seconds) + Fraction(delta.microseconds, 1000000)

def tags(obj, key):
    vals = obj.get(key)
    require(isinstance(vals, list) and vals and all(isinstance(x, str) and x.strip() for x in vals),
            f"{key} must be a nonempty list of tag strings")
    return {x.strip().casefold() for x in vals}

def unique_index(rows, key, label):
    require(isinstance(rows, list) and len(rows) <= 500, f"Invalid {label} list")
    result = {}
    for row in rows:
        require(isinstance(row, dict), f"Invalid {label} row")
        ident = text_field(row, key)
        require(ident not in result, f"Duplicate {label} ID: {ident}")
        result[ident] = row
    return result

def decimal_field(obj, name):
    raw = obj.get(name)
    require(type(raw) in (int, str), f"{name} must be an exact decimal string or integer")
    try:
        value = Decimal(raw)
    except InvalidOperation as exc:
        raise ValueError(f"Invalid decimal {name}") from exc
    require(value.is_finite() and 0 <= value <= Decimal("1000000000000"),
            f"{name} must be finite and nonnegative")
    return value

def money(value):
    return format(value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP), "f")

def validate_url(value, mode):
    require(uri_ok(value), "Source must have a valid HTTP(S) URL")
    host = urlsplit(value).hostname or ""
    require(mode == "DEMO" or not (host.endswith(".invalid") or host in {"example.com", "example.org", "example.net", "localhost"}),
            "Demo/example URL not allowed in RESEARCH mode")

def verify_native_sources():
    manifest = json.loads((ROOT / "native" / "source_manifest.json").read_text(encoding="utf-8"))
    for name, rec in manifest["members"].items():
        require(digest((ROOT / name).read_bytes()) == rec["sha256"], f"Native source changed: {name}")
    return manifest["archive_sha256"]

def validate_entity(row, cutoff, mode, *, company=False):
    text_field(row, "name")
    validate_url(text_field(row, "source_url"), mode)
    require(type(row.get("is_demo")) is bool and row["is_demo"] == (mode == "DEMO"),
            "Entity demo status does not match run mode")
    require(timestamp(row, "as_of") <= cutoff, "Entity data is later than cutoff")
    tags(row, "tags")
    if company:
        country = text_field(row, "country").upper()
        require(len(country) == 2 and country.isascii() and country.isalpha(), "Use ISO alpha-2 country")
        require(row.get("review_state") in ("REVIEWED", "UNREVIEWED"), "Invalid company review state")

def opportunity_economics(group, cutoff, mode):
    """Conditional transaction contribution: not company net income or expected actual profit."""
    require(timestamp(group, "as_of") <= cutoff, "Quote scenario later than cutoff")
    require(group.get("basis") == "ASSUMPTION", "Quote scenarios must be labeled ASSUMPTION")
    require(group.get("currency") == "USD", "001 accepts only USD; normalize externally with dated FX evidence")
    sc = group.get("scenarios")
    require(isinstance(sc, list) and 1 <= len(sc) <= 20, "Require 1–20 scenarios")
    data, exact_net, weights = [], [], []
    ids = set()
    for s in sc:
        ident = text_field(s, "scenario")
        require(ident not in ids, "Duplicate scenario name"); ids.add(ident)
        q = s.get("quantity")
        require(type(q) is int and 1 <= q <= 10000000, "Quantity must be positive integer")
        v = {k: decimal_field(s, k) for k in MONEY_FIELDS}
        require(v["unit_invoice_price"] > 0 and 0 < v["unit_fob_value"] <= v["unit_invoice_price"], "Invalid quoted price / FOB base")
        require(0 <= v["commission_rate"] <= Decimal("1"), "Commission must be in [0, 1]")
        revenue = v["unit_invoice_price"] * q
        commission = v["unit_fob_value"] * q * v["commission_rate"]
        costs = ((v["manufacturing_per_unit"] + v["packaging_per_unit"]) * q +
                 v["seller_logistics_total"] + v["seller_duty_tax_total"] +
                 v["other_seller_cost_total"] + v["risk_reserve_total"] + commission)
        net = revenue - costs
        row = {"scenario": ident, "quantity": q, "sales_revenue_usd": money(revenue),
               "commission_usd": money(commission), "seller_costs_usd": money(costs),
               "transaction_contribution_usd": money(net),
               "contribution_margin_pct": money(net / revenue * 100)}
        data.append(row); exact_net.append(Fraction(net))
        if "weight" in s:
            weights.append(Fraction(decimal_field(s, "weight")))
    result = {"status": "CONDITIONAL_ASSUMPTIONS_NOT_FORECAST", "scenarios": data,
              "min_contribution_usd": money(Decimal(min(exact_net).numerator)/Decimal(min(exact_net).denominator)),
              "max_contribution_usd": money(Decimal(max(exact_net).numerator)/Decimal(max(exact_net).denominator)),
              "expected_profit": None, "actual_profit": None, "actual_purchase_probability": None}
    if weights:
        require(len(weights) == len(sc) and sum(weights) == 1, "All scenario weights must sum exactly to one")
        require("tv_radius" in group, "Specify TV radius for scenario-weight uncertainty")
        radius = Fraction(decimal_field(group, "tv_radius"))
        require(radius <= 1, "TV radius must be <=1")
        # Direct call into unmodified EOG finite-outcome sensitivity implementation.
        b = expectation_bounds(weights, exact_net, radius)
        def frac_money(x):
            return money(Decimal(x.numerator)/Decimal(x.denominator))
        result["conditional_weighted_contribution"] = {
            "nominal_usd": frac_money(b.nominal), "lower_usd": frac_money(b.lower), "upper_usd": frac_money(b.upper),
            "weights": "USER_ASSUMED_NOT_LEARNED", "tv_radius": str(radius)}
    return result

def run(payload):
    require(isinstance(payload, dict), "Input must be a JSON object")
    mode = payload.get("mode")
    require(mode in ("DEMO", "RESEARCH"), "mode must be DEMO or RESEARCH")
    cutoff = timestamp(payload, "as_of")
    source_sha256 = verify_native_sources()
    companies = unique_index(payload.get("companies"), "company_id", "companies")
    products = unique_index(payload.get("products"), "product_id", "products")
    events = unique_index(payload.get("events"), "record_id", "events")
    require(len(events) <= 60, "Batch limit: 60 event records (WORLD010)")
    for p in products.values(): validate_entity(p, cutoff, mode)
    for c in companies.values(): validate_entity(c, cutoff, mode, company=True)
    quote_index = {}
    groups = payload.get("quote_options", [])
    require(isinstance(groups, list) and len(groups) <= 500, "Invalid quote_options list")
    event_ids = {text_field(e, "event_id") for e in events.values()}
    for group in groups:
        require(isinstance(group, dict), "Invalid quote group")
        key = (text_field(group, "event_id"), text_field(group, "product_id"))
        require(key not in quote_index and key[1] in products and key[0] in event_ids, "Duplicate or unknown quote key")
        quote_index[key] = group

    snapshots, bounds, oi_events, timing = [], [], [], {}
    visible, rejected = {}, []
    root_rows = defaultdict(list)
    for rid, e in sorted(events.items()):
        eid, kind = text_field(e, "event_id"), text_field(e, "kind")
        require(kind in ROUTE_RULES, f"Unsupported event kind: {kind}")
        earliest, latest, observed, occurred = [timestamp(e, k) for k in
            ("observed_earliest", "observed_latest", "observed_at", "published_at")]
        require(occurred <= earliest <= observed <= latest, f"Invalid evidence time ordering: {rid}")
        if latest > cutoff:
            rejected.append({"record_id": rid, "event_id": eid, "reason": "AFTER_OR_STRADDLES_CUTOFF"})
            continue
        require(type(e.get("is_demo")) is bool and e["is_demo"] == (mode == "DEMO"),
                "Event demo status does not match run mode")
        uri = text_field(e, "source_url")
        validate_url(uri, mode)
        publisher, issuer, doc, version = [text_field(e, k) for k in ("publisher", "issuer", "document_id", "version")]
        excerpt = e.get("excerpt")
        require(isinstance(excerpt, str) and 10 <= len(excerpt.strip()) <= 4000, "Provide 10–4000 characters of source excerpt")
        require(e.get("source_type") in SOURCE_WEIGHTS, "Unknown declared source_type")
        require(e.get("review_state") in ("REVIEWED", "UNREVIEWED"), "Invalid event review_state")
        company_id = e.get("company_id")
        require(company_id is None or company_id in companies, "Unknown company_id")
        if ROUTE_RULES[kind][1] == "sales":
            require(company_id in companies, "Sales route requires known company_id")
        country = text_field(e, "country").upper()
        require(len(country) == 2 and country.isascii() and country.isalpha(), "Use ISO alpha-2 country")
        if company_id:
            require(country == companies[company_id]["country"].upper(), "Event/company country mismatch")
        need_tags = tags(e, "need_tags")
        # Explicit envelope: the engine adds declared headers, not source-authenticated metadata.
        envelope = f"Issuer: {issuer}\nDocument ID: {doc}\nVersion: {version}\n{excerpt.strip()}".encode("utf-8")
        nlines = len(envelope.decode().splitlines())
        snapshots.append(Snapshot(rid, eid, publisher, uri, iso(observed), envelope, (4,nlines), (1,3)))
        bounds.append(ObservationBounds(rid, iso(earliest), iso(latest), "DECLARED_UTC"))
        oi_events.append(Event(eid, kind, digest(envelope), rid,
                               Interval(epoch(earliest), epoch(latest), "DECLARED_UTC", "seconds")))
        root_rows[eid].append(rid)
        visible[rid] = {"event": e, "kind": kind, "earliest": earliest, "latest": latest,
                        "observed": observed, "published": occurred, "excerpt_sha256": digest(excerpt.encode()),
                        "envelope_sha256": digest(envelope), "country": country, "tags": need_tags,
                        "company_id": company_id}
        if e.get("expires_at") is not None:
            expiry = timestamp(e, "expires_at")
            require(expiry >= occurred, "Expiry before publication")
            # Delay range refers to work after receipt; current-cutoff expiry checked separately.
            analysis = e.get("analysis_seconds", [0, 0])
            execution = e.get("execution_seconds", [0, 0])
            for a in (analysis, execution):
                require(isinstance(a, list) and len(a) == 2 and all(type(x) is int for x in a) and 0 <= a[0] <= a[1],
                        "Delay range must be nonnegative exact seconds")
            t = Timing(Interval(epoch(expiry), epoch(expiry), "DECLARED_UTC", "seconds"),
                       tuple(map(Fraction, analysis)), tuple(map(Fraction, execution)))
            timing[(eid, ROUTE_RULES[kind][0])] = t
            visible[rid]["expires"] = expiry
            visible[rid]["max_delay"] = analysis[1] + execution[1]
            visible[rid]["delay_ranges"] = (tuple(analysis), tuple(execution))
    # Conflicting declared root classifications or identities held, not guessed.
    conflicts = set()
    for eid, ids in root_rows.items():
        keys = {(visible[r]["kind"],visible[r]["company_id"],visible[r]["country"],
                 tuple(sorted(visible[r]["tags"])),visible[r]["envelope_sha256"],
                 visible[r].get("expires"),visible[r].get("delay_ranges"),
                 visible[r]["published"],visible[r]["event"]["source_type"],
                 visible[r]["event"]["review_state"]) for r in ids}
        if len(keys) != 1:
            conflicts.add(eid)
            rejected.append({"event_id": eid, "record_ids": ids, "reason": "ROOT_EVENT_METADATA_OR_VERSION_CONFLICT"})
    world = temporal_lineage(snapshots, iso(cutoff), bounds=bounds)
    # Native OI010 groups repeat root events. One representative for identical envelopes only.
    chosen_ids = {min(ids, key=lambda rid: (visible[rid]["latest"], rid))
                  for eid, ids in root_rows.items() if eid not in conflicts}
    # Repeated records do not establish a unique first receipt. Keep native timing unknown.
    timing = {key: value for key, value in timing.items() if len(root_rows[key[0]]) == 1}
    native = discover(ROUTES, [ev for ev in oi_events if ev.record_id in chosen_ids],
                      target=TARGET, world=world, timing=timing)
    opportunities, monitors = [], []
    for route in native:
        rid = route["record_ids"][0]; v = visible[rid]; e = v["event"]
        eid, kind = route["event_id"], v["kind"]
        if route["status"] != "RESEARCH_CANDIDATE_ONLY":
            rejected.append({"event_id": eid, "record_id": rid, "reason": route["status"]}); continue
        if "expires" in v and (epoch(v["expires"]) <= epoch(cutoff)+v["max_delay"]):
            rejected.append({"event_id": eid, "record_id": rid, "reason": "EXPIRED_OR_INSUFFICIENT_CURRENT_WINDOW"}); continue
        company = companies.get(v["company_id"])
        if e["review_state"] != "REVIEWED" or (company is not None and company["review_state"] != "REVIEWED"):
            rejected.append({"event_id": eid, "record_id": rid, "reason": "HUMAN_REVIEW_REQUIRED"}); continue
        base = {"event_id": eid, "record_id": rid, "kind": kind, "country": v["country"],
                "company_id": v["company_id"], "company_name": company["name"] if company else None,
                "company_source_url": company["source_url"] if company else None,
                "source_url": e["source_url"], "publisher": e["publisher"],
                "excerpt": e["excerpt"], "excerpt_sha256": v["excerpt_sha256"],
                "declared_envelope_sha256": v["envelope_sha256"], "published_at": iso(v["published"]),
                "observed_at": iso(v["observed"]), "observation_latest": iso(v["latest"]),
                "root_record_ids": sorted(root_rows[eid]),
                "evidence_status": "HUMAN_DECLARED_SOURCE_NOT_AUTHENTICATED",
                "native_route_id": route["route_id"], "native_route_status": route["status"],
                "mechanism_hypothesis": route["mechanism"], "falsifiers": route["falsifiers"],
                "required_evidence": route["required_evidence"],
                "native_event_window_status": route["timing"]["status"], "core_status": route["core_status"],
                "actual_purchase_probability": None, "actual_expected_net": None,
                "execution_authorized": False, "commercial_claim_authorized": False}
        if route["mode"] == "monitor":
            monitors.append({**base, "status": "REVIEW_MARKET_CHANGE",
                             "recommended_action": route["mechanism"][-1]})
            continue
        matches = 0
        for pid, p in sorted(products.items()):
            ptags = tags(p, "tags")
            overlap = ptags & v["tags"]
            if not overlap:
                continue
            company_overlap = ptags & tags(company, "tags")
            if not company_overlap:
                continue
            matches += 1
            # Transparent heuristic priorities, not probability; no automatic execution.
            fit = 40 * len(overlap) // len(v["tags"])
            buyer_fit = 20 * len(company_overlap) // len(ptags)
            age_days = max(0, (cutoff-v["published"]).days)
            freshness = 15 if age_days <= 7 else 10 if age_days <= 30 else 5 if age_days <= 90 else 0
            source_points = SOURCE_WEIGHTS[e["source_type"]]
            score = fit + buyer_fit + freshness + source_points
            econ = opportunity_economics(quote_index[(eid,pid)], cutoff, mode) if (eid,pid) in quote_index else None
            opportunities.append({**base, "candidate_id": digest(canonical([route["candidate_id"],pid]).encode()),
                "product_id": pid, "product_name": p["name"], "product_source_url": p["source_url"],
                "matched_need_tags": sorted(overlap), "matched_company_tags": sorted(company_overlap),
                "status": "DEMO_RESEARCH_CANDIDATE" if mode == "DEMO" else "RESEARCH_CANDIDATE_ONLY",
                "priority_score": score, "priority_score_type": "UNCALIBRATED_HEURISTIC_NOT_PROBABILITY",
                "score_breakdown": {"product_fit": fit, "company_fit": buyer_fit,
                                    "publication_recency": freshness, "declared_source_type": source_points},
                "economics": econ,
                "recommended_action": "Review technical application, procurement authority and contact channel; no message sent.",
                "buyer_portal_note": "Build a product comparison / indicative quote after human qualification."})
        if not matches:
            rejected.append({"event_id": eid, "record_id": rid, "reason": "NO_EXPLICIT_PRODUCT_COMPANY_NEED_MATCH"})
    opportunities.sort(key=lambda x: (-x["priority_score"], x["event_id"], x["product_id"]))
    return {"engine": VERSION, "mode": mode, "as_of": iso(cutoff), "native_archive_sha256": source_sha256,
            "inference_type": "EVIDENCE_CONDITIONED_ROUTE_MATCHING_AND_SCENARIO_ARITHMETIC",
            "data_authenticated": False, "model_trained": False, "industry_prediction_validated": False,
            "actual_external_actions": 0, "actual_profit": None,
            "count": {"input_event_records": len(events), "visible": len(visible), "native_routes": len(native),
                      "sales_candidates": len(opportunities), "monitor_events": len(monitors), "rejected": len(rejected)},
            "opportunities": opportunities, "monitor_events": monitors, "rejections": rejected,
            "world_diagnostics": {"visible_record_ids": world["visible_record_ids"],
                                  "missing_observation_bounds": world["missing_observation_bounds"],
                                  "unresolved_version_identity": world["unresolved_version_identity"],
                                  "lexical_candidate_pairs": len(world["lexical_observation_pairs"]),
                                  "independence_verified": False},
            "limitations": ["Input event labels and source facts are human declarations, not independently authenticated.",
                            "Native OI matching is catalogue-based and does not prove cause, future demand or purchase intent.",
                            "Priority score is heuristic, not a probability; no market revenue or deal forecast produced.",
                            "Conditional quote economics omit costs absent from inputs; no real order or actual profit.",
                            "No live data collection, contact, buyer/seller integration or automatic deployment."]}

def write_report(report, folder):
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    p = folder / "opportunity_report.json"
    p.write_text(json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False), encoding="utf-8")
    keys = ["status","priority_score","country","company_name","product_name","kind","event_id",
            "source_url","published_at","recommended_action","actual_purchase_probability"]
    with (folder/"opportunity_radar.csv").open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=keys, extrasaction="ignore");w.writeheader()
        # Prevent spreadsheet formula injection from externally supplied text.
        def safe(x):
            return ("'"+x) if isinstance(x,str) and x.lstrip().startswith(("=","+","-","@")) else x
        for row in report["opportunities"]:
            w.writerow({k:safe(row.get(k)) for k in keys})
    return p

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--demo", action="store_true", help="Run explicit fictional fixture")
    group.add_argument("--input", type=Path, help="Run user-supplied evidence JSON")
    parser.add_argument("--out", type=Path, default=Path("output"))
    args = parser.parse_args()
    source = ROOT/"demo_input.json" if args.demo else args.input
    try:
        require(source.stat().st_size <= 2_000_000, "Input exceeds 2 MB limit")
        payload = json.loads(source.read_text(encoding="utf-8"))
        report = run(payload)
        report["input_sha256"] = digest(source.read_bytes())
        path = write_report(report, args.out)
    except (ValueError, TypeError, KeyError, OSError, InvalidOperation) as exc:
        parser.exit(2, f"ERROR: {exc}\n")
    print(json.dumps({"engine": VERSION, "mode": report["mode"], **report["count"],
                      "report": str(path), "external_actions": 0}, ensure_ascii=False, indent=2))

if __name__ == "__main__":
    main()
