# AION GLOBAL OPPORTUNITY 001

중국 산업 제조사의 해외 신규 고객 탐색을 위한 근거 기반 오프라인 기회 탐색 엔진. 기존 AION 셀러·바이어 페이지는 수정하지 않는다. 공장 계약 전이므로 네트워크 요청, 고객 연락, 주문, 결제, 연동, 배포는 전부 제외했다. Python 3.9 이상, 표준 라이브러리만 사용한다.

## 1. 스마트폰 Google Colab 실행

새 노트북에 아래 셀을 실행하고 AION_GLOBAL_OPPORTUNITY001.zip을 업로드한다.

```python
from google.colab import files
files.upload()
```

다음 셀:

```python
!unzip -q AION_GLOBAL_OPPORTUNITY001.zip
!python AION_GLOBAL_OPPORTUNITY001/aion_global_opportunity.py --demo --out AION_GLOBAL_OPPORTUNITY001/output_demo
```

정상 출력: DEMO, 입력 기록 5, 영업 후보 5, 모니터링 1, 제외 1, 외부 행동 0.
데모 데이터는 모두 허구이며 실제 회사·거래·시장 실적이 아니다.

```python
files.download("AION_GLOBAL_OPPORTUNITY001/output_demo/opportunity_radar.csv")
files.download("AION_GLOBAL_OPPORTUNITY001/output_demo/opportunity_report.json")
```

## 2. 실제 업무 적용

research_input_template.json을 복사해 실제 입력 파일을 만든다. demo_input.json은 데이터 형식 예제일 뿐이다. 실제 확인한 자료로 새로 작성하고 가상 회사, 가상 URL, 예시 값을 그대로 가져오지 않는다. cutoff는 실제 분석 기준 시각으로 지정한다.

```bash
python AION_GLOBAL_OPPORTUNITY001/aion_global_opportunity.py --input research_input.json --out output_research
```

- 제품: factory product ID, 실제 제품명, 실제 자료 URL, 확인 시각 as_of, 표준 산업 용도 tags, is_demo=false.
- 회사: company_id, 실제 name, ISO alpha-2 country, source_url, as_of, 산업/사용 용도 tags, review_state=REVIEWED 또는 UNREVIEWED, is_demo=false.
- 이벤트: 고유 record_id와 동일 사건의 공통 event_id, kind, country, 회사 ID(company_id, 정책 모니터링에서는 null 가능), need_tags, 원문 인용 excerpt(10~4000자), publisher, issuer, document_id, version, source_url, source_type, published_at, observed_earliest, observed_at, observed_latest, review_state, is_demo=false.
- source_type: official / company / industry / news / other. 엔진은 URL을 접속하거나 진위를 독립적으로 확인하지 않는다. 사람이 자료 확인하고 분류해야 하며, REVIEWED는 사용자 선언이지 공식 인증이 아니다.
- 시각: 시간대가 포함된 ISO 8601 형식(예: 2026-12-25T00:00:00Z). published_at <= observed_earliest <= observed_at <= observed_latest <= as_of(분석 기준).
- expires_at: 명시적으로 확인한 기한 또는 null. 기한이 있는 경우 analysis_seconds 및 execution_seconds는 각각 [최소, 최대] 정수 초.
- 이벤트 종류: FACILITY_EXPANSION(시설 확장), PROCUREMENT_NOTICE(조달 공고), DISTRIBUTOR_EXPANSION(유통 확장), EQUIPMENT_UPGRADE(설비 개선), COMPETITOR_CHANGE(경쟁 변화), TRADE_POLICY_CHANGE(무역 정책 변화). 마지막 두 종류는 영업 후보가 아니라 검토용 시장 변화로 분리된다.
- 제품·회사·이벤트 간 tags를 공통 분류 체계로 입력한다. 산업용 무역 관점의 동일한 용어가 정확히 겹쳐야 매칭된다. 자동 번역·의미 유사도·웹 수집은 미구현.
- quote_options(선택): 이벤트 ID와 제품 ID, as_of, basis=ASSUMPTION, currency=USD, scenarios. 각 비용 필드를 실제 견적 근거 또는 명시적 가정으로 입력한다. 수량 외 소수 값은 JSON 문자열로 작성한다.
- quote scenario: scenario, quantity, unit_invoice_price, unit_fob_value, manufacturing_per_unit, packaging_per_unit, seller_logistics_total, seller_duty_tax_total, other_seller_cost_total, risk_reserve_total, commission_rate. 커미션은 FOB 기준이며 계약 전 가정이다. EXW/FOB/DDP 정산 실제 조건은 별도 확인해야 한다. USD 이외 통화는 적격 환율 근거로 외부에서 환산해 입력한다.
- 조건부 가중 시나리오: 선택적 weight를 모두 동일 시나리오 그룹에 입력한다. 합계는 정확히 1이어야 하며, tv_radius(0~1)도 입력한다. EOG의 분포 민감도 계산 결과는 사용자가 가정한 조건에서만 유효하다. 구매 확률, 실제 기대수익, 예상 시장수요가 아니다.
- 최대 이벤트 60건, 회사·제품 각각 500건. CLI 입력 파일 2MB 제한.

