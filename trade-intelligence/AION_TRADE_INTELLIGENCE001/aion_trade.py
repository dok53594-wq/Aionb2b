#!/usr/bin/env python3
"""AION Trade Intelligence 001: Buyer Discovery -> EOG Opportunity -> Contact.
Python 3.9+; stdlib; offline default. Live public research needs explicit flags.
"""
import argparse
import csv
import json
import re
import sys
from datetime import datetime,timezone
from pathlib import Path
from copy import deepcopy
from buyer_discovery import discover, utc_now, qid
from contact_intelligence import observe_site, contact_report
from public_web import PublicWeb, url_parts, WebError

ROOT=Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT/"opportunity"))
from aion_global_opportunity import run as run_eog

# Conservative starter dictionary. It proposes research sectors, not inferred purchase intent.
SECTOR_RULES=[
    (("forklift","warehouse","지게차","창고","叉车","仓库"),("logistics","warehousing"),"material_handling"),
    (("crane","hoist","크레인","기중기","起重机","吊车"),("construction","logistics"),"lifting_equipment"),
    (("laser","cnc","레이저","절삭","激光","数控"),("manufacturing","automotive industry"),"industrial_manufacturing"),
    (("led","lighting","조명","照明"),("construction","manufacturing"),"industrial_lighting"),
    (("pump","valve","펌프","밸브","泵","阀门"),("chemical industry","manufacturing"),"fluid_handling"),
    (("solar","photovoltaic","태양광","光伏"),("solar energy","construction"),"solar_power"),
    (("bearing","motor","베어링","모터","轴承","电机"),("manufacturing","automotive industry"),"industrial_components"),
]
def require(cond,msg):
    if not cond: raise ValueError(msg)

def normalize(s): return " ".join(str(s).casefold().split())
def matches_phrase(phrase,haystack):
    p=normalize(phrase)
    if not p: return False
    if p.isascii() and p[0].isalnum() and p[-1].isalnum():
        return re.search(r"(?<![a-z0-9])"+re.escape(p)+r"(?![a-z0-9])",haystack) is not None
    return p in haystack

def infer_sectors(product):
    hay=normalize(" ".join([product["name"],product.get("description","")," ".join(product.get("tags",[])),
                  " ".join(str(v) for v in product.get("specifications",{}).values())]))
    result={}
    for keys,sectors,tag in SECTOR_RULES:
        if any(matches_phrase(k,hay) for k in keys):
            for sec in sectors:
                result.setdefault(sec,set()).update(product["tags"]+[tag])
    for explicit in product.get("buyer_use_cases",[]):
        require(isinstance(explicit,str) and explicit.strip(),"Invalid buyer_use_cases entry")
        result.setdefault(explicit,set()).update(product["tags"])
    return [{"term":s,"language":"en","tags":sorted(tags),"origin":"RULE_PROPOSED_RESEARCH_SECTOR"}
            for s,tags in sorted(result.items())][:12]

def validate(payload, mode):
    require(isinstance(payload,dict) and payload.get("mode")==mode,"Mode mismatch")
    p=payload.get("product")
    require(isinstance(p,dict) and isinstance(p.get("name"),str) and p["name"].strip(),"Product name required")
    for k in ("product_id","source_url","as_of"):
        require(isinstance(p.get(k),str) and p[k].strip(),f"Missing product {k}")
    require(p.get("is_demo")== (mode=="DEMO"),"Product demo status mismatch")
    require(isinstance(p.get("tags"),list) and p["tags"] and all(isinstance(t,str) and t.strip() for t in p["tags"]),"Product tags required")
    require(isinstance(p.get("specifications",{}),dict),"Specifications must be object")
    reqs=p.get("technical_requirements",[])
    require(isinstance(reqs,list) and len(reqs)<=40,"Max 40 technical requirements")
    for r in reqs:
        require(isinstance(r,dict) and isinstance(r.get("name"),str) and isinstance(r.get("phrases"),list) and r["phrases"] and all(isinstance(x,str) and x.strip() for x in r["phrases"]),"Technical requirement needs name and phrase list")
    for k in ("reviewed_companies","events","quote_options"):
        require(isinstance(payload.get(k,[]),list),f"{k} must be list")
    country=p.get("factory_country","CN").upper()
    require(len(country)==2 and country.isalpha() and country.isascii(),"Factory country ISO code required")
    if p.get("factory_country_qid"):
        qid(p["factory_country_qid"])
    elif country!="CN":
        raise ValueError("Non-China factory requires factory_country_qid")
    if mode=="RESEARCH":
        url_parts(p["source_url"])
        require(not url_parts(p["source_url"])[1].endswith(".invalid"),"No demo product URL")
    return p

