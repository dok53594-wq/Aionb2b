# AION 무료 서버 (중국에서 VPN 없이 열림)
1순위: 알리바바 클라우드 홍콩 지역 무료 체험. 홍콩은 중국 본토에서 VPN 없이 열리고 ICP备案이 필요 없다.
- 개인 실명 300위안, 기업 660위안 무료额度, 유효기간 3개월 (2026-12 확인, 공식 페이지 기준 재확인 필요)
- 작은 사양(2코어 2~4G)으로 오래 쓴다.额度 끝나면 자동 과금되니 만료 전 삭제/전환 결정.
- 서버 코드는 worker.js와 같은 기능(문의·인사이트·셀러 입력 수집)을 홍콩 서버에서 실행한다.
공장이 늘면 같은 홍콩/중국 서버 유료로 옮긴다.

## AI 상담
POST /chat {side, question, context} -> DeepSeek/Qwen API 호출. 키는 서버 환경변수 AI_API_KEY에만 둔다.

## GET /market/live — 실시간 환율·관세 (live_market.v1)

- **계약**: `aion-hq/briefings/schema/live_market.v1.schema.json` (필수 계약) · 샘플 `aion-hq/briefings/mockups/live_market.sample.json` · 소비 규약 `aion-hq/briefings/seller-navigation-engine/ENGINE-V0.md` §2.3.
- 스키마가 최상위·`fx`·`tariffs` 모두 `additionalProperties:false` 라서 응답 키는 스키마와 1:1로 맞춘다. 별도 `ok`/`stale` 불리언 대신 스키마의 `status`(`live` | `cached` | `stale`)와 `next_refresh_at`·`fetched_at`·`tariffs.sources` 를 쓴다. 503 오류일 때만 `{"ok":false,"error":"..."}`.
- 구현: `server/app.py` (파이썬 표준 라이브러리만, 외부 패키지 없음, 포트 8080). 경로는 `self.path.split('?')[0]` 로 매칭하므로 쿼리스트링이 붙어도 동작. 응답 헤더는 기존 `_j` 그대로 `Access-Control-Allow-Origin: *`, `Content-Type: application/json` + `Cache-Control: no-store`.

### 응답 필드
| 필드 | 내용 |
|---|---|
| `schema` | `"live_market.v1"` |
| `status` | `live` 방금 받은(또는 TTL 900초 안의) 값 · `cached` 외부 호출 실패 → 마지막 성공 캐시 · `stale` 그 캐시가 `stale_after_seconds`(86400초 = 24시간) 초과 |
| `as_of` | 응답을 조립한 서버 시각(오프셋 포함 ISO, 예 `2026-12-24T12:16:19+08:00`) |
| `fetched_at` | 원 소스에서 환율을 마지막으로 받은 시각 = 마지막 성공 시각 |
| `source_updated_at` | 원 소스가 밝힌 기준 시각. Frankfurter는 날짜만 → `{date}T00:00:00+00:00`; er-api는 `time_last_update_unix` |
| `next_refresh_at` | `fetched_at + ttl_seconds` |
| `ttl_seconds` | 900 (15분) |
| `stale_after_seconds` | 86400 (24시간) |
| `fx` | `base:"USD"`, `rates:{CNY,KRW,EUR,GBP,CAD,AUD,JPY}` (1 USD = rates[cur]), `source{name,url,license,attribution_required}`, `fallback_source{name,url,attribution_required,attribution_html}`, `fetched_at`, `source_updated_at`, `ttl_seconds` |
| `tariffs` | `version`, `checked_at`, `refresh_policy`, `sources[{name,url,checked_at}]`, `rows[{dest,hs,duty_rate,duty_stack,vat_rate,vat_label,mpf_rate,clearance_usd,schedule}]` |

### 환율 소스 (하드코딩 값 없음)
1. **Frankfurter v2** `https://api.frankfurter.dev/v2/rates?base=USD&quotes=CNY,KRW,EUR,GBP,CAD,AUD,JPY` — 응답은 `[{"date","base","quote","rate"}, ...]` 배열(7종), 날짜만 제공. **v2 파라미터는 `quotes`다** — `symbols` 를 보내면 `422 {"status":422,"message":"unknown parameter: symbols"}` (2026-12-24 실측). 7종 중 누락·형식 불일치도 실패로 본다.
2. **ExchangeRate-API Open Access** `https://open.er-api.com/v6/latest/USD` — Frankfurter 실패/형식 불일치 시 폴백. 응답 `{result, base_code, time_last_update_unix, rates{...}}`. 출처 표기 의무 → `fx.source.attribution_required: true`, `fallback_source.attribution_html` 에 `<a href="https://www.exchangerate-api.com">Rates By Exchange Rate API</a>` 를 함께 내려준다.
- 외부 호출 타임아웃 5초(1순위+폴백 각각 → 최악 약 10초). `urllib.request` 만 사용.

