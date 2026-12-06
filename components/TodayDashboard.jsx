'use client';

/**
 * Today News 대시보드 — Today News 화면 맨 위.
 * 데이터: GET /api/admin/today-dashboard (구글 시트 "Today 대시보드" 탭의 가장 최근 회차).
 * 하루 3번(07:30·12:00·16:30 KST) Claude 예약 작업이 지난 12시간 수집 기사로 만든다.
 * 만드는 순서는 ③ 주요 뉴스 → ② 오늘의 뉴스(③에서 Top10) → ① 뉴스 요약(②를 5줄 이내로)이고, 보여 주는 순서는 ①②③.
 * 화면 제목(2026-12-06 사용자 선택 A안): ① 핵심 브리핑 · ② 꼭 볼 기사 Top 10 · ③ 분야별 뉴스(Top 10 기사엔 표시).
 * 시트 '섹션' 값('요약'·'오늘의 뉴스'·'주요 뉴스')은 내부 키라 그대로 둔다.
 */
import { safeHref } from '@/lib/safeLink';

// 주요 뉴스 분류 순서 (사용자 지정, 2026-12-06)
const CATEGORY_ORDER = [
  '스마트홈·홈AI',
  '삼성전자',
  'LG전자',
  'AI·암호 보안',
  '보안사고·정책',
  '빅테크·클라우드·AI',
  '반도체·투자·업계 동향',
];

function groupSections(items) {
  const groups = new Map(CATEGORY_ORDER.map((c) => [c, []]));
  for (const item of items) {
    const key = item.category || '기타';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups.entries()].filter(([, list]) => list.length > 0);
}

/** '2026-12-07 07:30' → '12/7 07:30' */
function shortDateTime(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}:\d{2})/.exec(value || '');
  return m ? `${Number(m[2])}/${Number(m[3])} ${m[4]}` : value || '';
}

function Meta({ source, publishedAt }) {
  const parts = [source, shortDateTime(publishedAt)].filter(Boolean);
  if (!parts.length) return null;
  return <p className="mt-1 text-xs text-(--color-ink-faint)">{parts.join(' · ')}</p>;
}

function ArticleTitle({ item, className }) {
  const href = safeHref(item.link);
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`${className} text-(--color-ink) hover:text-(--color-wire-blue) hover:underline`}
    >
      {item.title}
    </a>
  ) : (
    <p className={`${className} text-(--color-ink)`}>{item.title}</p>
  );
}

/** 오늘의 뉴스(Top 10)에 나온 기사인지 — 분야별 뉴스에서 'Top 10' 표시용 (기사ID, 없으면 링크·제목으로) */
function topKey(item) {
  return item.articleId || item.link || item.title;
}

function SectionHeading({ title, note }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline gap-x-2 gap-y-1 border-b border-(--color-rule) pb-1.5">
      <h2 className="font-(family-name:--font-display) text-lg font-bold text-(--color-ink)">{title}</h2>
      {note && <span className="text-xs text-(--color-ink-faint)">{note}</span>}
    </div>
  );
}

