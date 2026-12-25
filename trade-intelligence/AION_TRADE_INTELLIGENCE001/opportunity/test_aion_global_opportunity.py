import copy
import json
import unittest
from pathlib import Path
from aion_global_opportunity import run, verify_native_sources

D = json.loads((Path(__file__).parent / "demo_input.json").read_text())

class OpportunityTests(unittest.TestCase):
    def data(self):
        return copy.deepcopy(D)

    def test_demo_counts_and_no_action(self):
        r = run(self.data())
        self.assertEqual(r["count"], {"input_event_records":5,"visible":5,"native_routes":4,
                   "sales_candidates":5,"monitor_events":1,"rejected":1})
        self.assertEqual(r["actual_external_actions"], 0)
        self.assertFalse(r["industry_prediction_validated"])
        for o in r["opportunities"]:
            self.assertIsNone(o["actual_purchase_probability"])
            self.assertIsNone(o["actual_expected_net"])
            self.assertFalse(o["execution_authorized"])
            self.assertFalse(o["commercial_claim_authorized"])

    def test_duplicate_root_not_double_counted(self):
        a = self.data()
        a["events"].pop()
        x,y = run(a),run(self.data())
        self.assertEqual([(r["event_id"],r["product_id"],r["priority_score"]) for r in x["opportunities"]],
                         [(r["event_id"],r["product_id"],r["priority_score"]) for r in y["opportunities"]])
        self.assertTrue(all(o["native_event_window_status"] == "UNKNOWN" for o in y["opportunities"] if o["event_id"]=="EV-01"))

    def test_root_conflict_held(self):
        a=self.data(); a["events"][-1]["version"]="v2"
        r=run(a)
        self.assertFalse(any(o["event_id"]=="EV-01" for o in r["opportunities"]))
        self.assertTrue(any(x["reason"]=="ROOT_EVENT_METADATA_OR_VERSION_CONFLICT" for x in r["rejections"]))

    def test_future_record_excluded(self):
        a=self.data(); e=copy.deepcopy(a["events"][0])
        e["record_id"]="REC-FUTURE"; e["event_id"]="EV-FUTURE"
        for k in ("published_at","observed_earliest","observed_at","observed_latest"):
            e[k]="2027-01-01T00:00:00Z"
        a["events"].append(e)
        r=run(a); self.assertEqual(r["opportunities"],run(self.data())["opportunities"])
        self.assertTrue(any(x["reason"]=="AFTER_OR_STRADDLES_CUTOFF" for x in r["rejections"]))

    def test_unreviewed_blocked(self):
        a=self.data(); a["events"][1]["review_state"]="UNREVIEWED"
        r=run(a)
        self.assertFalse(any(o["event_id"]=="EV-02" for o in r["opportunities"]))
        self.assertTrue(any(x["reason"]=="HUMAN_REVIEW_REQUIRED" for x in r["rejections"]))

    def test_expired_blocked(self):
        r=run(self.data())
        self.assertFalse(any(x["event_id"]=="EV-04" for x in r["opportunities"]))
        self.assertTrue(any(x["reason"]=="EXPIRED_OR_INSUFFICIENT_CURRENT_WINDOW" for x in r["rejections"]))

    def test_demo_not_research(self):
        a=self.data(); a["mode"]="RESEARCH"
        with self.assertRaises(ValueError): run(a)

    def test_research_reject_example_url(self):
        a=self.data(); a["mode"]="RESEARCH"
        for key in ("products","companies","events"):
            for e in a[key]: e["is_demo"]=False
        with self.assertRaisesRegex(ValueError, "Demo/example"): run(a)

    def test_no_product_match(self):
        a=self.data()
        for p in a["products"]: p["tags"]=["unrelated_product"]
        r=run(a)
        self.assertEqual(r["count"]["sales_candidates"],0)

    def test_quote_math(self):
        r=run(self.data()); econ=next(x["economics"] for x in r["opportunities"] if x["economics"])
        base=next(x for x in econ["scenarios"] if x["scenario"]=="BASE")
        self.assertEqual(base["commission_usd"],"660.00")
        self.assertEqual(base["seller_costs_usd"],"16710.00")
        self.assertEqual(base["transaction_contribution_usd"],"5290.00")
        self.assertEqual(econ["conditional_weighted_contribution"]["nominal_usd"],"5088.00")
        self.assertEqual(econ["conditional_weighted_contribution"]["lower_usd"],"4191.50")
        self.assertEqual(econ["conditional_weighted_contribution"]["upper_usd"],"5984.50")
        self.assertIsNone(econ["expected_profit"])

    def test_invalid_quote_weights(self):
        a=self.data(); a["quote_options"][0]["scenarios"][0]["weight"]="0.9"
        with self.assertRaisesRegex(ValueError, "sum exactly"): run(a)

    def test_future_company_data(self):
        a=self.data(); a["companies"][0]["as_of"]="2027-01-01T00:00:00Z"
        with self.assertRaisesRegex(ValueError, "later than cutoff"): run(a)

    def test_duplicate_record_id(self):
        a=self.data(); a["events"].append(copy.deepcopy(a["events"][0]))
        with self.assertRaisesRegex(ValueError,"Duplicate events ID"): run(a)

    def test_native_integrity(self):
        self.assertEqual(verify_native_sources(),"276058043b3ba532fca5321d0b2e49394a35d92f4a803b8c587d4bb6dc029ea3")

    def test_empty_research(self):
        r=run({"mode":"RESEARCH","as_of":"2026-12-25T00:00:00Z",
               "products":[],"companies":[],"events":[],"quote_options":[]})
        self.assertEqual(r["count"]["sales_candidates"],0)
        self.assertFalse(r["data_authenticated"])

if __name__ == "__main__":
    unittest.main()