### 관세 (`server/market_static.json`)
- 공식 고시는 FX처럼 매일 바뀌지 않으므로 근거 있는 값만 `server/market_static.json` 에 적는다(앱 옆 파일: `/opt/aion/market_static.json`).
- 확인된 행(`status:"ok"`): US 8512.20 = 40.0% (2.5% MFN + 25% Section 301 List 3 9903.88.03 + 12.5% Section 301 Forced Labor 9903.05.31), US 8531.80 = 20.0%, KR 8512.20·8531.80 = 8.0% (MFN, CIF). `version`/`checked_at` = `2026-12-21`, `mpf_rate` 0.003464 · 통관 $25(US) / VAT 10% · 통관 $15(KR) 는 buyer.html DUTY_MATRIX 와 동일.
- 확인 안 된 항목은 `tariffs.unconfirmed` 에 `value:"—"`·`status:"checking"` 으로만 둔다(한중 FTA 협정세율 0% 라인별, US 8531.80 8자리 HTS). 숫자를 지어내지 않으며, 응답 `tariffs.rows` 에는 `status:"ok"` 이고 `duty_rate` 가 숫자인 행만 스키마 필드로 투영해 내려준다(`as_of`·`source`·`status` 는 static 파일 감사용, 응답에는 안 나감).
- 값을 새로 확인하면 `market_static.json` 의 해당 행/`unconfirmed` 를 고치고 `checked_at`·`version` 을 갱신한다.

### 캐시·실패 동작
- **메모리 캐시**: TTL 900초. TTL 안에는 외부 호출 없이 같은 값을 내려준다.
- **디스크 캐시**: 기본 `/opt/aion/market_cache.json`, 환경변수 `MARKET_CACHE_PATH` 로 변경. 프로세스가 재시작돼도 마지막 성공 값을 읽는다. 쓰기 실패(권한 등)는 무시하고 200 을 계속 응답한다.
- **웜 스레드**: 앱 시작(`__main__`) 시 `aion-market-warmer` 데몬 스레드가 즉시 1회 호출 후 900초마다 캐시를 채운다(표준 라이브러리 `threading`). 실패해도 예외를 삼키고 앱은 죽지 않는다. 요청 시에도 TTL 이 지났으면 그 자리에서 갱신하므로 cron 없이도 동작. 밖에서 데우고 싶을 때만 crontab 예시:
  ```
  */15 * * * * curl -fsS -m 15 https://api.aionindustry.com/market/live >/dev/null 2>&1
  ```

| 상황 | HTTP | 응답 |
|---|---|---|
| Frankfurter 성공 (또는 TTL 안 캐시) | 200 | `status:"live"` |
| Frankfurter 실패 → er-api 성공 | 200 | `status:"live"`, `fx.source` = ExchangeRate-API Open Access |
| 둘 다 실패 + 캐시 나이 ≤ 24시간 | 200 | `status:"cached"`, `fetched_at` = 마지막 성공 시각 |
| 둘 다 실패 + 캐시 나이 > 24시간 | 200 | `status:"stale"`, `fetched_at` = 마지막 성공 시각 |
| 둘 다 실패 + 캐시 없음 | 503 | `{"ok":false,"error":"fx unavailable: frankfurter: ...; er-api: ..."}` |
| `market_static.json` 없음/깨짐 | 503 | `{"ok":false,"error":"..."}` |

### 환경변수
| 이름 | 기본값 | 용도 |
|---|---|---|
| `AI_API_KEY` | (없음) | 기존 POST /chat |
| `AION_DB_PATH` | `/opt/aion/events.db` | sqlite 이벤트 DB |
| `MARKET_CACHE_PATH` | `/opt/aion/market_cache.json` | `/market/live` 디스크 캐시 |
| `MARKET_STATIC_PATH` | 앱 옆 `market_static.json` | 관세 정적 파일 |

