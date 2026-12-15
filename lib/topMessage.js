// 꼭 볼 기사 '복사하기' 메시지의 기사 한 건 (2026-12-15 사용자 요청):
//   제목
//   • 핵심 요약 1줄 (개조식)
//   • 핵심 요약 2줄
//   링크
// 요약이 없으면 요약 줄 없이 제목과 링크만 나온다.
const MAX_SUMMARY_LINES = 3;

/** 요약 문자열 → 개조식 줄 목록 (앞의 글머리표·번호는 떼고 최대 3줄) */
export function summaryLines(summary) {
  return String(summary || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-•·*▪▶]|\d+[.)])\s*/, '').trim())
    .filter(Boolean)
    .slice(0, MAX_SUMMARY_LINES);
}

// 복사 메시지 공통 (2026-12-15): 머리말 아래 구분선, 기사 제목 앞에 ▒
export const MESSAGE_DIVIDER = '━━━━━━━━';
export const ITEM_MARK = '▒ ';

/** 'JD Times 12/15(화) 16:30 기준'의 날짜 부분: month·day → '12/15(화)' (연도는 요일 계산용) */
export function dateWithWeekday(year, month, day) {
  const wd = ['일', '월', '화', '수', '목', '금', '토'][new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `${month}/${day}(${wd})`;
}

export function formatTopItem(title, summary, link) {
  const bullets = summaryLines(summary).map((l) => `• ${l}`);
  return [title ? `${ITEM_MARK}${title}` : '', ...bullets, link].filter(Boolean).join('\n');
}
