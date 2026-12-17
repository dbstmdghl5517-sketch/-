/**
 * [초안 · 미적용] 아임웹 신규 문의 → Notion '문의 관리' DB 에 1건씩 행 만들기
 *
 * 작성: 2026-12-17 / 상태: 초안. 아직 어디에도 반영하지 않았다.
 * 근거: 저장소 dbstmdghl5517-sketch/- 의 연동/아임웹_시트연동.gs (단계3_시트에적재) 를 읽고 맞췄다.
 *
 * ── 이 파일이 하는 일 ────────────────────────────────────────────
 *   기존 흐름(아임웹 → 구글 시트)은 그대로 둔다. 시트에 새 열을 쓴 직후,
 *   같은 문의를 Notion '문의 관리' DB 에도 한 행 만든다.
 *   · 시트 적재가 이미 끝난 뒤에 돌고, 실패해도 시트·메일 흐름을 멈추지 않는다 (try/catch).
 *   · 새로 만들기만 한다. 이미 있는 행은 고치지 않는다 → 사람이 Notion 에서 고친 칸을 덮지 않는다.
 *   · 같은 응답번호가 이미 Notion 에 있으면 만들지 않는다 (중복 방지).
 *
 * ── 반영 방법 (사람이 Apps Script 에서 직접) ────────────────────
 *   1) Notion '문의 관리' DB 에 텍스트 속성 「아임웹 응답번호」 를 추가한다.
 *   2) Notion 통합(기존 '노션토큰' 의 통합)을 '문의 관리' DB 페이지에 연결한다.
 *      (페이지 우측 위 ··· → 연결 → 통합 선택. 안 하면 object_not_found 로 실패한다.)
 *   3) Apps Script 프로젝트에 이 파일의 함수들을 새 파일로 붙여 넣는다.
 *   4) 아임웹_시트연동.gs 의 단계3_시트에적재 안, 아래 줄 바로 뒤에 한 줄을 추가한다.
 *        sh.getRange(1, col, 값.length, 1).setValues(값);
 *        노션문의_적재안전(r, 노션실패);          // ← 추가
 *      그리고 같은 함수 맨 위 `var 신규 = [];` 아래에 `var 노션실패 = [];` 를 추가하고,
 *      함수 끝 `if (신규.length) 아임웹_신규알림(신규);` 아래에 `노션실패알림(노션실패);` 를 추가한다.
 *   5) 먼저 [노션문의_시험] 을 실행해 시험 행 1건이 생기는지 본다. 확인 뒤 시험 행은 Notion 에서 지운다.
 *
 * ── 비밀값 ──────────────────────────────────────────────────────
 *   Notion 토큰은 기존 스크립트 속성 '노션토큰' 을 그대로 쓴다. 이 파일에는 어떤 비밀값도 적지 않는다.
 */

var 문의관리DB_ID = '43921cbd-c96e-818b-b3f5-e5f2f609613e';   // Notion '문의 관리' 데이터베이스
var 노션문의_API  = 'https://api.notion.com/v1';
var 노션문의_버전 = '2022-06-28';

// 상담 때 채우는 요청서 15항목 (kb 의 '기획형 인플루언서 캠페인 요청서' 와 같은 순서)
var 노션문의_요청서항목 = [
  ['1. 브랜드·캠페인 정보', ['브랜드명', '제품·서비스명', '확인 링크']],
  ['2. 진행 조건', ['진행 방식(방문형/배송형)', '인플루언서 제공 내용', '주요 홍보 대상', '캠페인의 가장 중요한 목적']],
  ['3. 릴스 제작 방향', ['가장 강조할 핵심 내용', '권장하는 콘텐츠 분위기', '반드시 촬영해야 하는 장면',
                       '반드시 포함할 문구·정보', '사용하면 안 되는 표현·장면', '참고 릴스 링크']],
  ['4. 업로드·활용 정보', ['공식 계정·필수 태그', '희망 일정·활용 및 추가 요청']]
];

// ═══════════════════════════════════════════════════════════
// 바깥에서 부르는 함수
// ═══════════════════════════════════════════════════════════