def approved_imports(payload,product,mode,cutoff):
    companies={}; eog_companies={}
    for c in payload.get("reviewed_companies",[]):
        require(isinstance(c,dict) and all(isinstance(c.get(k),str) and c[k].strip() for k in ("company_id","name","country","source_url","as_of")),"Company identity fields required")
        ident=c["company_id"]
        require(ident not in companies,"Duplicate reviewed company ID")
        require(c.get("is_demo")== (mode=="DEMO"),"Mixed demo/research company")
        country=c["country"].upper()
        require(len(country)==2 and country.isascii() and country.isalpha(),"Foreign company country ISO code required")
        if country==product.get("factory_country","CN").upper():
            continue
        require(c.get("review_state") in ("REVIEWED","UNREVIEWED"),"Invalid company review")
        require(isinstance(c.get("tags"),list) and c["tags"] and all(isinstance(t,str) and t.strip() for t in c["tags"]),"Company tags required")
        # Native engine validates explicit timestamps and source URL for all imported entities.
        eog_companies[ident]={k:c[k] for k in ("company_id","name","country","source_url","as_of","review_state","tags","is_demo")}
        sites=c.get("official_sites",[])
        require(isinstance(sites,list) and len(sites)<=4,"Invalid official_sites")
        for u in sites: url_parts(u)
        companies[ident]={"company_id":ident,"name":c["name"],"country":country,"country_name":c.get("country_name"),
                          "source_url":c["source_url"],"official_sites":sites,
                          "observed_at":c["as_of"],"source_type":"USER_DECLARED_COMPANY_EVIDENCE",
                          "identity_reviewed":c["review_state"]=="REVIEWED","is_demo":c["is_demo"],
                          "associations":[{"role":"USER_DECLARED_SECTOR_MATCH","matched_tags":c["tags"],
                                           "source_url":c["source_url"],"observed_at":c["as_of"]}]}
    return companies,eog_companies

def compatibility(product,company,observation):
    tags={normalize(x) for x in product["tags"]}
    assoc=company.get("associations",[])
    candidate_tags={normalize(t) for a in assoc if a["role"]!="PRODUCER_OR_COMPETITOR_REVIEW" for t in a["matched_tags"]}
    matched=sorted(tags&candidate_tags)
    competitor=any(a["role"]=="PRODUCER_OR_COMPETITOR_REVIEW" for a in assoc)
    hay=normalize(observation.get("visible_text",""))
    specs=[]
    for requirement in product.get("technical_requirements",[]):
        phrases=[p for p in requirement["phrases"] if matches_phrase(p,hay)]
        specs.append({"requirement":requirement["name"],"observed_phrases":phrases,
                      "status":"MENTION_OBSERVED_NOT_TECHNICAL_COMPATIBILITY" if phrases else "NOT_CONFIRMED"})
    points=40*len(matched)//len(tags)
    mention_points=20*sum(bool(r["observed_phrases"]) for r in specs)//len(specs) if specs else 0
    identity_points=20 if company.get("identity_reviewed") else 0
    score=points+mention_points+identity_points
    if company.get("country_conflict"):
        status="COUNTRY_CONFLICT_REVIEW"
    elif competitor and not matched:
        status="POTENTIAL_PRODUCER_OR_COMPETITOR_NOT_BUYER"
    elif matched:
        status="SECTOR_FIT_RESEARCH_CANDIDATE"
    else:
        status="INSUFFICIENT_FIT_EVIDENCE"
    return {"company_id":company["company_id"],"product_id":product["product_id"],
            "company_name":company["name"],"country":company.get("country"),"country_name":company.get("country_name"),
            "source_url":company["source_url"],"matched_sector_tags":matched,"technical_mentions":specs,
            "priority_score":score,"score_max":80,"score_type":"UNVALIDATED_DISCOVERY_HEURISTIC_NOT_PROBABILITY",
            "status":status,"potential_competitor":competitor,"actual_purchase_probability":None,
            "actual_purchase_intent_verified":False,"identity_reviewed":company.get("identity_reviewed",False)}

