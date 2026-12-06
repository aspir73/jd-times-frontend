'use client';

/**
 * CEO Report 화면 — 매일 07:00 Claude 예약 작업이 구글 시트 "CEO 보고" 탭에 기록한 선정 기사를 보여준다.
 * 데이터: GET /api/admin/ceo-report (백엔드가 Apps Script로 시트를 읽어 10분 캐시)
 */

// CEO 선정 작업이 쓰는 분류 순서 (이 순서대로 섹션을 보여주고, 목록에 없는 분류는 뒤에 붙인다)
const CATEGORY_ORDER = [
  // 2026-12-07부터 쓰는 7개 분류 (사용자 지정 순서: 홈AI → 삼성 → LG → 보안 → 빅테크 → 업계)
  '스마트홈·홈AI',
  '삼성전자',
  'LG전자',
  'AI·암호 보안',
  '보안사고·정책',
  '빅테크·클라우드·AI',
  '반도체·투자·업계 동향',
  // 12/6 이전 보고분 (시트의 지난 행은 예전 분류 이름 그대로 둔다)
  'AI 보안',
  '보안사고',
  '정책·규제',
  '삼성 보안',
  '삼성전자 사업·전략', // 2026-12-05 신설
  'LG전자 스마트홈·IoT·HVAC',
  '스마트홈·IoT',
  '클라우드·AI 플랫폼', // 12/4 이전 보고분
  '업계 동향',
];

/** 한 날짜의 기사들을 분류별로 묶기 (분류 안에서는 순위순) */
function groupByCategory(items) {
  const groups = new Map();
  for (const item of items) {
    const key = item.category || '기타';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  const rank = (c) => {
    const i = CATEGORY_ORDER.indexOf(c);
    return i === -1 ? CATEGORY_ORDER.length : i;
  };
  return [...groups.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]))
    .map(([category, list]) => [category, [...list].sort((a, b) => (a.rank || 99) - (b.rank || 99))]);
}

function formatDateLabel(date) {
  const [y, m, d] = date.split('-').map(Number);
  const day = ['일', '월', '화', '수', '목', '금', '토'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}/${d} (${day})`;
}

/**
 * 시트 H열. 2026-12-04부터는 '전략적 시사점: …' / '벤치마킹 포인트: …'로 시작하고,
 * 그 전 행은 말머리 없는 '선정 이유'다.
 */
function ReasonLine({ text }) {
  const m = text.match(/^(전략적 시사점|벤치마킹 포인트)\s*[:：]\s*/);
  const label = m ? m[1] : '선정 이유';
  const body = m ? text.slice(m[0].length) : text;
  return (
    <p className="mt-2 text-sm leading-relaxed text-(--color-ink-soft)">
      <span className="font-semibold text-(--color-ink)">{label} </span>
      {body}
    </p>
  );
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

          {/* 2026-12-06부터 핵심 내용은 줄바꿈으로 나눈 2줄 요약 → 줄바꿈을 그대로 보여준다 */}
          {item.summary && <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-(--color-ink)">{item.summary}</p>}
          {item.reason && <ReasonLine text={item.reason} />}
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
          매일 07:00, 전날 발행 기사 중 CEO에게 보고할 만한 기사를 Claude가 원문을 읽고 골랐습니다.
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
        <div className="space-y-6">
          {groupByCategory(current.items).map(([category, list]) => (
            <section key={category}>
              <h3 className="mb-2 flex items-baseline gap-2 border-b border-(--color-rule) pb-1">
                <span className="text-sm font-semibold text-(--color-wire-blue)">{category}</span>
                <span className="font-(family-name:--font-mono) text-[11px] text-(--color-ink-faint)">{list.length}건</span>
              </h3>
              <div className="space-y-3">
                {list.map((item, i) => (
                  <ReportItem key={`${current.date}-${item.articleId || i}`} item={item} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
