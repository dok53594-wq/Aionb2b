"""Read-only discovery of public corporate contact page links; no personal addresses."""
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit, urlunsplit
import re
from public_web import url_parts, WebError

CONTACT=re.compile(r"\b(contact(?:\s+us)?|enquir(?:y|ies)|inquir(?:y|ies)|sales|procurement|purchasing|supplier(?:s|\s+portal)?|vendor(?:s|\s+registration)?|request\s+(?:a\s+)?quote|rfq|kontakt|contactez|contato|contacto|contatti)\b|联系我们|聯絡我們|采购|採購|供应商|供應商|문의|구매|공급업체|お問い合わせ|調達",re.I)
BUYING=re.compile(r"\b(procurement|purchasing|supplier|vendor|sourcing)\b|采购|採購|供应商|供應商|조달|구매|調達",re.I)
SALES=re.compile(r"\b(sales|rfq|quote)\b|销售|銷售|견적",re.I)
NEGATIVE=re.compile(r"unsubscribe|privacy|cookie|careers|jobs|investor|media[- ]relations|press[- ]contact|login|log[- ]in|sign[- ]in|account|logout",re.I)

class PageParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True); self.skip=0; self.anchor=None; self.links=[]; self.words=[]
    def handle_starttag(self,tag,attrs):
        if tag in ("script","style","noscript","template"): self.skip+=1
        if self.skip: return
        if tag=="a":
            self.anchor=[dict(attrs).get("href",""),[]]
    def handle_endtag(self,tag):
        if tag in ("script","style","noscript","template"):
            self.skip=max(0,self.skip-1); return
        if self.skip: return
        if tag=="a" and self.anchor is not None:
            self.links.append((self.anchor[0]," ".join(self.anchor[1]))); self.anchor=None
    def handle_data(self,data):
        if self.skip: return
        self.words.append(data)
        if self.anchor is not None: self.anchor[1].append(data)

def parse_page(url,html):
    parser=PageParser(); parser.feed(html)
    _,host=url_parts(url)
    channels=[]; seen=set()
    for href,label in parser.links:
        if not href or not isinstance(href,str): continue
        label=" ".join(label.split())[:120]
        dest=urljoin(url,href)
        try: p,dest_host=url_parts(dest)
        except (ValueError,WebError,UnicodeError): continue
        # Same exact host only; no guessing paths, personal emails or third-party apps.
        if dest_host!=host or p.query or p.fragment or not p.path or p.path=="/": continue
        raw=label+" "+p.path.replace("-"," ").replace("_"," ").replace("/"," ")
        if NEGATIVE.search(raw) or not CONTACT.search(raw): continue
        channel=urlunsplit((p.scheme,p.netloc,p.path,"",""))
        if channel in seen: continue
        seen.add(channel)
        kind="PROCUREMENT_OR_SUPPLIER" if BUYING.search(raw) else "SALES_OR_RFQ" if SALES.search(raw) else "GENERAL_CONTACT"
        channels.append({"url":channel,"label":label,"type":kind,
                         "discovered_on":url,"status":"PUBLISHED_LINK_NOT_VISITED",
                         "submission_authorized":False})
    channels.sort(key=lambda c:({"PROCUREMENT_OR_SUPPLIER":0,"GENERAL_CONTACT":1,"SALES_OR_RFQ":2}[c["type"]],c["url"]))
    return {"visible_text":" ".join(" ".join(parser.words).split()),"channels":channels[:6]}

def observe_site(company,web,fixtures=None):
    sites=company.get("official_sites",[])
    if company.get("country_conflict") or len(sites)!=1:
        return {"status":"SITE_IDENTITY_AMBIGUOUS_OR_MISSING","channels":[],"visible_text":""}
    url=sites[0]
    try:
        if fixtures is not None:
            if url not in fixtures: return {"status":"NO_OFFLINE_SNAPSHOT","channels":[],"visible_text":""}
            html=fixtures[url]
        elif web is None:
            return {"status":"NOT_FETCHED_ENABLE_CONTACT_WEB","channels":[],"visible_text":""}
        else:
            html=web.page(url)
        p=parse_page(url,html)
        return {"status":"DEMO_SNAPSHOT" if fixtures is not None else "ASSERTED_SITE_PUBLIC_HTML_READ",
                "site_url":url,**p,"official_identity_independently_verified":False}
    except (ValueError,WebError,UnicodeError) as exc:
        return {"status":"SITE_REVIEW_REQUIRED","error":str(exc),"channels":[],"visible_text":""}

def contact_report(company,observation,web=None):
    channels=[]
    for c in observation.get("channels",[])[:3]:
        info=dict(c)
        if web is not None:
            try:
                web.page(info["url"])
                info["status"]="PUBLIC_PAGE_REACHABLE_IDENTITY_NOT_INDEPENDENTLY_VERIFIED"
            except WebError as exc:
                info["status"]="PUBLISHED_LINK_PAGE_NOT_VERIFIED"
                info["error"]=str(exc)
        channels.append(info)
    return {"company_id":company["company_id"],"source_website":observation.get("site_url"),
            "site_status":observation["status"],"channels":channels,
            "official_identity_independently_verified":False,
            "personal_contact_data_collected":False,"messages_sent":0}