## 3. 결과 해석

JSON: 실제 입력의 출처·관측 시각·원문 SHA256·매칭 근거·검토 조건을 포함. CSV: 내부 영업 조사 우선순위 목록. 배치 결과에 대한 자체 분석용으로만 사용한다.

priority_score(0~100)는 제품 타깃 적합 40 + 기업 적합 20 + 게시 최신성 15 + 선언된 출처 유형 25의 초기 휴리스틱이다. 100점은 구매 확률 100%나 실제 경쟁력 100점이 아니라 입력 기준의 최대 우선순위다. 독립 검증이나 실제 입력 정확성 보증은 아니다.

경제 시나리오 출력은 매출에서 입력된 제조·포장·물류·관세/세금·기타비용·위험준비금·FOB 커미션을 차감한 조건부 거래 기여액이다. 포함되지 않은 비용은 직접 반영해야 한다. 실제 순이익이나 계약 예상 수익 아님.

## 4. 검증 및 원본 계승

```bash
cd AION_GLOBAL_OPPORTUNITY001
python -m unittest -v test_aion_global_opportunity.py
```

15개 자동 테스트: 중복 사건, 버전 충돌, 미래 정보 차단, 미검토 사건/만료 기회 차단, 데모/실제 분리, 제품 매칭, 견적 산술·조건부 가중치, 미래 회사 데이터, 기록 ID 중복, 원본 무결성 및 빈 연구 입력 검증. TEST_RESULTS.txt 참조.

EOG OPPORTUNITY010 원본 ZIP SHA256: 276058043b3ba532fca5321d0b2e49394a35d92f4a803b8c587d4bb6dc029ea3. 원본에서 EOG WORLD 및 OPPORTUNITY, forecast_robustness 관련 11개 소스를 바이트 변경 없이 복사했다. native/source_manifest.json은 원본 경로와 파일별 SHA256을 기록한다. 실행 시 해시를 대조한다. 직접 호출: temporal_lineage, discover, expectation_bounds(가정 가중치가 있을 때). 소스는 기존 연구 모듈이며 산업 무역 예측 성능의 증거가 아니다.

EOG CORE003 원본(1569afe97b575f16b84c6b662ba37f7c946c568b1ac77afbf96017d35e81ecb09)도 원본 ZIP 무결성 확인했으나 이번 엔진에 연결하지 않았다. SEOLYUN의 산업 기업 자료 특성 및 CORE의 조건부 예측은 후속 별도 검증 후 연결. 현 단계는 학습 기반 미래 수요 예측이 아닌 근거/규칙 기반 탐색이며 실제 데이터 자동 확보나 독립 인증은 수행하지 않는다.

## 5. 다음 단계

002: 권리 확인된 공식 회사·산업 자료 및 공개 공고를 수동/허용 수집하고 문서 근거 기반 이벤트 자동 분류 검증. 후보별 실제 영업 결과(유효 연락처 확인/담당자 확인/회신/견적/계약/미성사) 별도로 저장.
003: 동일 기준선 대비 신규 영업 후보 정밀도, 영업 소요 시간, 견적 전환율을 실제 독립 데이터로 평가. 성공·실패 보존. 이후 CORE/SEOLYUN 산업 전용 검증과 학습.
004: 공장 계약 후에만 승인된 데이터 및 시스템 연동 단계 진행. 외부 메시지·거래는 별도 승인 필요.