def run(payload,mode,web=None,live_discovery=False,contact_web=False,limit=50):
    require(not (mode=="DEMO" and (live_discovery or contact_web)), "Demo never accesses network")
    p=validate(payload,mode)
    cutoff=payload.get("as_of") if mode=="DEMO" or not (live_discovery or contact_web) else utc_now()
    require(isinstance(cutoff,str),"as_of required")
    local,reviewed=approved_imports(payload,p,mode,cutoff)
    discovery={"source":"USER_DECLARED_RECORDS_ONLY","companies":[],"resolved_sectors":[],"unresolved_sectors":[],"errors":[]}
    sectors=deepcopy(p.get("buyer_sectors") or infer_sectors(p))
    discovery["proposed_sectors"]=sectors
    if live_discovery:
        require(mode=="RESEARCH" and web is not None,"Live mode requires RESEARCH and public web client")
        if sectors:
            discovery=discover({**p,"buyer_sectors":sectors},web,limit)
            discovery["proposed_sectors"]=sectors
        else:
            discovery["errors"].append({"stage":"NO_SECTOR_RULE","error":"Add buyer_use_cases or buyer_sectors; no fabricated targets"})
    elif mode=="DEMO" and payload.get("demo_directory_response"):
        # The same public-query adapter executes against an explicit synthetic response.
        class FixtureWeb:
            def get(self,url,**kwargs):
                require(url.startswith("https://query.wikidata.org/sparql?"),"Unexpected demo request")
                return 200,url,"application/sparql-results+json",json.dumps(payload["demo_directory_response"]).encode()
        discovery=discover({**p,"buyer_sectors":sectors},FixtureWeb(),limit)
        discovery["source"]="DEMO_OFFLINE_API_FIXTURE"
        discovery["proposed_sectors"]=sectors
        for candidate in discovery["companies"]:
            candidate["is_demo"]=True
            candidate["observed_at"]=cutoff
            candidate["source_type"]="FICTIONAL_DEMO_DIRECTORY_ASSERTION"
            candidate["source_url"]="https://demo.invalid/directory/"+candidate["company_id"]
            for assoc in candidate["associations"]:
                assoc["observed_at"]=cutoff
                assoc["source_url"]=candidate["source_url"]
    if mode=="RESEARCH" and (live_discovery or contact_web):
        cutoff=utc_now()
    # A reviewed record only overrides a matching exact identity ID; preserve provenance.
    merged={c["company_id"]:c for c in discovery["companies"]}
    for ident,c in local.items():
        if ident in merged:
            candidate=merged[ident]
            if candidate.get("country") and candidate["country"]!=c["country"]:
                candidate["country_conflict"]=True
                continue
            c["associations"]+=candidate["associations"]
            c["discovery_source_url"]=candidate["source_url"]
            c["country_conflict"]=candidate.get("country_conflict",False)
        merged[ident]=c
    require(len(merged)<=150,"Maximum 150 company records in a batch")
    # EOG is called only on user-supplied real/reviewed event records; a Wikidata
    # relationship is not turned into a fabricated expansion or procurement event.
    # Events for an unreviewed/unknown company are held outside the native call.
    eligible=[]; held=[]
    for event in payload.get("events",[]):
        if event.get("company_id") is not None and (event.get("company_id") not in reviewed or merged[event["company_id"]].get("country_conflict")):
            held.append({"record_id":event.get("record_id"),"reason":"COMPANY_NOT_REVIEWED_OR_COUNTRY_CONFLICT"}); continue
        eligible.append(event)
    product={k:p[k] for k in ("product_id","name","source_url","as_of","tags","is_demo")}
    eligible_event_ids={e.get("event_id") for e in eligible}
    quotes=[]; held_quotes=[]
    for group in payload.get("quote_options",[]):
        if group.get("event_id") in eligible_event_ids:
            quotes.append(group)
        else:
            held_quotes.append({"event_id":group.get("event_id"),"reason":"NO_ELIGIBLE_EVENT"})
    native=run_eog({"mode":mode,"as_of":cutoff,"products":[product],"companies":list(reviewed.values()),"events":eligible,"quote_options":quotes})
    # A public website may offer a useful direct signal but is not an independently
    # authenticated company identity or technical spec verification.
    fixtures=payload.get("demo_site_snapshots",{}) if mode=="DEMO" else None
    obs={}
    # A bounded top-N sample prevents mass scraping; no automatic site crawl by default.
    for i,c in enumerate(sorted(merged.values(),key=lambda r:(not r["identity_reviewed"],r["company_id"]))):
        active_web=web if contact_web and i<10 else None
        obs[c["company_id"]]=observe_site(c,active_web,fixtures)
    fits=[compatibility(p,c,obs[ident]) for ident,c in merged.items()]
    event_map={}
    for o in native["opportunities"]:
        event_map.setdefault(o["company_id"],[]).append({"event_id":o["event_id"],"kind":o["kind"],"priority_score":o["priority_score"],
                    "source_url":o["source_url"],"economics":o["economics"],"status":o["status"]})
    for row in fits:
        row["eog_opportunities"]=event_map.get(row["company_id"],[])
        row["eog_best_priority_score"]=max((x["priority_score"] for x in row["eog_opportunities"]),default=None)
        row["eog_status"]="RESEARCH_EVENT_CANDIDATE" if row["eog_opportunities"] else "NO_QUALIFIED_EVENT_NO_FORECAST"
    fits.sort(key=lambda x:(x["status"] in ("COUNTRY_CONFLICT_REVIEW","POTENTIAL_PRODUCER_OR_COMPETITOR_NOT_BUYER"),
                            -(x["eog_best_priority_score"] or 0),-x["priority_score"],x["company_id"]))
    contacts=[contact_report(merged[r["company_id"]],obs[r["company_id"]],web if contact_web and i<3 else None) for i,r in enumerate(fits)]
    return {"engine":"AION-TRADE-INTELLIGENCE-001","mode":mode,"as_of":cutoff,
            "product":{"product_id":p["product_id"],"name":p["name"],"specifications":p.get("specifications",{})},
            "buyer_discovery":{**discovery,"companies":list(merged.values()),"discovery_coverage":"PARTIAL_NOT_EXHAUSTIVE"},
            "opportunity_intelligence":{"company_fit":fits,"eog_native_report":native,"held_events":held,"held_quotes":held_quotes},
            "contact_intelligence":contacts,"website_observed_at":utc_now() if contact_web else None,"counts":{"discovered_companies":len(merged),"eog_event_candidates":native["count"]["sales_candidates"],
              "contact_channels":sum(len(c["channels"]) for c in contacts),"messages_sent":0},
            "limitations":["Company associations do not prove buying intent. Sector and phrase match are unvalidated heuristics.",
                           "Wikidata is a community-maintained partial directory. Live source access can fail.",
                           "EOG is called only with supplied evidence events; no automated event extraction or prediction trained.",
                           "Published channels are not verified decision makers; no messages, purchases or factory integration."]}

