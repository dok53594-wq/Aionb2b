# AION TRADE INTELLIGENCE 001 — 세 엔진 통합

공장 계약 전 독립 산업 무역 조사용 Python 3.9+ 엔진. 기존 AION 웹사이트·기능·계약·결제·메일·주문·배포에 영향을 주지 않는다. 표준 라이브러리만 사용하고 별도 유료 AI/API를 호출하지 않는다.

## 1. 스마트폰 Google Colab 시작

새 노트북에서 아래 두 셀을 실행한다.

```python
from google.colab import files
files.upload()  # AION_TRADE_INTELLIGENCE001.zip 선택
```

```python
!unzip -q AION_TRADE_INTELLIGENCE001.zip
!python AION_TRADE_INTELLIGENCE001/aion_trade.py --demo --out demo_result
```

가상 검증 출력: 발견 기업 4, EOG 사건 기반 후보 1, 공개 문의 링크 4, 발송 0. 실제 기업, 구매 수요, 문의 결과 또는 매출을 뜻하지 않는다. 동일 ZIP에 COLAB_RUN.ipynb도 포함된다.

## 2. 실제 제품 입력 후 해외 기업 발굴

research_input_template.json의 내용은 입력 구조만 보여주는 양식이다. .invalid 주소와 REPLACE 문자열은 실제 값으로 교체해야 한다. product에는 공장에서 생산하는 제품명·설명·실제 공개 자료 URL·확인 시각·용도 tags·기술 사양 specifications를 입력한다. is_demo=false. factory_country=CN, factory_country_qid=Q148(중국) 기본값. 다른 국가에는 정확한 Wikidata QID 및 국가코드를 지정한다.

buyer_use_cases: 제품을 사용할 가능성이 있는 산업 영문 명칭(예: logistics). 명시하지 않으면 제한적 초기 규칙에서 산업 후보를 제안한다. 지게차·물류·크레인·레이저/CNC·조명·펌프/밸브·태양광·베어링/모터 등. 모르는 제품은 자동으로 고객을 꾸며내지 않고 산업 정보를 추가하도록 표시한다.

buyer_sectors(선택): [{"term":"산업 영문 명칭","language":"en","tags":["제품 용도 태그"],"qid":"확인한 실제 QID"}]. qid는 없으면 생략한다. 자동 검색은 유일한 철자 일치 결과를 이용하고 의미가 모호하거나 결과가 없으면 후보 QID를 출력하여 사람의 선택을 받는다. 유일 철자 일치는 개념의 독립 인증이 아니다. 실제 조사 대상 업종을 지정하면 제품 생산업체만 찾는 실수를 줄일 수 있다.

specifications: 기술 사양 키/값. technical_requirements: [{"name":"전압","phrases":["24 V","24V"]}] 등. 이 문자열이 기업 웹사이트 초기 HTML에 등장하더라도 실제 호환·구매 요건으로 검증된 것은 아니다.

실제 입력 파일 research_input.json을 작성하고 아래를 실행한다. operator-contact는 응답 가능한 운영자 본인의 사업 연락 URL 또는 이메일로 변경한다. 이는 공개 API 및 사이트의 식별용 User-Agent에 포함된다. 공장 자료나 인증 정보가 아니라 공개 사업 연락 정보를 사용한다. 명령은 수동으로 시작할 때만 네트워크 접속하며, 같은 사이트에 대한 초당 요청 수와 총 요청 수를 제한한다.

```bash
python AION_TRADE_INTELLIGENCE001/aion_trade.py --input research_input.json --live-discovery --operator-contact "YOUR_PUBLIC_BUSINESS_CONTACT" --limit 50 --out research_result
```

공개 문의 링크도 확인하려면 --contact-web을 함께 지정한다. 이 플래그는 공식 사이트로 주장된 공개 HTTPS 페이지를 읽고 robots.txt를 존중한다. 최대 10개 회사 홈페이지 및 우선순위 상위 3개 회사의 공개 링크를 제한적으로 읽는다. 상대 사이트 접근 및 이용 조건이 허용되는 경우에만 실행한다. 로그인·유료벽·CAPTCHA·차단 우회·제3자 연락·메일 송신·양식 제출은 하지 않는다. 크롤링은 최초 보이는 HTML만 분석하며 JS 기반 사이트, 3xx 페이지, 다른 호스트·포트, 불명확한 robots.txt 등은 사람의 확인 대상으로 남긴다. 이메일·직원 이름·개인 연락처 추출은 하지 않는다.

```bash
python AION_TRADE_INTELLIGENCE001/aion_trade.py --input research_input.json --live-discovery --contact-web --operator-contact "YOUR_PUBLIC_BUSINESS_CONTACT" --limit 50 --out research_result
```

네트워크 없이 실제 보유한 자료를 분석할 때는 --live-discovery 및 --contact-web 없이 실행한다.

## 3. 세 엔진 작동 범위

