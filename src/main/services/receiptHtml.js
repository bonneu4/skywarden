'use strict';

// 종이 기부금 영수증. 「법인세법 시행규칙」 별지 제63호의3서식(개정 2026. 1. 2.) 앞쪽을 옮겼다.
// 기부내용은 한 해 합계를 한 줄로 적는다. 주민등록번호와 서명은 손으로 채우도록 비워 둔다.
// 서식이 바뀌면 이 파일만 고친다.

const FORM_LABEL = '■ 법인세법 시행규칙 [별지 제63호의3서식] <개정 2026. 1. 2.>';
const CODE_RELIGION = '41'; // 「소득세법」 제34조제3항제1호 일반기부금 중 종교단체 기부금

function escape(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function won(value) {
  return `${(Number(value) || 0).toLocaleString('ko-KR')}`;
}

/** 'YYYY-MM-DD' → ['YYYY', 'M', 'D']. 비면 빈칸 셋. */
function dateParts(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  return match ? [match[1], String(Number(match[2])), String(Number(match[3]))] : ['', '', ''];
}

function dateLine(value) {
  const [y, m, d] = dateParts(value);
  return `<span class="d">${escape(y)}</span> 년 <span class="d s">${escape(m)}</span> 월 <span class="d s">${escape(d)}</span> 일`;
}

const STYLE = `
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: 'Pretendard', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; color: #000; font-size: 10.5pt; }
  .page { width: 210mm; height: 297mm; padding: 12mm 16mm 10mm; page-break-after: always; display: flex; flex-direction: column; overflow: hidden; }
  .page:last-child { page-break-after: auto; }
  .form-label { font-size: 8pt; }
  .head { display: flex; align-items: center; margin: 5mm 0 1.5mm; }
  .serial { display: flex; border: 0.6pt solid #000; font-size: 9pt; }
  .serial span { padding: 1.5mm 3mm; }
  .serial span + span { border-left: 0.6pt solid #000; min-width: 26mm; }
  .title { flex: 1; text-align: center; font-size: 19pt; font-weight: 700; letter-spacing: 7pt; margin-right: 40mm; }
  .note { display: flex; justify-content: space-between; font-size: 8pt; border-bottom: 1.4pt solid #000; padding-bottom: 1mm; }
  h2 { font-size: 11.5pt; margin: 2mm 0 1.2mm; }
  section { border-top: 1.4pt solid #000; margin-top: 2mm; }
  section:first-of-type { border-top: 0; margin-top: 0; }
  table { width: 100%; border-collapse: collapse; }
  td, th { border-top: 0.5pt solid #000; padding: 1mm 1.2mm; vertical-align: top; font-weight: 400; }
  .grid td { height: 9.2mm; width: 50%; }
  .grid td + td { border-left: 0.5pt solid #000; }
  .lbl { display: block; font-size: 9.5pt; }
  .val { display: block; font-size: 10.5pt; padding-top: 0.6mm; }
  .wide td { height: 9.2mm; }
  .last td { border-bottom: 1pt solid #000; }
  .foot-note { font-size: 9pt; border-top: 0.5pt solid #000; border-bottom: 1pt solid #000; padding: 1mm 1.2mm; }
  .content th, .content td { border: 0.5pt solid #000; text-align: center; vertical-align: middle; font-size: 9.5pt; }
  .content th { height: 7mm; }
  .content th small { display: block; font-size: 8pt; }
  .content td { height: 6.4mm; }
  .content tr > :first-child { border-left: 0; }
  .content tr > :last-child { border-right: 0; }
  .content td.amount { text-align: right; padding-right: 2mm; }
  .statement { margin-top: 3mm; font-size: 10pt; line-height: 1.75; text-indent: 12mm; }
  .date { text-align: right; margin: 3mm 3mm 0; }
  .d { display: inline-block; min-width: 11mm; text-align: center; }
  .d.s { min-width: 7mm; }
  .sign { display: flex; justify-content: center; gap: 10mm; margin-top: 5mm; }
  .sign-mark { text-align: right; font-size: 8pt; padding-right: 3mm; }
  .rule { border-top: 0.5pt solid #000; margin-top: 2mm; padding-top: 3mm; }
  .bottom { margin-top: auto; border-top: 1.4pt solid #000; text-align: right; font-size: 7.5pt; padding-top: 0.8mm; }
`;

/**
 * @param {object} org  { name, number, address, law, receiver }
 * @param {Array} receipts [{ serial, name, address, period: { from, to }, amount }]
 * @param {string} issuedOn 'YYYY-MM-DD' 발급일. 수령인 쪽 날짜에 찍는다.
 * @param {string} fontUrl 앱에 담긴 Pretendard 글꼴 경로(file://). 없으면 시스템 글꼴을 쓴다.
 */
function render({ org, receipts, issuedOn, fontUrl }) {
  const fontFace = fontUrl
    ? `@font-face { font-family: 'Pretendard'; src: url('${fontUrl}') format('woff2'); font-weight: 100 900; }`
    : '';
  const pages = receipts.map((item) => page(org, item, issuedOn)).join('');
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>기부금 영수증</title><style>${fontFace}${STYLE}</style></head><body>${pages}</body></html>`;
}

function page(org, item, issuedOn) {
  const period = `${item.period.from.replace(/-/g, '.')} ~ ${item.period.to.replace(/-/g, '.')}`;
  const blankRows = '<tr><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>'.repeat(3);
  return `
  <div class="page">
    <div class="form-label">${escape(FORM_LABEL)}</div>
    <div class="head">
      <div class="serial"><span>일련번호</span><span>${escape(item.serial)}</span></div>
      <div class="title">기부금 영수증</div>
    </div>
    <div class="note"><span>※ 뒤쪽의 작성방법을 읽고 작성하여 주시기 바랍니다.</span><span>(앞쪽)</span></div>

    <section>
      <h2>❶ 기부자</h2>
      <table class="grid">
        <tr>
          <td><span class="lbl">성명(법인명)</span><span class="val">${escape(item.name)}</span></td>
          <td><span class="lbl">주민등록번호<br>(사업자등록번호)</span></td>
        </tr>
        <tr class="wide last"><td colspan="2"><span class="lbl">주소(소재지)</span><span class="val">${escape(item.address)}</span></td></tr>
      </table>
    </section>

    <section>
      <h2>❷ 기부금 단체</h2>
      <table class="grid">
        <tr>
          <td><span class="lbl">단 체 명</span><span class="val">${escape(org.name)}</span></td>
          <td><span class="lbl">사업자등록번호(고유번호)</span><span class="val">${escape(org.number)}</span></td>
        </tr>
        <tr>
          <td><span class="lbl">(지 점 명*)</span></td>
          <td><span class="lbl">(지점 사업자등록번호 등)</span></td>
        </tr>
        <tr>
          <td><span class="lbl">소 재 지</span><span class="val">${escape(org.address)}</span></td>
          <td rowspan="2"><span class="lbl">기부금공제대상 공익법인등 근거법령</span><span class="val">${escape(org.law)}</span></td>
        </tr>
        <tr><td><span class="lbl">(지점 소재지)</span></td></tr>
      </table>
      <div class="foot-note">* 기부금 단체의 지점(분사무소)이 기부받은 경우, 지점명 등을 추가로 기재할 수 있습니다.</div>
    </section>

    <section>
      <h2>❸ 기부금 모집처(언론기관 등)</h2>
      <table class="grid">
        <tr><td><span class="lbl">단 체 명</span></td><td><span class="lbl">사업자등록번호</span></td></tr>
        <tr class="last"><td colspan="2" style="height:8mm"><span class="lbl">소 재 지</span></td></tr>
      </table>
    </section>

    <section>
      <h2>❹ 기부내용</h2>
      <table class="content">
        <tr>
          <th rowspan="2" style="width:11%">코 드</th>
          <th rowspan="2" style="width:20%">구 분<small>(금전 또는 현물)</small></th>
          <th rowspan="2" style="width:17%">연월일</th>
          <th colspan="3">내 용</th>
          <th rowspan="2" style="width:16%">금 액</th>
        </tr>
        <tr><th>품명</th><th>수량</th><th>단가</th></tr>
        <tr>
          <td>${CODE_RELIGION}</td>
          <td>금전</td>
          <td style="font-size:8.5pt">${escape(period)}</td>
          <td></td><td></td><td></td>
          <td class="amount">${won(item.amount)}</td>
        </tr>
        ${blankRows}
      </table>
    </section>

    <div class="statement">「소득세법」 제34조, 「조세특례제한법」 제58조·제76조·제88조의4 및 「법인세법」 제24조에 따른 기부금을 위와 같이 기부하였음을 증명하여 주시기 바랍니다.</div>
    <div class="date">${dateLine('')}</div>
    <div class="sign"><span>신청인</span><span style="min-width:40mm"></span></div>
    <div class="sign-mark">(서명 또는 인)</div>

    <div class="rule">
      <div class="statement" style="margin-top:0">위와 같이 기부금을 기부받았음을 증명합니다.</div>
      <div class="date">${dateLine(issuedOn)}</div>
      <div class="sign"><span>기부금 수령인</span><span style="min-width:40mm">${escape(org.receiver)}</span></div>
      <div class="sign-mark">(서명 또는 인)</div>
    </div>

    <div class="bottom">210mm×297mm[백상지 80g/㎡ 또는 중질지 80g/㎡]</div>
  </div>`;
}

module.exports = { render, CODE_RELIGION };
