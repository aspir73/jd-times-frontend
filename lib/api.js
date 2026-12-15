// JD Times 백엔드(Cloudflare Worker) API 클라이언트

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || 'https://news-api.lifedeck.dev'; // 2026-12-08 자체 도메인 (옛 주소 jd-times-backend.jaedong-jung.workers.dev도 계속 동작)
// 메시지에 넣는 짧은 링크의 주소 — 앱 도메인(/s/<id>는 next.config.mjs rewrites가 서버로 넘김)
export const SHARE_BASE = 'https://news.lifedeck.dev';

// 앱 공유 키 — 우리 프론트가 아닌 곳에서 Worker를 두드리는 봇을 걸러내는 1차 관문.
// 참고: 클라이언트 사이드 앱이라 이 값은 브라우저 번들/네트워크 탭에 노출된다. 사용자 인증은
// 아래 세션 토큰(Google 로그인)이 담당한다.
const API_KEY = process.env.NEXT_PUBLIC_API_KEY || '';

// 로그인 세션 토큰 (Google 로그인 후 백엔드가 발급). Worker가 다른 도메인이라 쿠키 대신 헤더로 보낸다.
const SESSION_KEY = 'jdtimes:session';
export const UNAUTHORIZED_EVENT = 'jdtimes:unauthorized';

