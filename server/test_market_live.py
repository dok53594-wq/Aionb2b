"""Tests for GET /market/live (live_market.v1) in server/app.py — stdlib unittest only.

Run:  python3 server/test_market_live.py -v
"""
import json
import os
import re
import shutil
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from http.server import HTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

_TMPROOT = tempfile.mkdtemp(prefix="aion-market-test-")
os.environ["AION_DB_PATH"] = os.path.join(_TMPROOT, "events.db")
os.environ["MARKET_CACHE_PATH"] = os.path.join(_TMPROOT, "market_cache.json")
import app  # noqa: E402

FRANK = app.FRANKFURTER_URL
ER = app.ER_API_URL
ISO_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$")
FRANK_RATES = {"CNY": 6.7, "KRW": 1338.46, "EUR": 0.93542, "GBP": 0.78251, "CAD": 1.4369, "AUD": 1.5403, "JPY": 161.79}
ER_RATES = {"CNY": 6.711443, "KRW": 1338.187166, "EUR": 0.936496, "GBP": 0.784152, "CAD": 1.436984, "AUD": 1.538821, "JPY": 161.81486}
T0 = 1798082400.0  # fixed epoch for deterministic clock tests


def frankfurter_payload(rates=None, date="2026-12-24"):
    rates = FRANK_RATES if rates is None else rates
    return [{"date": date, "base": "USD", "quote": k, "rate": v} for k, v in rates.items()]


def erapi_payload(rates=None, ts=1798070551):
    rates = ER_RATES if rates is None else rates
    return {
        "result": "success",
        "provider": "https://www.exchangerate-api.com",
        "time_last_update_unix": ts,
        "time_last_update_utc": "Thu, 24 Dec 2026 00:02:31 +0000",
        "time_next_update_unix": ts + 86400,
        "base_code": "USD",
        "rates": rates,
    }


class FakeNet(object):
    """Injected get_json(url): routes by URL and records calls."""

    def __init__(self, frank=None, er=None):
        self.frank = frank
        self.er = er
        self.calls = []

    def __call__(self, url):
        self.calls.append(url)
        if url == FRANK:
            if isinstance(self.frank, Exception):
                raise self.frank
            return self.frank if self.frank is not None else frankfurter_payload()
        if url == ER:
            if isinstance(self.er, Exception):
                raise self.er
            return self.er if self.er is not None else erapi_payload()
        raise AssertionError("unexpected url: " + url)

    def count(self, url):
        return sum(1 for c in self.calls if c == url)


class QuietHandler(app.H):
    def log_message(self, *args):
        pass


