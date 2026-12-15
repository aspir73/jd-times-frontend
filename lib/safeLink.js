/**
 * RSS 피드(특히 사용자가 직접 등록하는 커스텀 RSS)에서 온 link는 신뢰할 수 없는 외부 데이터다.
 * http/https가 아닌 스킴(javascript:, data: 등)이 그대로 <a href>에 들어가면 클릭 시
 * 실행될 수 있으므로, 렌더링 전에 프로토콜을 검증한다.
 */
export function safeHref(url) {
  if (typeof url !== 'string') return '#';
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? url : '#';
  } catch {
    return '#';
  }
}

const TRACKING_PARAM = /^(utm_[a-z0-9_]*|fbclid|gclid|dclid|msclkid|igshid|mc_cid|mc_eid|_hsenc|_hsmi|yclid|ref_src|spm)$/i;

/** 메시지로 복사할 때 쓰는 주소: 추적용 쿼리(utm_*, fbclid …)와 #조각을 뗀다 (2026-12-09). 안전하지 않은 주소면 빈 문자열. */
export function cleanShareHref(url) {
  const href = safeHref(url);
  if (href === '#') return '';
  try {
    const u = new URL(href);
    for (const key of [...u.searchParams.keys()]) {
      if (TRACKING_PARAM.test(key)) u.searchParams.delete(key);
    }
    u.hash = '';
    return u.toString();
  } catch {
    return href;
  }
}

/**
 * 메시지에 넣을 기사 링크 (2026-12-09): 서버가 준 짧은 ID(shortId)가 있으면 짧은 링크(<서버>/s/<id>), 없으면 추적 파라미터를 뗀 원래 주소.
 * apiBase는 호출하는 쪽에서 넘긴다(순환 import 방지).
 */
export function shareLinkFor(apiBase, shortId, link, run) {
  // run: 어느 회차 메시지에서 열렸는지 구분하는 표시('0700'·'1230'·'1630') — 서버가 회차별 클릭을 센다
  if (shortId) return `${String(apiBase).replace(/\/$/, '')}/s/${shortId}${/^\d{4}$/.test(run || '') ? `?r=${run}` : ''}`;
  return cleanShareHref(link);
}