/** 단계3 안에서 부른다. 실패해도 예외를 던지지 않고, 실패 목록에만 쌓는다. */
function 노션문의_적재안전(r, 실패목록) {
  try {
    var 결과 = 노션문의_적재(r);
    if (!결과.성공) 실패목록.push({ 기업: String(r.f['회사/브랜드명'] || '(미기재)'), 응답번호: String(r.submitNo), 이유: 결과.오류 });
  } catch (e) {
    실패목록.push({ 기업: String(r.f['회사/브랜드명'] || '(미기재)'), 응답번호: String(r.submitNo), 이유: String(e) });
  }
}

/** Notion 에 못 만든 문의가 있으면 메일로 알린다. 문의 자체는 시트에 이미 있다. */
function 노션실패알림(실패목록) {
  if (!실패목록 || !실패목록.length) return;
  var 주소 = PropertiesService.getScriptProperties().getProperty('알림주소');
  if (!주소) { Logger.log('알림주소가 없어 Notion 실패 메일을 못 보냅니다.'); return; }
  var 줄 = ['아임웹 문의 ' + 실패목록.length + '건을 Notion 문의 관리에 만들지 못했습니다.',
            '문의는 구글 시트에 정상 적재돼 있습니다. Notion 에는 사람이 직접 추가해 주세요.', ''];
  실패목록.forEach(function (f, i) { 줄.push((i + 1) + '. ' + f.기업 + ' (응답번호 ' + f.응답번호 + ') — ' + f.이유); });
  try { MailApp.sendEmail({ to: 주소, subject: '[포포몬비즈] Notion 문의 관리 적재 실패 ' + 실패목록.length + '건', body: 줄.join('\n') }); }
  catch (e) { Logger.log('메일 실패: ' + e); }
}

/** 시험용. 가짜 문의 1건을 Notion 에만 만든다. 시트·메일에는 아무 일도 하지 않는다. */
function 노션문의_시험() {
  var 가짜 = {
    submitNo: 'TEST-' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMddHHmmss'),
    f: {
      '회사/브랜드명': '[테스트] 노션적재 시험',
      '담당자명': '테스트',
      '연락처': '',
      '이메일': '',
      '업종': '카페',
      '광고 상품': '기획형 인플루언서',
      '마케팅 목적': '브랜드 인지도, 리뷰 확보',
      '예상 예산': '100만원',
      '지원사업 활용 여부': '아니오',
      '문의내용': '시험 입력입니다. 확인 후 Notion 에서 삭제하세요.'
    }
  };
  Logger.log(JSON.stringify(노션문의_적재(가짜)));
}

/** 시험용. 가짜 문의 1건을 만들고, 같은 업체명으로 재문의 1건을 더 만든다. 시트·메일에는 아무 일도 하지 않는다. */
function 노션문의_재문의_시험() {
  var 시각 = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMddHHmmss');
  var 만들기 = function (번호) {
    return { submitNo: 'TEST-' + 시각 + '-' + 번호, wtime: Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'),
      f: { '회사/브랜드명': '[테스트] 재문의 시험 ' + 시각, '담당자명': '테스트', '업종': '카페', '광고 상품': '기획형 인플루언서',
           '마케팅 목적': '리뷰 확보', '예상 예산': '100만원', '문의내용': '재문의 시험 ' + 번호 + '번째. 확인 후 Notion 에서 삭제하세요.' } };
  };
  var 첫째 = 만들기(1), 둘째 = 만들기(2);
  Logger.log('1) 최초 문의: ' + JSON.stringify(노션문의_적재(첫째)));
  var 실패 = [], 재문의 = [];
  노션문의_재문의적재안전(둘째, 실패, 재문의);
  Logger.log('2) 재문의: 실패=' + JSON.stringify(실패) + ' / 재문의=' + JSON.stringify(재문의));
  Logger.log('3) 접수시각 판정(오늘 → true 여야 함): ' + 노션재문의_대상(둘째));
}

// ═══════════════════════════════════════════════════════════
// 안쪽 함수
// ═══════════════════════════════════════════════════════════

function 노션문의_토큰() {
  var t = PropertiesService.getScriptProperties().getProperty('노션토큰');
  if (!t) throw new Error('스크립트 속성 노션토큰이 없습니다.');
  return t;
}

