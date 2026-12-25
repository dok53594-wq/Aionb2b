"""Buyer discovery: Wikidata public industry/product relations + reviewed source imports.
An association is not evidence of demand or purchasing intent.
"""
import hashlib
import json
import re
from datetime import datetime, timezone
from urllib.parse import urlencode
from public_web import WebError, url_parts, domain_family

QID=re.compile(r"^Q[1-9][0-9]*$")
WD="https://www.wikidata.org"
SPARQL="https://query.wikidata.org/sparql"
def utc_now(): return datetime.now(timezone.utc).isoformat().replace("+00:00","Z")
def qid(x):
    if not isinstance(x,str) or not QID.fullmatch(x): raise ValueError("Invalid Wikidata QID")
    return x
def text(x):
    return " ".join(str(x or "").split())
def sha(s): return hashlib.sha256(s.encode("utf-8")).hexdigest()
def value(row,k): return row.get(k,{}).get("value","")
def endpoint_json(web,url,accept):
    status,final,ctype,body=web.get(url,accept=accept,limit=2000000,family=domain_family(url_parts(url)[1]))
    if status!=200: raise WebError(f"API HTTP {status}; stopped")
    if "json" not in ctype.lower(): raise WebError("API did not return JSON")
    return json.loads(body.decode("utf-8"))
def resolve_term(term,web):
    if term.get("qid"):
        return qid(term["qid"]), []
    name=text(term.get("term"))
    lang=term.get("language","en")
    if not name or len(name)>100 or not re.fullmatch(r"[a-z]{2,3}(?:-[a-zA-Z0-9]+)?",lang):
        raise ValueError("Provide short term and language or approved QID")
    url=WD+"/w/api.php?"+urlencode({"action":"wbsearchentities","search":name,"language":lang,"format":"json","limit":8})
    data=endpoint_json(web,url,"application/json")
    hits=[{"qid":x["id"],"label":x.get("label"),"description":x.get("description")} for x in data.get("search",[]) if QID.fullmatch(x.get("id",""))]
    # Intentionally never guess between ambiguous concepts. Exact label alone is not
    # enough to disambiguate unless unique among returned candidates.
    exact=[x for x in hits if text(x["label"]).casefold()==name.casefold()]
    return (exact[0]["qid"] if len(exact)==1 else None),hits

def query_string(ids, country_qid, limit):
    terms=" ".join("wd:"+qid(x) for x in sorted(set(ids)))
    if not 1<=limit<=100: raise ValueError("limit 1..100")
    return """SELECT DISTINCT ?company ?companyLabel ?country ?countryLabel ?iso ?site ?matched ?matchedLabel ?relation WHERE {
  VALUES ?matched { """+terms+""" }
  VALUES ?relation { wdt:P452 wdt:P1056 }
  ?company ?relation ?matched; wdt:P17 ?country; wdt:P856 ?site.
  ?company wdt:P31/wdt:P279* wd:Q4830453.
  FILTER(?country != wd:"""+qid(country_qid)+""")
  OPTIONAL { ?country wdt:P297 ?iso. }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
LIMIT """+str(limit)

def rows_to_candidates(rows, term_by_id, excluded_country, observed_at):
    out={}
    for row in rows:
        company=value(row,"company").rsplit("/",1)[-1]
        country=value(row,"country").rsplit("/",1)[-1]
        matched=value(row,"matched").rsplit("/",1)[-1]
        relation=value(row,"relation").rsplit("/",1)[-1]
        site=value(row,"site")
        if not all(QID.fullmatch(x) for x in (company,country,matched)) or country==excluded_country or matched not in term_by_id or relation not in ("P452","P1056"):
            continue
        try: url_parts(site)
        except (WebError,ValueError,UnicodeError): continue
        name=text(value(row,"companyLabel"))
        if not name or name==company: continue
        if company not in out:
            out[company]={"company_id":company,"name":name,"country":value(row,"iso") or None,
                          "country_name":value(row,"countryLabel"),"country_qid":country,
                          "source_url":WD+"/wiki/"+company,"official_sites":[],"associations":[],
                          "observed_at":observed_at,"source_type":"WIKIDATA_COMMUNITY_ASSERTION",
                          "identity_reviewed":False,"is_demo":False}
        rec=out[company]
        if rec["country_qid"]!=country:
            rec["country_conflict"]=True
        if site not in rec["official_sites"]: rec["official_sites"].append(site)
        assoc={"qid":matched,"label":value(row,"matchedLabel"),"relation":relation,
               "role":"INDUSTRY_ASSOCIATION_ONLY" if relation=="P452" else "PRODUCER_OR_COMPETITOR_REVIEW",
               "matched_tags":term_by_id[matched],"source_url":WD+"/wiki/"+company,
               "observed_at":observed_at}
        if assoc not in rec["associations"]: rec["associations"].append(assoc)
    return sorted(out.values(),key=lambda x:x["company_id"])

def discover(profile,web,limit=50):
    terms=profile["buyer_sectors"]
    if not 1<=len(terms)<=12: raise ValueError("Provide 1–12 buyer_sectors")
    term_by_id={}; unresolved=[]; resolved=[]; errors=[]
    for term in terms:
        try: ident,hits=resolve_term(term,web)
        except (WebError,ValueError,KeyError) as exc:
            errors.append({"stage":"TERM_RESOLUTION","term":term.get("term"),"error":str(exc)}); continue
        if not ident:
            unresolved.append({"term":term.get("term"),"choices":hits}); continue
        tags=term.get("tags",[])
        if not tags or any(not isinstance(t,str) or not t.strip() for t in tags): raise ValueError("Each sector must include target tags")
        term_by_id.setdefault(ident,[])
        term_by_id[ident]=sorted(set(term_by_id[ident]+tags))
        resolved.append({"term":term.get("term"),"qid":ident,"resolution":"USER_QID" if term.get("qid") else "UNIQUE_EXACT_LABEL_NOT_REVIEWED"})
    result=[]
    if term_by_id:
        query=query_string(term_by_id,profile.get("factory_country_qid","Q148"),limit)
        url=SPARQL+"?"+urlencode({"query":query,"format":"json"})
        try:
            data=endpoint_json(web,url,"application/sparql-results+json")
            rows=data["results"]["bindings"]
            result=rows_to_candidates(rows,term_by_id,profile.get("factory_country_qid","Q148"),utc_now())
        except (WebError,ValueError,KeyError) as exc: errors.append({"stage":"COMPANY_QUERY","error":str(exc)})
    return {"source":"WIKIDATA_LIVE_PUBLIC_QUERY","resolved_sectors":resolved,"unresolved_sectors":unresolved,"errors":errors,
            "companies":result,"coverage":"PARTIAL_NOT_EXHAUSTIVE", "purchase_intent_verified":False}
