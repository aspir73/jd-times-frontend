'use client';

import { useState } from 'react';

/**
 * Top 10 전략 인사이트 화면 (2026-12-07, 예전 "CEO Report").
 * 하루 3번(07:00·12:00·16:30) Today 대시보드 예약 작업이 그 회차 "꼭 볼 기사 Top 10"을 그대로 가져와
 * 기사별 3줄 개조식 요약 + 삼성전자 관점의 전략적 시사점을 구글 시트 "CEO 보고" 탭에 쓴다
 * (분류 열 = '회차 HH:mm', 순위 = Top 10 순위). 분류로 묶지 않고 Top 10 순위대로 보여준다.
 * 12/7 이전의 옛 CEO 보고 행(분류 열이 기사 분류)은 '이전 CEO 보고' 탭 하나로 순위순 표시.
 * 데이터: GET /api/admin/ceo-report (백엔드가 Apps Script로 시트를 읽어 10분 캐시)
 */

const RUN_PREFIX = /^회차\s*(\d{1,2}):(\d{2})/;
const LEGACY_KEY = 'legacy';

/** 실제 생성 시각 → 회차 이름 (예약 작업은 몇 분 늦게 시작한다) */
function slotLabel(h, m) {
  const minutes = h * 60 + m;
  if (minutes < 10 * 60) return '07:00';
  if (minutes < 14 * 60) return '12:00';
  return '16:30';
}

/** 한 날짜의 행을 회차별로 나눈다 → [{ key, label, time, items }] (시간순, 옛 보고는 맨 앞) */
function splitRuns(items) {
  const runs = new Map();
  for (const item of items) {
    const m = String(item.category || '').match(RUN_PREFIX);
    const key = m ? `${m[1].padStart(2, '0')}:${m[2]}` : LEGACY_KEY;
    if (!runs.has(key)) {
      runs.set(key, {
        key,
        label: m ? `${slotLabel(Number(m[1]), Number(m[2]))} 회차` : '이전 CEO 보고',
        time: m ? key : '',
        items: [],
      });
    }
    runs.get(key).items.push(item);
  }
  return [...runs.values()]
    .sort((a, b) => (a.key === LEGACY_KEY ? -1 : b.key === LEGACY_KEY ? 1 : a.key.localeCompare(b.key)))
    .map((r) => ({ ...r, items: [...r.items].sort((a, b) => (a.rank || 99) - (b.rank || 99)) }));
}

function formatDateLabel(date) {
  const [y, m, d] = date.split('-').map(Number);
  const day = ['일', '월', '화', '수', '목', '금', '토'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}/${d} (${day})`;
}

/** 시트 H열: '전략적 시사점: …' (옛 행은 '벤치마킹 포인트: …' 또는 말머리 없는 선정 이유) */
function ReasonLine({ text }) {
  const m = text.match(/^(전략적 시사점|벤치마킹 포인트)\s*[:：]\s*/);
  const label = m ? m[1] : '선정 이유';
  const body = m ? text.slice(m[0].length) : text;
  return (
    <div className="mt-3 rounded-md border-l-2 border-(--color-wire-blue) bg-(--color-wire-blue)/5 px-3 py-2">
      <p className="text-[11px] font-semibold text-(--color-wire-blue) mb-0.5">{label}</p>
      <p className="text-sm leading-relaxed text-(--color-ink)">{body}</p>
    </div>
  );
}

function InsightItem({ item }) {
  return (
    <article className="rounded-lg border border-(--color-rule) bg-(--color-paper-raised) px-4 py-4">
      <div className="flex items-start gap-3">
        <span className="shrink-0 font-(family-name:--font-display) text-2xl font-bold leading-none text-(--color-stamp-red) w-6 text-center">
          {item.rank || '–'}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
            {!item.verified && (
              <span
                className="rounded border border-(--color-signal-amber)/50 bg-(--color-signal-amber)/10 px-1.5 py-0.5 text-[11px] text-(--color-signal-amber)"
                title="본문을 읽지 못해 제목·다른 보도 기준으로 정리함"
              >
                원문 미확인
              </span>
            )}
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

          {/* 핵심 내용: 셀 안 줄바꿈으로 나눈 3줄 이내 개조식 → 줄마다 점으로 */}
          {item.summary && (
            <ul className="mt-2 space-y-0.5 text-sm leading-relaxed text-(--color-ink)">
              {item.summary
                .split('\n')
                .map((line) => line.replace(/^[\s·•\-–]+/, '').trim())
                .filter(Boolean)
                .map((line, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="text-(--color-ink-faint)">·</span>
                    <span>{line}</span>
                  </li>
                ))}
            </ul>
          )}
          {item.reason && <ReasonLine text={item.reason} />}
        </div>
      </div>
    </article>
  );
}

const pill = (active) =>
  [
    'shrink-0 rounded-full border px-3 py-1 text-xs cursor-pointer transition-colors',
    active
      ? 'border-(--color-ink) bg-(--color-ink) text-(--color-paper) font-semibold'
      : 'border-(--color-rule) text-(--color-ink-soft) hover:border-(--color-ink)/40',
  ].join(' ');

export default function CeoReport({ reports, selectedDate, onSelectDate, loading, error, onRefresh }) {
  const current = reports.find((r) => r.date === selectedDate) || reports[0];
  const runs = current ? splitRuns(current.items) : [];
  // 선택한 회차는 날짜별로 기억하고, 없으면 그 날의 가장 최근 회차
  const [runByDate, setRunByDate] = useState({});
  const run = runs.find((r) => r.key === runByDate[current?.date]) || runs[runs.length - 1];

  return (
    <div className="px-4 sm:px-6 py-5 space-y-4 max-w-3xl">
      <p className="text-sm text-(--color-ink-soft)">
        하루 3번(07:00·12:00·16:30) 꼭 볼 기사 Top 10을 순위대로 3줄 요약하고, 삼성전자 관점의 전략적 시사점을 정리합니다.
      </p>

      {reports.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
          {reports.map((r) => (
            <button key={r.date} onClick={() => onSelectDate(r.date)} className={pill(r.date === current?.date)}>
              {formatDateLabel(r.date)}
            </button>
          ))}
        </div>
      )}

      {runs.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1">
          {runs.map((r) => (
            <button
              key={r.key}
              onClick={() => setRunByDate((prev) => ({ ...prev, [current.date]: r.key }))}
              className={[
                'shrink-0 rounded border px-2.5 py-1 text-xs cursor-pointer transition-colors',
                r.key === run?.key
                  ? 'border-(--color-wire-blue) bg-(--color-wire-blue)/10 text-(--color-wire-blue) font-semibold'
                  : 'border-(--color-rule) text-(--color-ink-soft) hover:border-(--color-ink)/40',
              ].join(' ')}
              title={r.time ? `${r.time} 생성` : undefined}
            >
              {r.label}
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
        <p className="text-sm text-(--color-ink-soft) py-10 text-center">아직 기록된 인사이트가 없습니다.</p>
      )}

      {run && (
        <div className="space-y-3">
          <p className="font-(family-name:--font-mono) text-[11px] text-(--color-ink-faint)">
            {run.label}
            {run.time && ` · ${run.time} 생성`} · {run.items.length}건
          </p>
          {run.items.map((item, i) => (
            <InsightItem key={`${current.date}-${run.key}-${item.articleId || i}`} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