function 노션문의_호출(경로, 본문) {
  var res = UrlFetchApp.fetch(노션문의_API + 경로, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + 노션문의_토큰(), 'Notion-Version': 노션문의_버전 },
    payload: JSON.stringify(본문),
    muteHttpExceptions: true
  });
  var 코드 = res.getResponseCode();
  var 내용 = JSON.parse(res.getContentText() || '{}');
  if (코드 < 200 || 코드 >= 300) throw new Error('Notion ' + 코드 + ' ' + (내용.code || '') + ' ' + (내용.message || ''));
  return 내용;
}

function 노션문의_이미있나(응답번호) {
  var 결과 = 노션문의_호출('/databases/' + 문의관리DB_ID + '/query', {
    filter: { property: '아임웹 응답번호', rich_text: { equals: String(응답번호) } },
    page_size: 1
  });
  return 결과.results && 결과.results.length > 0;
}

/**
 * 재문의: 시트에 같은 업체가 이미 있어 시트 적재는 건너뛴 문의를 Notion 에만 만든다.
 *  · 시트·옛 '광고주 관리' 동기화는 건드리지 않는다.
 *  · 재문의시작일 이후에 접수된 건만 대상으로 한다 (예전에 건너뛴 문의가 한꺼번에 쏟아지는 것을 막음).
 */
var 노션재문의_시작일 = '2026-12-17';

/** 접수 시각(wtime)이 시작일 이후인가. 형식을 알 수 없으면 false (안전한 쪽). */
function 노션재문의_대상(r) {
  var m = String(r.wtime || '').match(/^(\d{4}-\d{2}-\d{2})/);
  return !!m && m[1] >= 노션재문의_시작일;
}

/** Notion 에 같은 업체명이 몇 건 있고, 가장 최근 행의 진행상태가 무엇인지. */
function 노션문의_기존조회(업체명) {
  var 결과 = 노션문의_호출('/databases/' + 문의관리DB_ID + '/query', {
    filter: { property: '업체명', title: { equals: String(업체명) } },
    sorts: [{ timestamp: 'created_time', direction: 'descending' }],
    page_size: 100
  });
  var 목록 = 결과.results || [];
  var 상태 = '';
  if (목록.length) {
    var p = (목록[0].properties || {})['진행상태'];
    상태 = (p && p.select && p.select.name) || '';
  }
  return { 건수: 목록.length, 최근상태: 상태 };
}

/** 단계3 안에서 부른다. Notion 에만 재문의 행을 만든다. 실패해도 예외를 던지지 않는다. */
function 노션문의_재문의적재안전(r, 실패목록, 재문의목록) {
  try {
    var 업체 = String(r.f['회사/브랜드명'] || '');
    var 기존 = 노션문의_기존조회(업체);
    var 결과 = 노션문의_적재(r, 기존);
    if (!결과.성공) { 실패목록.push({ 기업: 업체 || '(미기재)', 응답번호: String(r.submitNo), 이유: 결과.오류 }); return; }
    if (결과.페이지) 재문의목록.push({ 기업: 업체 || '(미기재)', 응답번호: String(r.submitNo), 기존: 기존, 담당: String(r.f['담당자명'] || ''), 문의: String(r.f['문의내용'] || '') });
  } catch (e) {
    실패목록.push({ 기업: String(r.f['회사/브랜드명'] || '(미기재)'), 응답번호: String(r.submitNo), 이유: String(e) });
  }
}

/** 새로 만든 재문의를 메일로 알린다. */
function 노션재문의알림(목록) {
  if (!목록 || !목록.length) return;
  var 주소 = PropertiesService.getScriptProperties().getProperty('알림주소');
  if (!주소) { Logger.log('알림주소가 없어 재문의 메일을 못 보냅니다.'); return; }
  var 줄 = ['이미 문의한 적 있는 업체가 다시 문의했습니다. 시트에는 추가하지 않았고, Notion 문의 관리에만 새 행을 만들었습니다.', ''];
  목록.forEach(function (n, i) {
    줄.push((i + 1) + '. ' + n.기업 + ' — 기존 Notion ' + n.기존.건수 + '건' + (n.기존.최근상태 ? ', 최근 진행상태: ' + n.기존.최근상태 : ''));
    if (n.담당) 줄.push('   담당자 : ' + n.담당);
    if (n.문의) 줄.push('   문의   : ' + String(n.문의).replace(/\n/g, ' / ').substring(0, 200));
    줄.push('');
  });
  try { MailApp.sendEmail({ to: 주소, subject: '[포포몬비즈] [재문의] ' + 목록.length + '건 — ' + 목록.map(function (n) { return n.기업; }).join(', '), body: 줄.join('\n') }); }
  catch (e) { Logger.log('메일 실패: ' + e); }
}

