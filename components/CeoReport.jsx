'use client';

/**
 * CEO Report 화면 — 매일 07:30 Claude 예약 작업이 구글 시트 "CEO 보고" 탭에 기록한 선정 기사를 보여준다.
 * 데이터: GET /api/admin/ceo-report (백엔드가 Apps Script로 시트를 읽어 10분 캐시)
 */

function formatDateLabel(date) {
  const [y, m, d] = date.split('-').map(Number);
  const day = ['일', '월', '화', '수', '목', '금', '토'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}/${d} (${day})`;
}

function ReportItem({ item }) {
  return (
    <article className="rounded-lg border border-(--color-rule) bg-(--color-paper-raised) px-4 py-4">
      <div className="flex items-start gap-3">
        <span className="shrink-0 font-(family-name:--font-display) text-2xl font-bold leading-none text-(--color-stamp-red) w-6 text-center">
          {item.rank || '–'}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
            {item.category && (
              <span className="rounded border border-(--color-wire-blue)/40 bg-(--color-wire-blue)/10 px-1.5 py-0.5 text-[11px] font-medium text-(--color-wire-blue)">
                {item.category}
              </span>
            )}
            <span
              className={[
                'rounded border px-1.5 py-0.5 text-[11px]',
                item.verified
                  ? 'border-(--color-ink)/20 text-(--color-ink-soft)'
                  : 'border-(--color-signal-amber)/50 bg-(--color-signal-amber)/10 text-(--color-signal-amber)',
              ].join(' ')}
              title={item.verified ? '기사 본문을 읽고 정리함' : '본문을 읽지 못해 제목·검색 결과 기준으로 정리함'}
            >
              {item.verified ? '원문 확인' : '원문 미확인'}
            </span>
            {item.source && <span className="text-xs text-(--color-ink-faint)">{item.source}</span>}
          </div>

          {item.link ? (
            <a
              href={item.link}
              target="_blank"
              rel="noopener noreferrer"
              className="font-(family-name:--font-display) text-[17px] font-semibold leading-snug text-(--color-ink) hover:text-(--color-wire-blue) hover:underline"
            >
              {item.title}
            </a>
          ) : (
            <p className="font-(family-name:--font-display) text-[17px] font-semibold leading-snug">{item.title}</p>
          )}

          {item.summary && <p className="mt-2 text-sm leading-relaxed text-(--color-ink)">{item.summary}</p>}
          {item.reason && (
            <p className="mt-2 text-sm leading-relaxed text-(--color-ink-soft)">
              <span className="font-semibold text-(--color-ink)">선정 이유 </span>
              {item.reason}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}

export default function CeoReport({ reports, spreadsheetUrl, selectedDate, onSelectDate, loading, error, onRefresh }) {
  const current = reports.find((r) => r.date === selectedDate) || reports[0];

  return (
    <div className="px-4 sm:px-6 py-5 space-y-4 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-(--color-ink-soft)">
          매일 07:30, 전날 수집 기사 중 CEO에게 보고할 만한 기사를 Claude가 원문을 읽고 골랐습니다.
        </p>
        <div className="flex shrink-0 gap-2">
          {spreadsheetUrl && (
            <a
              href={spreadsheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded border border-(--color-rule) px-3 py-1 text-xs font-medium text-(--color-ink) hover:border-(--color-wire-blue) hover:text-(--color-wire-blue) transition-colors"
            >
              시트 열기
            </a>
          )}
          <button
            onClick={onRefresh}
            disabled={loading}
            className="rounded border border-(--color-rule) px-3 py-1 text-xs font-medium text-(--color-ink) hover:border-(--color-wire-blue) hover:text-(--color-wire-blue) transition-colors cursor-pointer disabled:opacity-50"
          >
            새로고침
          </button>
        </div>
      </div>

      {reports.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
          {reports.map((r) => (
            <button
              key={r.date}
              onClick={() => onSelectDate(r.date)}
              className={[
                'shrink-0 rounded-full border px-3 py-1 text-xs cursor-pointer transition-colors',
                r.date === current?.date
                  ? 'border-(--color-ink) bg-(--color-ink) text-(--color-paper) font-semibold'
                  : 'border-(--color-rule) text-(--color-ink-soft) hover:border-(--color-ink)/40',
              ].join(' ')}
            >
              {formatDateLabel(r.date)}
            </button>
          ))}
        </div>
      )}

      {loading && reports.length === 0 && (
        <p className="text-sm text-(--color-ink-soft) py-10 text-center">불러오는 중…</p>
      )}

      {!loading && error && (
        <div className="rounded border border-(--color-stamp-red)/40 bg-(--color-stamp-red)/5 px-4 py-3">
          <p className="text-sm text-(--color-stamp-red)">{error}</p>
          <button onClick={onRefresh} className="mt-2 text-xs underline text-(--color-stamp-red) cursor-pointer">
            다시 시도
          </button>
        </div>
      )}

      {!loading && !error && reports.length === 0 && (
        <p className="text-sm text-(--color-ink-soft) py-10 text-center">아직 기록된 CEO 보고가 없습니다.</p>
      )}

      {current && (
        <div className="space-y-3">
          {current.items.map((item, i) => (
            <ReportItem key={`${current.date}-${item.articleId || i}`} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