### 테스트
```
python3 server/test_market_live.py -v     # 15건, 표준 라이브러리 unittest만
```
- 외부 호출(`get_json`)을 주입 가능하게 만들어 ① 정상 ② Frankfurter 실패/형식 불일치→er-api 폴백 ③ 둘 다 실패+캐시→200 cached→stale ④ 캐시 없음→503 ⑤ TTL 안 재호출 없음·디스크 캐시 ⑥ 캐시 쓰기 실패 무시 ⑦ 스키마 최상위 키 ⑧ checking 행 비노출 ⑨ er-api 오류 응답 거절 ⑩ 7종 누락 거절 + 실제 코드를 `127.0.0.1` 임의 포트로 띄워 `/health`·`/market/live`(쿼리스트링·OPTIONS 포함) 200·CORS·기존 `/summary`·POST `/inquiry` 회귀를 확인한다. 마지막 테스트는 실제 네트워크로 Frankfurter 를 호출한다(네트워크 없으면 skip).

## 홍콩 서버 배포 (api.aionindustry.com)

실제 파일 기준 구성:
- `install.sh` — `app.py` 와 `market_static.json` 을 `https://raw.githubusercontent.com/dok53594-wq/Aionb2b/main/server/` 에서 `/opt/aion/` 으로 내려받고, systemd 유닛 `/etc/systemd/system/aion.service`(`ExecStart=/usr/bin/python3 /opt/aion/app.py`, `Restart=always`)를 만들고 `systemctl restart aion` 후 `http://127.0.0.1:8080/health` 를 확인한다. 멱등(재실행 가능).
- `https.sh` — nginx `/etc/nginx/conf.d/aion.conf`: `api.aionindustry.com` → `127.0.0.1:8080` 프록시 + certbot HTTPS.
- `sites.sh` — seller./buyer.aionindustry.com 정적 사이트(`/var/www/aion`, 10분마다 `git reset --hard origin/main`). `api.aionindustry.com`(aion.conf)은 건드리지 않음.
- 서비스 이름: **`aion.service`**, 프로세스: `/usr/bin/python3 /opt/aion/app.py`, 포트 8080.
- 서버 배포·재기동은 이 저장소 작업자의 몫이 아니다(홍콩 서버 접근은 상대 쪽). 아래 절차는 서버에서 실행하는 명령이다.

배포 절차 (서버에서 root):
1. 코드 반영 — 둘 중 하나.
   - 재설치 스크립트(권장, 저장소 클론이 없어도 됨):
     ```
     curl -fsSL https://raw.githubusercontent.com/dok53594-wq/Aionb2b/main/server/install.sh | bash
     ```
     (`/opt/aion/app.py`·`/opt/aion/market_static.json` 갱신 + systemd `restart aion`.)
   - 서버에 저장소가 `/opt/aion` 에 있다면: `cd /opt/aion && git pull --ff-only origin main` 후 `systemctl restart aion`. **`app.py` 와 `market_static.json` 두 파일이 같은 폴더(`/opt/aion/`)에 있어야 한다** — `market_static.json` 이 없으면 `/market/live` 는 503.
2. 확인:
   ```
   systemctl status aion --no-pager | head -5
   curl -s http://127.0.0.1:8080/health
   curl -si https://api.aionindustry.com/market/live | head -20
   # 기대: HTTP/2 200 · access-control-allow-origin: * · content-type: application/json · "schema":"live_market.v1"
   curl -s https://api.aionindustry.com/market/live | head -c 500
   ls -l /opt/aion/market_cache.json    # 첫 요청/웜 스레드가 만든 캐시
   ```
3. 장애 확인: 503 이면 `journalctl -u aion -n 50 --no-pager` 로 `fx unavailable`/static 오류 확인. 캐시만 지우려면 `/opt/aion/market_cache.json` 삭제(다음 요청이 재수집).
4. **buyer 실연동 (소유: 피클 1 — 이 서버 작업에서는 buyer/seller HTML을 수정하지 않았다)**: 상대 QA 확인에 따르면 `buyer-nav.html` 의 `var AION_LIVE_URL = null;` 한 줄을 배포 후 `"https://api.aionindustry.com/market/live"` 로 복원하면 `#buyer-nav` iframe 이 서버 응답을 실연동한다(그 전에는 Frankfurter 직접 fetch + 저장값 폴백). 셀러 `xinruilai-nav.html` 의 `/market/live` 소비 연결도 피클 1 몫.

### 롤백
- 이전 `app.py`(이전 커밋)로 되돌리고 `systemctl restart aion`. `/market/live` 가 사라져 404 가 되면 클라이언트는 기존처럼 Frankfurter 직접 fetch/저장값으로 폴백한다. `market_cache.json` 은 남아도 무해하다.
