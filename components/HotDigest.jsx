'use client';

import ClusterCard from './ClusterCard';

function CategorySection({ category, clusters, onToggleRead, onToggleBookmark, onTogglePick }) {
  return (
    <section>
      <h3 className="font-(family-name:--font-sans) text-xs font-semibold uppercase tracking-wider text-(--color-ink-faint) mb-2">
        {category}
      </h3>
      <div className="space-y-3">
        {clusters.map((cluster) => (
          <ClusterCard
            key={cluster.clusterId}
            cluster={cluster}
            onToggleRead={onToggleRead}
            onToggleBookmark={onToggleBookmark}
            onTogglePick={onTogglePick}
          />
        ))}
      </div>
    </section>
  );
}

/**
 * 경영진 보고용 핫이슈 다이제스트 화면.
 * 주제(카테고리)별로 "가장 여러 매체가 같이 다룬" 기사를 뽑아 보여준다 — 여기서 ★로 스크랩하면
 * Today News에 그대로 담겨서 기존 "메시지로 복사" 보고 흐름을 그대로 이어 쓸 수 있다.
 */
export default function HotDigest({
  topics,
  loading,
  error,
  windowHours,
  onRefresh,
  onToggleRead,
  onToggleBookmark,
  onTogglePick,
}) {
  return (
    <div className="px-6 py-5 space-y-6 max-w-3xl">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-(--color-ink-soft)">
          최근 {windowHours}시간 내 기사 중, 주제별로 가장 여러 매체가 같이 다룬(=핫한) 기사를
          뽑았습니다. ★로 스크랩하면 Today News에 담깁니다.
        </p>
        <button
          onClick={onRefresh}
          className="shrink-0 rounded border border-(--color-rule) px-3 py-1 text-xs font-medium text-(--color-ink) hover:border-(--color-wire-blue) hover:text-(--color-wire-blue) transition-colors cursor-pointer"
        >
          새로고침
        </button>
      </div>

      {loading && (
        <p className="text-sm text-(--color-ink-soft) py-10 text-center">분석 중…</p>
      )}

      {!loading && error && (
        <div className="rounded border border-(--color-stamp-red)/40 bg-(--color-stamp-red)/5 px-4 py-3">
          <p className="text-sm text-(--color-stamp-red)">{error}</p>
          <button
            onClick={onRefresh}
            className="mt-2 text-xs underline text-(--color-stamp-red) cursor-pointer"
          >
            다시 시도
          </button>
        </div>
      )}

      {!loading && !error && topics.length === 0 && (
        <p className="text-sm text-(--color-ink-soft) py-10 text-center">
          최근 {windowHours}시간 내 기사가 없습니다.
        </p>
      )}

      {!loading &&
        !error &&
        topics.map(({ category, clusters }) => (
          <CategorySection
            key={category}
            category={category}
            clusters={clusters}
            onToggleRead={onToggleRead}
            onToggleBookmark={onToggleBookmark}
            onTogglePick={onTogglePick}
          />
        ))}
    </div>
  );
}