class MarketLiveUnitTests(unittest.TestCase):
    def setUp(self):
        app.reset_market_state()
        self.tmp = tempfile.mkdtemp(prefix="aion-market-")
        self.cache_path = os.path.join(self.tmp, "market_cache.json")
        self.old_cache_env = os.environ.get("MARKET_CACHE_PATH")
        os.environ["MARKET_CACHE_PATH"] = self.cache_path

    def tearDown(self):
        app.reset_market_state()
        if self.old_cache_env is None:
            os.environ.pop("MARKET_CACHE_PATH", None)
        else:
            os.environ["MARKET_CACHE_PATH"] = self.old_cache_env
        shutil.rmtree(self.tmp, ignore_errors=True)

    # ① normal: Frankfurter v2 success
    def test_01_normal_live_from_frankfurter(self):
        net = FakeNet()
        code, p = app.get_market_live(now_ts=T0, get_json=net, cache_path=self.cache_path)
        self.assertEqual(code, 200)
        self.assertEqual(p["schema"], "live_market.v1")
        self.assertEqual(p["status"], "live")
        self.assertEqual(p["ttl_seconds"], 900)
        self.assertEqual(p["stale_after_seconds"], 86400)
        self.assertRegex(p["as_of"], ISO_RE)
        self.assertRegex(p["fetched_at"], ISO_RE)
        self.assertRegex(p["next_refresh_at"], ISO_RE)
        self.assertEqual(p["source_updated_at"], "2026-12-24T00:00:00+00:00")
        self.assertEqual(p["fx"]["base"], "USD")
        self.assertEqual(p["fx"]["rates"], FRANK_RATES)
        self.assertEqual(p["fx"]["source"]["name"], app.FX_SOURCE_FRANKFURTER["name"])
        self.assertTrue(p["fx"]["source"]["url"].startswith("https://"))
        self.assertEqual(p["fx"]["fallback_source"]["name"], "ExchangeRate-API Open Access")
        self.assertIn("exchangerate-api.com", p["fx"]["fallback_source"]["attribution_html"])
        self.assertEqual(p["fx"]["ttl_seconds"], 900)
        self.assertEqual(p["fx"]["fetched_at"], p["fetched_at"])
        # tariffs from market_static.json
        t = p["tariffs"]
        self.assertEqual(t["version"], "2026-12-24")
        self.assertEqual(t["checked_at"], "2026-12-24")
        self.assertTrue(len(t["refresh_policy"]) >= 10)
        self.assertTrue(t["sources"] and all(s["url"].startswith("https://") for s in t["sources"]))
        rows = {(r["dest"], r["hs"]): r for r in t["rows"]}
        self.assertEqual(len(rows), 4)
        self.assertEqual(rows[("US", "8512.20")]["duty_rate"], 0.4)
        self.assertEqual(rows[("US", "8531.80")]["duty_rate"], 0.2)
        self.assertEqual(rows[("KR", "8512.20")]["duty_rate"], 0.08)
        self.assertEqual(rows[("KR", "8531.80")]["duty_rate"], 0.08)
        self.assertIn("9903.88.03", rows[("US", "8512.20")]["duty_stack"])
        self.assertIn("9903.05.31", rows[("US", "8512.20")]["duty_stack"])
        self.assertIn("8531.80.90", rows[("US", "8531.80")]["schedule"])
        self.assertIn("9903.88.15", rows[("US", "8531.80")]["duty_stack"])
        self.assertIn("FCN1", rows[("KR", "8531.80")]["duty_stack"])
        self.assertIn("8531.80-9000", rows[("KR", "8531.80")]["schedule"])
        # schema strictness: no extra keys leak from market_static.json
        allowed_row = {"dest", "hs", "duty_rate", "duty_stack", "vat_rate", "vat_label", "mpf_rate", "clearance_usd", "schedule"}
        for r in t["rows"]:
            self.assertTrue(set(r.keys()) <= allowed_row, r.keys())
        self.assertTrue(set(t.keys()) <= {"version", "checked_at", "refresh_policy", "sources", "rows"})
        # only Frankfurter was called; disk cache written
        self.assertEqual(net.calls, [FRANK])
        self.assertTrue(os.path.exists(self.cache_path))
        with open(self.cache_path, encoding="utf-8") as f:
            saved = json.load(f)
        self.assertEqual(saved["rates"], FRANK_RATES)

    # ② Frankfurter fails -> er-api fallback
    def test_02_frankfurter_fail_falls_back_to_erapi(self):
        net = FakeNet(frank=IOError("simulated frankfurter timeout"), er=erapi_payload())
        code, p = app.get_market_live(now_ts=T0, get_json=net, cache_path=self.cache_path)
        self.assertEqual(code, 200)
        self.assertEqual(p["status"], "live")
        self.assertEqual(net.count(FRANK), 1)
        self.assertEqual(net.count(ER), 1)
        self.assertEqual(p["fx"]["rates"], ER_RATES)
        self.assertEqual(p["fx"]["source"]["name"], "ExchangeRate-API Open Access")
        self.assertTrue(p["fx"]["source"]["attribution_required"])
        self.assertEqual(p["fx"]["fallback_source"]["name"], app.FX_SOURCE_FRANKFURTER["name"])
        self.assertNotIn("attribution_html", p["fx"]["fallback_source"])
        self.assertEqual(p["source_updated_at"], app._iso_utc(1798070551))
        self.assertEqual(p["fx"]["source_updated_at"], p["source_updated_at"])
        self.assertEqual(p["tariffs"]["version"], "2026-12-24")

    # ②b Frankfurter returns bad shape (422 body) -> er-api fallback
    def test_02b_frankfurter_bad_shape_falls_back(self):
        net = FakeNet(frank={"status": 422, "message": "unknown parameter: symbols"}, er=erapi_payload())
        code, p = app.get_market_live(now_ts=T0, get_json=net, cache_path=self.cache_path)
        self.assertEqual(code, 200)
        self.assertEqual(p["status"], "live")
        self.assertEqual(p["fx"]["source"]["name"], "ExchangeRate-API Open Access")
        self.assertEqual(net.count(ER), 1)

    # ③ both fail + cache exists -> 200 status cached (within 24h) / stale (after 24h)
    def test_03_both_fail_with_cache_serves_cached_then_stale(self):
        net_ok = FakeNet()
        code, p0 = app.get_market_live(now_ts=T0, get_json=net_ok, cache_path=self.cache_path)
        self.assertEqual(code, 200)
        self.assertEqual(p0["status"], "live")
        fetched_at = p0["fetched_at"]

        # T0 + 1000s (> 900 TTL, < 86400 stale) — simulate a restart so the record comes from disk
        app.reset_market_state()
        net_fail = FakeNet(frank=IOError("down"), er=IOError("down"))
        code, p1 = app.get_market_live(now_ts=T0 + 1000, get_json=net_fail, cache_path=self.cache_path)
        self.assertEqual(code, 200)
        self.assertEqual(p1["status"], "cached")
        self.assertEqual(p1["fetched_at"], fetched_at)
        self.assertEqual(p1["fx"]["fetched_at"], fetched_at)
        self.assertEqual(p1["fx"]["rates"], FRANK_RATES)
        self.assertEqual(p1["next_refresh_at"], app._iso_local(T0 + 900))
        self.assertEqual(net_fail.count(FRANK), 1)
        self.assertEqual(net_fail.count(ER), 1)
        # failure must not overwrite the good cache
        with open(self.cache_path, encoding="utf-8") as f:
            self.assertEqual(json.load(f)["fetched_at"], fetched_at)

        # T0 + 90000s (> 86400 stale)
        code, p2 = app.get_market_live(now_ts=T0 + 90000, get_json=FakeNet(frank=IOError("down"), er=IOError("down")), cache_path=self.cache_path)
        self.assertEqual(code, 200)
        self.assertEqual(p2["status"], "stale")
        self.assertEqual(p2["fetched_at"], fetched_at)
        self.assertEqual(p2["fx"]["rates"], FRANK_RATES)

    # ④ both fail + no cache -> 503 {ok:false, error}
    def test_04_both_fail_without_cache_returns_503(self):
        net = FakeNet(frank=IOError("dns fail"), er=IOError("timeout"))
        code, p = app.get_market_live(now_ts=T0, get_json=net, cache_path=self.cache_path)
        self.assertEqual(code, 503)
        self.assertIs(p["ok"], False)
        self.assertIn("error", p)
        self.assertIn("frankfurter", p["error"])
        self.assertIn("er-api", p["error"])
        self.assertEqual(net.count(FRANK), 1)
        self.assertEqual(net.count(ER), 1)
        self.assertFalse(os.path.exists(self.cache_path))

    # ⑤ within TTL no external call
    def test_05_no_refetch_within_ttl(self):
        net = FakeNet()
        code1, p1 = app.get_market_live(now_ts=T0, get_json=net, cache_path=self.cache_path)
        self.assertEqual(code1, 200)
        self.assertEqual(len(net.calls), 1)
        # 899s later: still fresh → same call count, no network
        code2, p2 = app.get_market_live(now_ts=T0 + 899, get_json=net, cache_path=self.cache_path)
        self.assertEqual(code2, 200)
        self.assertEqual(p2["status"], "live")
        self.assertEqual(len(net.calls), 1)
        self.assertEqual(p2["fetched_at"], p1["fetched_at"])
        # 901s after the fetch: TTL expired → refetch (second call at T0+899 made no request)
        code3, p3 = app.get_market_live(now_ts=T0 + 901, get_json=net, cache_path=self.cache_path)
        self.assertEqual(code3, 200)
        self.assertEqual(p3["status"], "live")
        self.assertEqual(len(net.calls), 2)
        self.assertEqual(p3["fetched_at"], app._iso_local(T0 + 901))
        self.assertEqual(p3["next_refresh_at"], app._iso_local(T0 + 901 + 900))

    def test_05b_disk_cache_within_ttl_skips_network(self):
        net = FakeNet()
        app.get_market_live(now_ts=T0, get_json=net, cache_path=self.cache_path)
        app.reset_market_state()  # simulate process restart: memory empty, disk cache remains
        net_fail = FakeNet(frank=IOError("down"), er=IOError("down"))
        code, p = app.get_market_live(now_ts=T0 + 100, get_json=net_fail, cache_path=self.cache_path)
        self.assertEqual(code, 200)
        self.assertEqual(p["status"], "live")
        self.assertEqual(net_fail.calls, [])
        self.assertEqual(p["fx"]["rates"], FRANK_RATES)

    def test_06_cache_write_failure_is_ignored(self):
        bad_path = "/proc/definitely-not-writable/market_cache.json"
        net = FakeNet()
        code, p = app.get_market_live(now_ts=T0, get_json=net, cache_path=bad_path)
        self.assertEqual(code, 200)
        self.assertEqual(p["status"], "live")

    def test_07_schema_contract_top_level_keys(self):
        net = FakeNet()
        code, p = app.get_market_live(now_ts=T0, get_json=net, cache_path=self.cache_path)
        self.assertEqual(code, 200)
        required = {"schema", "status", "as_of", "fetched_at", "next_refresh_at", "ttl_seconds", "stale_after_seconds", "fx", "tariffs"}
        optional = {"source_updated_at"}
        self.assertTrue(required <= set(p.keys()))
        self.assertTrue(set(p.keys()) <= required | optional, set(p.keys()) - required)
        self.assertIn(p["status"], ("live", "cached", "stale"))
        self.assertEqual(set(p["fx"].keys()) - {"fallback_source"}, {"base", "rates", "source", "fetched_at", "source_updated_at", "ttl_seconds"})
        self.assertTrue({"CNY", "KRW", "EUR", "GBP", "CAD", "AUD", "JPY"} <= set(p["fx"]["rates"].keys()))

    def test_08_static_file_has_no_checking_rows_in_api(self):
        static = app.load_market_static()
        self.assertEqual(len(static["rows"]), 4)
        code, p = app.get_market_live(now_ts=T0, get_json=FakeNet(), cache_path=self.cache_path)
        self.assertEqual(code, 200)
        for r in p["tariffs"]["rows"]:
            self.assertIsInstance(r["duty_rate"], float)
            self.assertNotIn("status", r)
            self.assertNotIn("as_of", r)
        with open(os.path.join(HERE, "market_static.json"), encoding="utf-8") as f:
            raw = json.load(f)
        unconf = raw["tariffs"]["unconfirmed"]
        self.assertTrue(unconf)
        for u in unconf:
            self.assertEqual(u["status"], "checking")
            self.assertEqual(u["value"], "—")

    def test_09_erapi_bad_result_rejected(self):
        net = FakeNet(frank=IOError("down"), er={"result": "error", "error-type": "quota"})
        code, p = app.get_market_live(now_ts=T0, get_json=net, cache_path=self.cache_path)
        self.assertEqual(code, 503)

    def test_10_frankfurter_missing_currency_rejected_then_fallback(self):
        partial = [row for row in frankfurter_payload() if row["quote"] != "KRW"]
        net = FakeNet(frank=partial, er=erapi_payload())
        code, p = app.get_market_live(now_ts=T0, get_json=net, cache_path=self.cache_path)
        self.assertEqual(code, 200)
        self.assertEqual(p["fx"]["source"]["name"], "ExchangeRate-API Open Access")
        self.assertEqual(net.count(ER), 1)


