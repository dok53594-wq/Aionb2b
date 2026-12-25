import copy
import json
import unittest
from pathlib import Path
from urllib.parse import parse_qs,urlsplit
from aion_trade import run,infer_sectors,compatibility
from buyer_discovery import discover, resolve_term, query_string, rows_to_candidates
from contact_intelligence import parse_page,observe_site,contact_report
from public_web import url_parts,WebError
from aion_global_opportunity import verify_native_sources

DEMO=json.loads((Path(__file__).parent/"demo_input.json").read_text())

class MockWeb:
    def __init__(self,bindings=None,hits=None,fail=False):
        self.bindings=bindings or []
        self.hits=hits or []
        self.fail=fail;self.calls=[]
    def get(self,url,**kwargs):
        self.calls.append((url,kwargs))
        if self.fail: raise WebError("mock unavailable")
        response={"search":self.hits} if "/w/api.php" in url else {"results":{"bindings":self.bindings}}
        return 200,url,"application/json",json.dumps(response).encode()

class TradeTests(unittest.TestCase):
    def test_full_demo_three_stages(self):
        r=run(copy.deepcopy(DEMO),"DEMO")
        self.assertEqual(r["counts"],{"discovered_companies":4,"eog_event_candidates":1,"contact_channels":4,"messages_sent":0})
        self.assertEqual(r["buyer_discovery"]["source"],"DEMO_OFFLINE_API_FIXTURE")
        self.assertEqual(r["opportunity_intelligence"]["eog_native_report"]["native_archive_sha256"],verify_native_sources())
        self.assertTrue(all(x["actual_purchase_probability"] is None for x in r["opportunity_intelligence"]["company_fit"]))
        self.assertTrue(all(c["messages_sent"]==0 for c in r["contact_intelligence"]))

    def test_unreviewed_directory_does_not_get_fake_event(self):
        r=run(copy.deepcopy(DEMO),"DEMO")
        row=next(x for x in r["opportunity_intelligence"]["company_fit"] if x["company_id"]=="Q999999999992")
        self.assertEqual(row["eog_status"],"NO_QUALIFIED_EVENT_NO_FORECAST")
        self.assertIsNone(row["eog_best_priority_score"])
        self.assertFalse(row["actual_purchase_intent_verified"])
        self.assertEqual(row["technical_mentions"][1]["status"],"NOT_CONFIRMED")

    def test_demo_network_blocked(self):
        with self.assertRaisesRegex(ValueError,"never accesses"):
            run(copy.deepcopy(DEMO),"DEMO",MockWeb(),True,False)

    def test_factory_country_excluded(self):
        d=copy.deepcopy(DEMO)
        d["reviewed_companies"][0]["country"]="CN"
        r=run(d,"DEMO")
        self.assertFalse(any(c["company_id"]=="DEMO-C1" for c in r["buyer_discovery"]["companies"]))
        self.assertEqual(r["counts"]["eog_event_candidates"],0)
        self.assertGreater(len(r["opportunity_intelligence"]["held_quotes"]),0)

    def test_rule_inference(self):
        p=copy.deepcopy(DEMO["product"])
        sectors=infer_sectors(p)
        self.assertIn("logistics",[s["term"] for s in sectors])
        self.assertIn("forklift",sectors[0]["tags"])

    def test_unknown_product_no_guess(self):
        p={"name":"unknown item","tags":["misc"],"specifications":{}}
        self.assertEqual(infer_sectors(p),[])

    def test_exact_resolution_and_correct_host(self):
        w=MockWeb(hits=[{"id":"Q10","label":"logistics","description":"unit test"}])
        resolved,_=resolve_term({"term":"logistics"},w)
        self.assertEqual(resolved,"Q10")
        self.assertEqual(w.calls[0][1]["family"],"wikidata.org")

    def test_ambiguous_resolution_held(self):
        w=MockWeb(hits=[{"id":"Q10","label":"logistics"},{"id":"Q11","label":"Logistics"}])
        ident,hits=resolve_term({"term":"logistics"},w)
        self.assertIsNone(ident);self.assertEqual(len(hits),2)

    def test_query_reject_injection(self):
        with self.assertRaises(ValueError): query_string(["Q1 } UNION {"],"Q148",10)

    def test_query_adapter_result_dedup_and_country(self):
        row=DEMO["demo_directory_response"]["results"]["bindings"][0]
        origin=copy.deepcopy(row);origin["country"]["value"]="http://www.wikidata.org/entity/Q148"
        d=discover(DEMO["product"],MockWeb(bindings=[row,row,origin]),10)
        self.assertEqual(len(d["companies"]),1)
        self.assertEqual(len(d["companies"][0]["associations"]),1)

    def test_api_failure_not_fabricated(self):
        d=discover(DEMO["product"],MockWeb(fail=True),10)
        self.assertEqual(d["companies"],[])
        self.assertEqual(d["errors"][0]["stage"],"COMPANY_QUERY")

    def test_producer_not_assumed_buyer(self):
        row=copy.deepcopy(DEMO["demo_directory_response"]["results"]["bindings"][0])
        row["relation"]["value"]="http://www.wikidata.org/prop/direct/P1056"
        c=rows_to_candidates([row],{"Q999999999991":["forklift"]},"Q148",DEMO["as_of"])[0]
        f=compatibility(DEMO["product"],c,{"visible_text":""})
        self.assertEqual(f["status"],"POTENTIAL_PRODUCER_OR_COMPETITOR_NOT_BUYER")

    def test_contact_links_no_personal_or_external(self):
        r=parse_page("https://demo.invalid/",'<a href="/procurement">Procurement</a><a href="/contact">Contact</a><a href="mailto:private@demo.invalid">Contact</a><a href="https://third.invalid/contact">Contact</a><a href="/login">Supplier login</a>')
        self.assertEqual([c["url"] for c in r["channels"]],["https://demo.invalid/procurement","https://demo.invalid/contact"])

    def test_no_invented_contact(self):
        r=parse_page("https://demo.invalid/","<p>About us</p>")
        self.assertEqual(r["channels"],[])

    def test_contact_unavailable(self):
        class Blocked:
            def page(self,url): raise WebError("robots refused")
        c={"company_id":"X","official_sites":["https://demo.invalid/"]}
        o=observe_site(c,Blocked())
        self.assertEqual(o["status"],"SITE_REVIEW_REQUIRED")
        self.assertEqual(contact_report(c,o)["channels"],[])

    def test_ambiguous_site_held(self):
        r=observe_site({"official_sites":["https://a.invalid/","https://b.invalid/"]},None)
        self.assertEqual(r["status"],"SITE_IDENTITY_AMBIGUOUS_OR_MISSING")

    def test_https_only_credentials_blocked(self):
        for bad in ["http://demo.invalid/","https://name:secret@demo.invalid/","https://demo.invalid:8080/","https://localhost/"]:
            with self.assertRaises((WebError,ValueError)): url_parts(bad)

    def test_missing_operator_contact_invalid(self):
        from public_web import PublicWeb
        with self.assertRaises(ValueError): PublicWeb(None)

    def test_native_source_integrity(self):
        self.assertEqual(verify_native_sources(),"276058043b3ba532fca5321d0b2e49394a35d92f4a803b8c587d4bb6dc029ea3")

if __name__=="__main__": unittest.main()
