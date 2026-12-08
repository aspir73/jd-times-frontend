// 피드 카테고리 = '분야 / 주제' 2단계 (2026-12-08). 예: 'IT / 보안', '부동산 / 분당 재건축', '골프 / 투어·대회'.
// 구분자가 없는 카테고리(옛 값, '일반' 등)는 그 이름 자체가 분야이고 주제는 없다.
export const CATEGORY_SEP = ' / ';

// 사이드바·피드 관리에서 보여 줄 순서. 목록에 없는 분야·주제는 뒤에 가나다순.
const DOMAIN_ORDER = ['IT', '부동산', '골프'];
const TOPIC_ORDER = {
  IT: ['스마트홈', '보안', 'AI·클라우드', '중국', '기업·업계', '애플', '테크 매체', '커뮤니티'],
};

export function splitCategory(category) {
  const cat = String(category || '일반').trim() || '일반';
  const i = cat.indexOf('/');
  if (i < 0) return { domain: cat, topic: null };
  const domain = cat.slice(0, i).trim();
  const topic = cat.slice(i + 1).trim();
  return domain && topic ? { domain, topic } : { domain: domain || topic || '일반', topic: null };
}

export function joinCategory(domain, topic) {
  return topic ? `${domain}${CATEGORY_SEP}${topic}` : domain;
}

/** 이 기사·피드의 카테고리가 그 분야에 속하는지 */
export function inDomain(category, domain) {
  return splitCategory(category).domain === domain;
}

function rank(list, name) {
  const i = (list || []).indexOf(name);
  return i < 0 ? Number.MAX_SAFE_INTEGER : i;
}

const byOrder = (list) => (a, b) => rank(list, a) - rank(list, b) || a.localeCompare(b, 'ko');

/**
 * 피드를 분야 → 주제로 묶는다.
 * @returns {{domain: string, feeds: object[], topics: {topic: string|null, category: string, feeds: object[]}[]}[]}
 *   topic이 null인 묶음은 주제 없이 분야 바로 아래에 놓이는 피드.
 */
export function groupFeedsByDomain(feeds) {
  const domains = new Map();
  for (const feed of feeds || []) {
    const { domain, topic } = splitCategory(feed.category);
    if (!domains.has(domain)) domains.set(domain, new Map());
    const topics = domains.get(domain);
    const key = topic ?? '';
    if (!topics.has(key)) topics.set(key, { topic, category: feed.category || '일반', feeds: [] });
    topics.get(key).feeds.push(feed);
  }
  return [...domains.keys()].sort(byOrder(DOMAIN_ORDER)).map((domain) => {
    const topicMap = domains.get(domain);
    const topics = [...topicMap.values()].sort((a, b) => {
      if (a.topic === null) return -1;
      if (b.topic === null) return 1;
      return byOrder(TOPIC_ORDER[domain])(a.topic, b.topic);
    });
    return { domain, topics, feeds: topics.flatMap((t) => t.feeds) };
  });
}

/** 카테고리 이름 목록을 분야·주제 순서대로 정렬 */
export function sortCategories(categories) {
  const order = new Map();
  groupFeedsByDomain([...new Set(categories)].map((category) => ({ category }))).forEach((d) =>
    d.topics.forEach((t) => order.set(t.category, order.size))
  );
  return [...new Set(categories)].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
}