class MarketLiveHttpTests(unittest.TestCase):
    def setUp(self):
        app.reset_market_state()
        self.tmp = tempfile.mkdtemp(prefix="aion-market-http-")
        self.cache_path = os.path.join(self.tmp, "market_cache.json")
        self.old_cache_env = os.environ.get("MARKET_CACHE_PATH")
        os.environ["MARKET_CACHE_PATH"] = self.cache_path
        self.srv = HTTPServer(("127.0.0.1", 0), QuietHandler)
        self.port = self.srv.server_address[1]
        self.thread = threading.Thread(target=self.srv.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.srv.shutdown()
        self.srv.server_close()
        app.reset_market_state()
        if self.old_cache_env is None:
            os.environ.pop("MARKET_CACHE_PATH", None)
        else:
            os.environ["MARKET_CACHE_PATH"] = self.old_cache_env
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _get(self, path, method="GET", data=None, headers=None):
        url = "http://127.0.0.1:%d%s" % (self.port, path)
        req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
        try:
            with urllib.request.urlopen(req, timeout=15) as r:
                return r.status, dict(r.headers), r.read().decode("utf-8")
        except urllib.error.HTTPError as e:
            return e.code, dict(e.headers), e.read().decode("utf-8")

    def test_01_health_and_market_live_200_with_seeded_cache(self):
        # seed a fresh cache through the real code path with an injected fake network
        code, seeded = app.get_market_live(now_ts=time.time(), get_json=FakeNet(), cache_path=self.cache_path)
        self.assertEqual(code, 200)

        st, hd, body = self._get("/health")
        self.assertEqual(st, 200)
        self.assertEqual(json.loads(body)["ok"], True)

        st, hd, body = self._get("/market/live")
        self.assertEqual(st, 200)
        self.assertEqual(hd.get("Access-Control-Allow-Origin"), "*")
        self.assertIn("application/json", hd.get("Content-Type", ""))
        p = json.loads(body)
        self.assertEqual(p["schema"], "live_market.v1")
        self.assertIn(p["status"], ("live", "cached", "stale"))
        self.assertEqual(p["fx"]["rates"], FRANK_RATES)
        self.assertEqual(p["tariffs"]["version"], "2026-12-24")
        self.assertEqual(len(p["tariffs"]["rows"]), 4)

        # query string on the path still routes (self.path.split('?')[0])
        st, hd, body = self._get("/market/live?ts=1")
        self.assertEqual(st, 200)
        self.assertEqual(json.loads(body)["schema"], "live_market.v1")
        st, hd, body = self._get("/health?x=1")
        self.assertEqual(st, 200)
        self.assertEqual(json.loads(body)["service"], "aion")

        # OPTIONS preflight still answers with CORS
        st, hd, body = self._get("/market/live", method="OPTIONS")
        self.assertEqual(st, 200)
        self.assertEqual(hd.get("Access-Control-Allow-Origin"), "*")

    def test_02_existing_routes_kept(self):
        st, hd, body = self._get("/summary")
        self.assertEqual(st, 200)
        self.assertEqual(json.loads(body)["ok"], True)
        raw = json.dumps({"question": "hi"}).encode()
        st, hd, body = self._get("/inquiry", method="POST", data=raw, headers={"Content-Type": "application/json"})
        self.assertEqual(st, 200)
        self.assertEqual(json.loads(body), {"ok": True})
        st, hd, body = self._get("/summary")
        self.assertEqual(st, 200)
        kinds = [r[0] for r in json.loads(body)["rows"]]
        self.assertIn("inquiry", kinds)
        st, hd, body = self._get("/nope")
        self.assertEqual(st, 404)

    def test_03_market_live_real_network(self):
        # fresh state, no cache: the real handler fetches Frankfurter (or falls back to er-api)
        app.reset_market_state()
        try:
            os.remove(self.cache_path)
        except OSError:
            pass
        st, hd, body = self._get("/market/live")
        p = json.loads(body)
        if st == 503:
            self.skipTest("no outbound network in this environment: " + p.get("error", ""))
        self.assertEqual(st, 200)
        self.assertEqual(p["schema"], "live_market.v1")
        self.assertEqual(p["status"], "live")
        self.assertTrue(all(isinstance(p["fx"]["rates"][c], float) and p["fx"]["rates"][c] > 0 for c in app.FX_CURRENCIES))
        self.assertTrue(os.path.exists(self.cache_path))


if __name__ == "__main__":
    unittest.main(verbosity=2)