export function getSessionToken() {
  try {
    return window.localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export function setSessionToken(token) {
  try {
    if (token) window.localStorage.setItem(SESSION_KEY, token);
    else window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // 저장소 접근이 막힌 환경(사생활 보호 모드 등) — 이번 탭에서만 로그인 유지 못함
  }
}

// 일반 회원은 어드민 전용 경로(/api/admin/...) 대신 회원용 경로를 쓴다 (AuthProvider가 로그인 정보로 설정)
let memberMode = false;
export function setMemberMode(on) {
  memberMode = !!on;
}
const homePath = (adminPath) => (memberMode ? adminPath.replace('/api/admin/', '/api/') : adminPath);

/** 백엔드 에러 코드 → 화면에 보여줄 문구 */
const ERROR_MESSAGES = {
  LOGIN_REQUIRED: '로그인이 필요합니다.',
  ACCOUNT_PENDING: '어드민 승인 대기 중인 계정입니다.',
  ACCOUNT_SUSPENDED: '이용이 정지된 계정입니다.',
  FORBIDDEN: '권한이 없습니다.',
  ALREADY_SUBSCRIBED: '이미 구독 중인 피드입니다.',
  FEED_LIMIT_REACHED: '구독할 수 있는 피드 수를 초과했습니다.',
  INVALID_RSS_URL: 'RSS 주소는 http 또는 https로 시작해야 합니다.',
  INVALID_GOOGLE_TOKEN: 'Google 로그인 확인에 실패했습니다. 다시 시도해주세요.',
  CANNOT_MODIFY_SELF: '자기 자신의 상태나 권한은 바꿀 수 없습니다.',
  FEED_NOT_FOUND: '피드를 찾을 수 없습니다.',
  USER_NOT_FOUND: '사용자를 찾을 수 없습니다.',
  CEO_REPORT_NOT_CONFIGURED: '구글 시트 연결(EXPORT_WEBHOOK_URL/TOKEN)이 설정되지 않았습니다.',
  APPS_SCRIPT_OUTDATED: 'Apps Script를 최신 코드로 다시 배포해야 Top 10 전략 인사이트를 볼 수 있습니다.',
  CEO_REPORT_FAILED: '구글 시트에서 Top 10 전략 인사이트를 읽지 못했습니다.',
};

async function request(path, options = {}) {
  const token = getSessionToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(API_KEY ? { 'X-API-Key': API_KEY } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
    cache: 'no-store',
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    // 세션 만료/로그아웃/정지 → 로그인 화면으로 돌려보낸다 (AuthProvider가 이 이벤트를 듣는다)
    if (res.status === 401 && data?.error === 'LOGIN_REQUIRED') {
      setSessionToken(null);
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }
    const code = data?.error;
    const error = new Error(ERROR_MESSAGES[code] || code || `요청 실패 (HTTP ${res.status})`);
    error.code = code;
    error.status = res.status;
    throw error;
  }

  return data;
}

// --- 인증 ---

/** Google 로그인 ID 토큰으로 백엔드 세션 발급 → { token, expiresAt, user } */
export async function loginWithGoogle(credential) {
  return request('/api/auth/google', {
    method: 'POST',
    body: JSON.stringify({ credential }),
  });
}

/** 현재 로그인한 사용자 정보 */
export async function getMe() {
  const data = await request('/api/auth/me');
  return data.user;
}

export async function logout() {
  return request('/api/auth/logout', { method: 'POST' });
}

/** 등록된 피드 목록 조회 */
export async function getFeeds(category) {
  const qs = category ? `?category=${encodeURIComponent(category)}` : '';
  const data = await request(`/api/feeds${qs}`);
  return data.feeds || [];
}

/** 클러스터링된 기사 목록 조회 */
export async function getClusters({ feedId, category, hours, force } = {}) {
  const params = new URLSearchParams();
  if (feedId) params.set('feedId', feedId);
  if (category) params.set('category', category);
  if (hours) params.set('hours', hours);
  if (force) params.set('force', 'true');
  const qs = params.toString() ? `?${params.toString()}` : '';
  return request(`/api/rss${qs}`);
}

/** 새 피드 등록 (구글 키워드 / 언론사 프리셋 / 커스텀 RSS) */
export async function createFeed(payload) {
  return request('/api/feeds', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/** Today News에 기사 담기(Pick) */
export async function addPick(article) {
  return request('/api/picks', {
    method: 'POST',
    body: JSON.stringify(article),
  });
}

/** 스크랩 기사 순서 조정 (원하는 순서의 articleId 배열) */
export async function reorderPicks(articleIds) {
  return request('/api/picks/reorder', {
    method: 'PATCH',
    body: JSON.stringify({ articleIds }),
  });
}

/** Today News에서 기사 빼기 */
export async function removePick(articleId) {
  return request(`/api/picks/${encodeURIComponent(articleId)}`, { method: 'DELETE' });
}

/** period: 'today' | 'week' | 'month' | undefined(전체) */
export async function getPicks(period) {
  const qs = period ? `?period=${period}` : '';
  const data = await request(`/api/picks${qs}`);
  return data.picks || [];
}

/** 여러 기사의 읽음/북마크 상태를 한 번에 변경 */
export async function bulkSetArticleStatus({ articleIds, isRead, isBookmarked }) {
  return request('/api/articles/status/bulk', {
    method: 'PATCH',
    body: JSON.stringify({ articleIds, isRead, isBookmarked }),
  });
}

/** 피드 정보 수정 (제목/카테고리/RSS 주소/검색 키워드) */
export async function updateFeed(feedId, payload) {
  return request(`/api/feeds/${feedId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

/** 어드민: 피드의 회원 공개 여부 (2026-12-08 — 일반 회원은 어드민이 공개한 피드만 봄) */
export async function setMemberFeedVisible(feedId, visible) {
  return request(`/api/admin/member-feeds/${feedId}`, { method: 'PUT', body: JSON.stringify({ visible }) });
}

/** 피드 삭제 */
export async function deleteFeed(feedId) {
  return request(`/api/feeds/${feedId}`, { method: 'DELETE' });
}
export async function setArticleStatus({ articleId, link, isRead, isBookmarked }) {
  return request('/api/articles/status', {
    method: 'PATCH',
    body: JSON.stringify({ articleId, link, isRead, isBookmarked }),
  });
}

// --- 어드민 ---

/** 06:30 구글 시트 내보내기를 지금 한 번 실행 (지난 24시간 수집분) */
export async function exportSheetNow() {
  return request('/api/admin/export-sheet', { method: 'POST' });
}

/** Today News 대시보드: 구글 시트 "Today 대시보드" 탭의 가장 최근 회차 → { run: { generatedAt, summary[], top[], sections[] } | null } (어드민 전용) */
export async function getTodayDashboard({ force } = {}) {
  return request(`${homePath('/api/admin/today-dashboard')}${force && !memberMode ? '?force=true' : ''}`);
}

/** 회원 기능 권한 (어드민 전용) → { permissions: {feeds, copyTop, breakingPush, scraps}, defs: [{key,label,default}] } */
export async function getMemberPermissions() {
  return request('/api/admin/member-permissions');
}

export async function saveMemberPermissions(patch) {
  return request('/api/admin/member-permissions', { method: 'PUT', body: JSON.stringify(patch) });
}

/** 긴급 속보 카드 → { breaking: {...} | null, vapidPublicKey } (어드민 전용) */
export async function getBreaking() {
  return request(homePath('/api/admin/breaking'));
}

/** 이 기기의 푸시 구독을 서버에 등록 (subscription = PushSubscription.toJSON()) */
export async function subscribePush(subscription) {
  return request(homePath('/api/admin/push/subscribe'), { method: 'POST', body: JSON.stringify({ subscription }) });
}

export async function unsubscribePush(endpoint) {
  return request(homePath('/api/admin/push/unsubscribe'), { method: 'POST', body: JSON.stringify({ endpoint }) });
}

/** 내 기기들에 확인용 알림 보내기 */
export async function testPush() {
  return request(homePath('/api/admin/push/test'), { method: 'POST' });
}

/** CEO Report: 구글 시트 "CEO 보고" 탭의 최근 days개 보고일 → { reports: [{ date, items }], spreadsheetUrl } (어드민 전용) */
export async function getCeoReport({ days, force } = {}) {
  const params = new URLSearchParams();
  if (days) params.set('days', days);
  if (force) params.set('force', 'true');
  const qs = params.toString() ? `?${params.toString()}` : '';
  return request(`/api/admin/ceo-report${qs}`);
}

/** 짧은 링크 클릭 통계(기사별·일별, 사람/봇 구분) */
export async function getShortLinkStats({ days = 7, limit = 50 } = {}) {
  return request(`/api/admin/short-link-stats?days=${days}&limit=${limit}`);
}

export async function getAdminStats() {
  return request('/api/admin/stats');
}

export async function getAdminUsers() {
  const data = await request('/api/admin/users');
  return data.users || [];
}

/** 사용자 상태/권한 변경 — payload: { status?: 'pending'|'active'|'suspended', role?: 'user'|'admin' } */
export async function updateAdminUser(userId, payload) {
  return request(`/api/admin/users/${userId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function getAdminUserFeeds(userId) {
  const data = await request(`/api/admin/users/${userId}/feeds`);
  return data.feeds || [];
}

export async function createAdminUserFeed(userId, payload) {
  return request(`/api/admin/users/${userId}/feeds`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateAdminUserFeed(userId, feedId, payload) {
  return request(`/api/admin/users/${userId}/feeds/${feedId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteAdminUserFeed(userId, feedId) {
  return request(`/api/admin/users/${userId}/feeds/${feedId}`, { method: 'DELETE' });
}

export async function getAdminFeeds() {
  const data = await request('/api/admin/feeds');
  return data.feeds || [];
}

/** 카탈로그 피드를 사용자들에게 배포 — { userIds: number[] } 또는 { allActive: true } */
export async function assignAdminFeed(feedId, payload) {
  return request(`/api/admin/feeds/${feedId}/assign`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteAdminFeed(feedId) {
  return request(`/api/admin/feeds/${feedId}`, { method: 'DELETE' });
}

/** 국내 주요 언론사 프리셋 (사이드바 빠른 등록 버튼용) */
export const MEDIA_PRESETS = [
  {
    title: '전자신문',
    rssUrl: 'https://rss.etnews.com/Section901.xml',
    category: 'IT/테크',
  },
  {
    title: '한국경제',
    rssUrl: 'https://www.hankyung.com/feed/economy',
    category: '경제',
  },
  {
    title: '조선일보',
    rssUrl: 'https://www.chosun.com/arc/outboundfeeds/rss/',
    category: '종합',
  },
];

/** 이벤트 레이더 (어드민) */
export async function getEvents() {
  return request('/api/admin/events');
}
export async function getEventDetail(id) {
  return request(`/api/admin/events/${encodeURIComponent(id)}`);
}
export async function getEventSignals() {
  return request('/api/admin/events/signals');
}
export async function addEvent(event) {
  return request('/api/admin/events', { method: 'POST', body: JSON.stringify(event) });
}
export async function updateEvent(id, patch) {
  return request(`/api/admin/events/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
}

/** 시스템 현황 대시보드: 구성별 상태·무료 한도 사용량·에러 (어드민 전용) */
export async function getSystemStatus({ force } = {}) {
  return request(`/api/admin/system-status${force ? '?force=true' : ''}`);
}