function 노션문의_적재(r, 재문의) {
  var f = r.f || {};
  var 응답번호 = String(r.submitNo);

  if (노션문의_이미있나(응답번호)) return { 성공: true, 건너뜀: '이미 있음' };

  var 확인필요 = [];
  var 업종값 = 노션문의_업종변환(f['업종']);
  var 서비스값 = 노션문의_서비스변환(f['광고 상품']);
  var 목적값 = 노션문의_목적변환(f['마케팅 목적']);
  if (!서비스값) 확인필요.push('서비스 종류');
  if (!업종값 || 업종값 === '기타') 확인필요.push('업종');
  if (!목적값.length) 확인필요.push('광고 목적');

  var 속성 = {
    '업체명':     { title: 노션문의_텍스트(f['회사/브랜드명'] || '(미기재)') },
    '유입경로':   { select: { name: '아임웹' } },
    '접수일':     { date: { start: Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd') } },
    '진행상태':   { select: { name: '제안중' } },
    '담당자':     { rich_text: 노션문의_텍스트(f['담당자명']) },
    '예상예산':   { rich_text: 노션문의_텍스트(f['예상 예산']) },
    '문의내용':   { rich_text: 노션문의_텍스트(f['문의내용']) },
    '아임웹 응답번호': { rich_text: 노션문의_텍스트(응답번호) }
  };
  if (f['연락처']) 속성['연락처'] = { phone_number: String(f['연락처']) };
  if (f['이메일']) 속성['이메일'] = { email: String(f['이메일']) };
  if (업종값)      속성['업종'] = { select: { name: 업종값 } };
  if (서비스값)    속성['서비스 종류'] = { select: { name: 서비스값 } };
  if (목적값.length) 속성['광고 목적'] = { multi_select: 목적값.map(function (n) { return { name: n }; }) };
  var 비고 = [];
  var 재문의문구 = '';
  if (재문의) {
    재문의문구 = '재문의 (기존 Notion ' + 재문의.건수 + '건' + (재문의.최근상태 ? ', 최근 진행상태: ' + 재문의.최근상태 : '') + ')';
    비고.push(재문의문구);
  }
  if (확인필요.length) 비고.push('확인 필요: ' + 확인필요.join(', '));
  if (비고.length) 속성['비고'] = { rich_text: 노션문의_텍스트(비고.join(' / ')) };

  var 페이지 = 노션문의_호출('/pages', {
    parent: { database_id: 문의관리DB_ID },
    properties: 속성,
    children: 노션문의_본문블록(f, 확인필요, 재문의문구)
  });
  return { 성공: true, 페이지: 페이지.id };
}

// ── 값 변환 ─────────────────────────────────────────────────
// 아임웹 폼의 실제 선택지 문구를 아직 확인하지 못했다 [확인 필요].
// 그래서 낱말 포함 여부로 맞추고, 못 맞추면 비워 두고 '확인 필요'를 남긴다 (추정으로 채우지 않음).

function 노션문의_업종변환(v) {
  var s = String(v || '');
  if (!s) return null;
  if (/음식|식당|맛집|카페|외식|F&B|베이커리|디저트/i.test(s)) return '음식/맛집';
  if (/뷰티|패션|화장품|미용|의류/.test(s)) return '뷰티/패션';
  if (/숙박|여행|호텔|펜션|관광/.test(s)) return '숙박/여행';
  if (/육아|키즈|유아|아동/.test(s)) return '육아/키즈';
  if (/건강|피트니스|헬스|운동|병원|의료/.test(s)) return '건강/피트니스';
  if (/IT|앱|서비스|소프트웨어|플랫폼/i.test(s)) return 'IT/앱서비스';
  return '기타';
}

function 노션문의_서비스변환(v) {
  var s = String(v || '');
  if (/기획형/.test(s)) return '기획형 인플루언서';
  if (/릴스/.test(s)) return '인스타 릴스 체험단';
  if (/공구|공동구매/.test(s)) return '인스타 공구 체험단';
  if (/체험단|기자단|블로그/.test(s)) return '네이버·인스타 체험단';
  return null;
}

function 노션문의_목적변환(v) {
  var s = String(v || ''), 결과 = [];
  if (/인지도|브랜딩/.test(s)) 결과.push('브랜드 인지도');
  if (/바이럴|확산/.test(s)) 결과.push('바이럴/확산');
  if (/리뷰|후기/.test(s)) 결과.push('리뷰 확보');
  if (/콘텐츠|컨텐츠/.test(s)) 결과.push('콘텐츠 확보');
  if (/매출|구매|전환|판매/.test(s)) 결과.push('매출 전환');
  return 결과;
}

// ── Notion 글 조각 ──────────────────────────────────────────

/** 2000자 제한을 넘지 않게 나눈다. 값이 없으면 빈 배열. */
function 노션문의_텍스트(v, 색) {
  var s = String(v == null ? '' : v);
  if (!s) return [];
  var 조각 = [];
  for (var i = 0; i < s.length; i += 1900) {
    var 블록 = { type: 'text', text: { content: s.substring(i, i + 1900) } };
    if (색) 블록.annotations = { color: 색 };
    조각.push(블록);
  }
  return 조각;
}

function 노션문의_문단(글, 색) { return { object: 'block', type: 'paragraph', paragraph: { rich_text: 노션문의_텍스트(글, 색) } }; }
function 노션문의_제목(글) { return { object: 'block', type: 'heading_2', heading_2: { rich_text: 노션문의_텍스트(글) } }; }
function 노션문의_글머리(글, 색) { return { object: 'block', type: 'bulleted_list_item', bulleted_list_item: { rich_text: 노션문의_텍스트(글, 색) } }; }

/**
 * 페이지 본문.
 *  · 업체가 쓴 원문은 기본색(검정)으로, 그대로 둔다.
 *  · 우리가 덧붙인 내용(확인 필요 표시, 요청서 빈 양식)은 빨강. (기존 운영 규칙)
 */
function 노션문의_본문블록(f, 확인필요, 재문의문구) {
  var 블록 = [];
  if (재문의문구) 블록.push(노션문의_문단(재문의문구 + ' — 기존 문의 행을 먼저 확인하세요.', 'red'));
  블록.push(노션문의_제목('아임웹 신청 원문 (수정하지 마세요)'));
  [['회사/브랜드명', f['회사/브랜드명']], ['담당자명', f['담당자명']], ['업종', f['업종']],
   ['광고 상품', f['광고 상품']], ['마케팅 목적', f['마케팅 목적']], ['예상 예산', f['예상 예산']],
   ['지원사업 활용 여부', f['지원사업 활용 여부']], ['문의내용', f['문의내용']]
  ].forEach(function (쌍) { 블록.push(노션문의_글머리(쌍[0] + ': ' + (쌍[1] || '(미기재)'))); });
  // 연락처·이메일은 본문에 반복하지 않는다. 속성 칸에만 둔다 (AI 처리 대상 제외 목록과 맞추기 위함).

  블록.push(노션문의_제목('추가 정리 (빨강 = 우리가 덧붙인 내용)'));
  if (확인필요.length) 블록.push(노션문의_문단('확인 필요: ' + 확인필요.join(', ') + ' — 신청 내용만으로 정하지 못했습니다.', 'red'));

  블록.push(노션문의_제목('요청서 15항목 (상담 후 채우기)'));
  노션문의_요청서항목.forEach(function (묶음) {
    블록.push(노션문의_문단(묶음[0], 'red'));
    묶음[1].forEach(function (항목) { 블록.push(노션문의_글머리(항목 + ': [확인 필요]', 'red')); });
  });
  return 블록;
}