export default function TodayDashboard({ data, loading, error, onRefresh }) {
  const run = data?.run;
  const topKeys = new Set((run?.top || []).map(topKey).filter(Boolean));
  const asOf = run ? `${shortDateTime(run.generatedAt)} 기준 지난 12시간` : '';

  return (
    <section className="px-4 sm:px-6 pt-5 pb-2 max-w-3xl space-y-7" aria-label="Today News 대시보드">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-(--color-ink-soft)">
          {run
            ? `${shortDateTime(run.generatedAt)} 업데이트 · 하루 3번(07:30·12:00·16:30)`
            : '하루 3번(07:30·12:00·16:30) 지난 12시간 수집 기사로 만듭니다.'}
        </p>
        <button
          onClick={onRefresh}
          disabled={loading}
          className="rounded border border-(--color-rule) px-3 py-1 text-xs font-medium text-(--color-ink) hover:border-(--color-wire-blue) hover:text-(--color-wire-blue) transition-colors cursor-pointer disabled:opacity-50"
        >
          새로고침
        </button>
      </div>

      {loading && !run && <p className="text-sm text-(--color-ink-soft) py-6 text-center">대시보드 불러오는 중…</p>}

      {!loading && error && (
        <div className="rounded border border-(--color-stamp-red)/40 bg-(--color-stamp-red)/5 px-4 py-3 text-sm text-(--color-stamp-red)">
          {error}
        </div>
      )}

      {!loading && !error && !run && (
        <p className="rounded border border-dashed border-(--color-rule) px-4 py-5 text-sm text-(--color-ink-soft) text-center">
          아직 만들어진 대시보드가 없습니다. 다음 생성 시각(07:30·12:00·16:30)에 채워집니다.
        </p>
      )}

      {run && (
        <>
          {run.summary.length > 0 && (
            <div>
              <SectionHeading title="핵심 브리핑" note={`지난 12시간 흐름 ${run.summary.length}줄`} />
              <ul className="space-y-1.5 rounded-lg border border-(--color-rule) bg-(--color-paper-raised) px-4 py-3.5">
                {run.summary.map((line, i) => (
                  <li key={i} className="flex gap-2 text-[15px] leading-relaxed text-(--color-ink)">
                    <span className="text-(--color-ink-faint)" aria-hidden>•</span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {run.top.length > 0 && (
            <div>
              <SectionHeading title={`꼭 볼 기사 Top ${run.top.length}`} note={asOf} />
              <ol className="space-y-3">
                {run.top.map((item, i) => (
                  <li
                    key={item.articleId || i}
                    className="flex gap-3 rounded-lg border border-(--color-rule) bg-(--color-paper-raised) px-4 py-3.5"
                  >
                    <span className="shrink-0 w-6 text-center font-(family-name:--font-display) text-xl font-bold leading-none text-(--color-stamp-red)">
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <ArticleTitle
                        item={item}
                        className="font-(family-name:--font-display) text-[16px] font-semibold leading-snug"
                      />
                      {item.summary && (
                        <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-(--color-ink-soft)">
                          {item.summary}
                        </p>
                      )}
                      <Meta source={item.source} publishedAt={item.publishedAt} />
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {run.sections.length > 0 && (
            <div>
              <SectionHeading title="분야별 뉴스" note={`${CATEGORY_ORDER.length}개 분야 · 분야별 최대 5건`} />
              <div className="space-y-5">
                {groupSections(run.sections).map(([category, list]) => (
                  <div key={category}>
                    <h3 className="mb-1.5 flex items-baseline gap-2">
                      <span className="text-sm font-semibold text-(--color-wire-blue)">{category}</span>
                      <span className="font-(family-name:--font-mono) text-[11px] text-(--color-ink-faint)">{list.length}건</span>
                    </h3>
                    <ul className="divide-y divide-(--color-rule) rounded-lg border border-(--color-rule) bg-(--color-paper-raised)">
                      {list.map((item, i) => (
                        <li key={item.articleId || i} className="px-4 py-2.5">
                          {topKeys.has(topKey(item)) && (
                            <span className="mr-1.5 inline-block rounded-sm border border-(--color-stamp-red)/50 px-1 align-[2px] font-(family-name:--font-mono) text-[10px] leading-4 text-(--color-stamp-red)">
                              Top 10
                            </span>
                          )}
                          <ArticleTitle item={item} className="text-[15px] font-medium leading-snug" />
                          {item.summary && <p className="mt-0.5 text-sm text-(--color-ink-soft)">{item.summary}</p>}
                          <Meta source={item.source} publishedAt={item.publishedAt} />
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <div className="border-t-2 border-(--color-ink)/80 pt-2">
        <p className="text-xs font-semibold text-(--color-ink-soft)">내 스크랩</p>
      </div>
    </section>
  );
}