def write_outputs(r,out):
    out.mkdir(parents=True,exist_ok=True)
    (out/"trade_intelligence.json").write_text(json.dumps(r,indent=2,ensure_ascii=False,allow_nan=False),encoding="utf-8")
    cols=["company_id","company_name","country","country_name","priority_score","score_max","status","eog_best_priority_score","eog_status","source_url","contact_urls","actual_purchase_probability"]
    contacts={c["company_id"]:c for c in r["contact_intelligence"]}
    with (out/"buyer_radar.csv").open("w",encoding="utf-8-sig",newline="") as f:
        w=csv.DictWriter(f,fieldnames=cols,extrasaction="ignore");w.writeheader()
        for x in r["opportunity_intelligence"]["company_fit"]:
            row={k:x.get(k) for k in cols}
            row["contact_urls"]=" | ".join(c["url"] for c in contacts[x["company_id"]]["channels"])
            for k,v in row.items():
                if isinstance(v,str) and v.lstrip().startswith(("=","+","-","@")): row[k]="'"+v
            w.writerow(row)
    return out/"trade_intelligence.json"

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    g=ap.add_mutually_exclusive_group(required=True);g.add_argument("--demo",action="store_true");g.add_argument("--input",type=Path)
    ap.add_argument("--live-discovery",action="store_true")
    ap.add_argument("--contact-web",action="store_true",help="Opt in to bounded public website GETs, respecting robots")
    ap.add_argument("--operator-contact",help="Your real operator business contact URL or email for User-Agent")
    ap.add_argument("--limit",type=int,default=50)
    ap.add_argument("--out",type=Path,default=Path("output"))
    args=ap.parse_args()
    try:
        require(1<=args.limit<=100,"Limit 1..100")
        require(not(args.demo and (args.live_discovery or args.contact_web)),"Demo never accesses the network")
        web=PublicWeb(args.operator_contact,request_budget=80) if args.live_discovery or args.contact_web else None
        source=ROOT/"demo_input.json" if args.demo else args.input
        require(source.stat().st_size<=2_000_000,"Input size limit 2MB")
        payload=json.loads(source.read_text(encoding="utf-8"))
        report=run(payload,"DEMO" if args.demo else "RESEARCH",web,args.live_discovery,args.contact_web,args.limit)
        print(json.dumps({"mode":report["mode"],**report["counts"],"output":str(write_outputs(report,args.out)),
                 "discovery_errors":report["buyer_discovery"]["errors"]},ensure_ascii=False,indent=2))
    except (ValueError,KeyError,TypeError,OSError,WebError) as exc:
        ap.exit(2,f"ERROR: {exc}\n")
if __name__=="__main__": main()