1. BUYER DISCOVERY: Wikidata 공개 엔터티 검색 및 SPARQL(P452 산업, P1056 생산품; P31/P279 사업체 분류, P17 국가, P856 홈페이지). 제조국 기업 제외; 관계와 출처 URL 저장; 동일 QID 중복 제거. 공식 사업체 명단을 사람이 검토하여 reviewed_companies에 입력할 수도 있다. 인정된 산업 관계는 구매 의사가 아니며 생산품 관계는 공급사/경쟁사일 수 있어 별도 분류. Wikidata는 전 세계 기업의 전수 목록이 아니고 커뮤니티 자료로 누락, 오래된 내용, 잘못된 관계가 있을 수 있다. 라이브 네트워크 동작은 이번 개발 환경에서 실측하지 않았으며 공개 API 응답을 모의한 자동 테스트만 수행했다.
2. GLOBAL OPPORTUNITY: 기업-제품 연구 우선순위(최대 80점: 산업 태그 적합 40, 기술 문구 관찰 20, 사용자가 선언한 신원 검토 20)와 EOG 사건 기반 적합도(최대 100점)는 별도 지표. 구매 확률이 아니다. 실제 회사 사건(시설 확장/조달 공고 등)은 직접 자료 및 관측시각과 함께 입력해야 한다. 기존 EOG의 검증된 원본 파일을 그대로 호출하고, Wikidata 산업 관계만으로 신규 시설 투자 등의 사건을 만들어내지 않는다. 실제 사건이 없는 기업은 EOG 점수 없음.
3. CONTACT INTELLIGENCE: 공개 홈페이지 HTML에 실제 게시된 동일 호스트 연락/구매/공급업체/견적 페이지 링크 추출. 링크가 있다는 사실과 페이지 접속 성공 여부를 분리하여 표시. 데이터베이스에서 주장된 공식 사이트의 신원을 독립 검증한 것도, 구매 담당자의 직접 연락처를 알아낸 것도 아니다. 모든 외부 발송은 금지.

## 4. 실제 사건과 회사 자료 추가

reviewed_companies에 회사 ID(가능하면 확인한 Wikidata QID와 동일), 회사 name, country(ISO alpha-2), source_url, as_of, tags, review_state=REVIEWED/UNREVIEWED, is_demo=false, official_sites(확인한 홈페이지 배열)를 입력한다. 회사 중복/국가 불일치/복수 공식사이트는 검토한다. 연구 자료를 사람이 확인했다는 상태는 독립 인증이 아니다.

events 및 quote_options는 opportunity/README_KO.md와 demo_input.json 입력 형식을 참고하여 실제 자료로 작성한다. 실시간 발견 회사는 자동으로 REVIEWED로 승격하지 않는다. 직접 확인한 사건과 적합한 회사가 있을 때만 네이티브 EOG 호출에서 사건 후보를 생성한다. 시간이 지나거나 충돌하는 사건은 배제한다. 견적 시나리오는 조건부 비용/이익 산술일 뿐 실제 수익 예측이 아니다.

## 5. 결과

research_result/trade_intelligence.json: 원천 정보, 표준화된 회사 데이터, 제품 적합도, EOG 결과, 공식 문의 채널 검토 결과.
research_result/buyer_radar.csv: Excel에서 열 수 있는 영업 조사 우선순위 목록.

별도 데이터베이스 또는 계정 없이 로컬 파일을 생성한다. CSV에는 구매확률을 표시하지 않는다. 사이트를 조회할 때 외부 사이트에 운영자 User-Agent가 노출된다.

## 6. 검증 및 원본 유지

```bash
cd AION_TRADE_INTELLIGENCE001
python -m unittest -v test_trade_intelligence.py
cd opportunity
python -m unittest -v test_aion_global_opportunity.py
```

신규 통합 테스트 19개, 기존 EOG 검증 15개 모두 통과. 공개 API 성공/오류 응답은 모의 데이터로 테스트했으며 실제 Wikidata 서비스나 실존 기업 홈페이지의 실측 성공을 주장하지 않는다. 라이브 연결에는 운영자 연락 정보와 인터넷 접근 환경이 필요하다. 공개 서비스의 제한 및 변경에 따라 요청이 실패할 수 있다. 사이트 정책을 존중하여 실패를 반환하고 우회하지 않는다.

EOG OPPORTUNITY010 원본 SHA256 276058043b3ba532fca5321d0b2e49394a35d92f4a803b8c587d4bb6dc029ea3. 기존 AION GLOBAL OPPORTUNITY001 스크립트 및 native/ 11개 원본 소스 그대로 복사하고 원본 파일별 해시를 실행 시 검증한다. 기존 프로젝트를 수정하지 않았다. CORE/SEOLYUN 실제 학습 예측 엔진은 산업 무역 영역에서 독립 검증 후 추가하는 후속 범위.

공개 API 참고: https://www.wikidata.org/wiki/Help:Data_access ; https://www.wikidata.org/wiki/Wikidata:SPARQL_query_service ; https://www.wikidata.org/wiki/Wikidata:SPARQL_query_service/API

후속: 공식 산업 협회/공공조달/적격 무역 데이터 추가, 사건 자동 분류 및 증거 확인, 실제 영업 결과에 따른 독립 검증. 공장 계약 전 실거래·시스템 연동 제외.
