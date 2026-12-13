'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { getSystemStatus } from '@/lib/api';
import { buttonClass, formatRelative } from './adminUtils';
import FlowDiagram, { LEVEL } from './FlowDiagram';

const REFRESH_MS = 60_000; // 화면이 보일 때만 갱신 (서버의 DB 읽기 한도 보호)

const COMPONENTS = [
  { key: 'all', label: '전체' },
  { key: 'vercel', label: 'Vercel' },
  { key: 'worker', label: 'Worker' },
  { key: 'd1', label: 'D1' },
  { key: 'kv', label: 'KV' },
  { key: 'nas', label: 'NAS' },
  { key: 'google', label: '구글·언론사' },
];

function Dot({ level, pulse }) {
  const c = LEVEL[level]?.color;
  return (
    <span className="relative inline-flex h-2.5 w-2.5 shrink-0">
      {pulse && level === 'ok' && <span className="absolute inset-0 rounded-full opacity-50 animate-ping" style={{ background: c }} />}
      <span className="relative h-2.5 w-2.5 rounded-full" style={{ background: c }} />
    </span>
  );
}

function Pill({ level, children }) {
  const l = LEVEL[level];
  return (
    <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ color: l.color, background: l.soft }}>
      {children ?? l.label}
    </span>
  );
}

function formatAmount(r, v) {
  if (v == null) return '—';
  if (r.unit === 'bytes') return `${(v / 1048576).toFixed(1)}MB`;
  return `${Number(v).toLocaleString('ko-KR')}${r.unit}`;
}

function Gauge({ r }) {
  const l = LEVEL[r.level];
  const width = r.percent == null ? 0 : Math.min(100, r.percent);
  return (
    <div className="rounded-lg border border-(--color-rule) bg-(--color-paper-raised) px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-semibold truncate">{r.label}</p>
        {r.percent == null ? <Pill level="unknown">미실측</Pill> : <Pill level={r.level}>{r.percent}%</Pill>}
      </div>
      <div className="relative mt-2 h-2.5 rounded-full bg-(--color-ink)/8 overflow-hidden" style={{ background: 'rgba(28,35,46,0.08)' }}>
        {r.percent != null && <div className="h-full rounded-full transition-all" style={{ width: `${width}%`, background: l.color }} />}
        <span className="absolute top-0 h-full w-px bg-(--color-ink)/30" style={{ left: '70%' }} />
        <span className="absolute top-0 h-full w-px bg-(--color-ink)/30" style={{ left: '90%' }} />
      </div>
      <p className="mt-1.5 text-[11px] font-(family-name:--font-mono) text-(--color-ink-soft)">
        {formatAmount(r, r.used)} <span className="text-(--color-ink-faint)">/ {formatAmount(r, r.limit)}</span>
        {!r.measured && r.percent != null && <span className="ml-1 text-(--color-ink-faint)">· 추정</span>}
      </p>
      {r.note && <p className="mt-0.5 text-[10px] text-(--color-ink-faint)">{r.note}</p>}
    </div>
  );
}

function HourlyChart({ hourly }) {
  const max = Math.max(1, ...hourly.map((h) => h.saved));
  return (
    <div className="rounded-lg border border-(--color-rule) bg-(--color-paper-raised) px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-sm font-semibold whitespace-nowrap">최근 24시간 수집 현황</p>
        <p className="text-[11px] text-(--color-ink-faint)">
          <span className="inline-block h-2 w-2 rounded-sm align-middle" style={{ background: '#3f7d5a' }} /> 원문 변환 완료{' '}
          <span className="ml-2 inline-block h-2 w-2 rounded-sm align-middle bg-(--color-signal-amber)" /> 변환 대기{' '}
          <span className="ml-2 inline-block h-2 w-2 rounded-sm align-middle bg-(--color-ink-faint)/60" /> 구글 외 원문
        </p>
      </div>
      <div className="mt-3 flex items-end gap-[3px]" style={{ height: 96 }}>
        {hourly.map((h, i) => {
          const pending = Math.max(0, h.google - h.decoded);
          const direct = Math.max(0, h.saved - h.google);
          const px = (n) => `${(n / max) * 100}%`;
          return (
            <div key={i} className="group relative flex-1 h-full flex flex-col justify-end" title={`${h.hourKst}시 · 저장 ${h.saved} (변환 ${h.decoded}, 대기 ${pending})`}>
              {h.saved === 0 ? (
                <div className="w-full rounded-sm" style={{ height: 3, background: 'var(--color-stamp-red)', opacity: 0.5 }} />
              ) : (
                <>
                  <div style={{ height: px(pending), background: 'var(--color-signal-amber)' }} />
                  <div style={{ height: px(h.decoded), background: '#3f7d5a' }} />
                  <div style={{ height: px(direct), background: 'rgba(154,162,172,0.6)' }} />
                </>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-[3px] text-[9px] text-(--color-ink-faint) font-(family-name:--font-mono)">
        {hourly.map((h, i) => (
          <span key={i} className="flex-1 text-center">
            {i % 3 === 0 ? h.hourKst : ''}
          </span>
        ))}
      </div>
      <p className="mt-1 text-[10px] text-(--color-ink-faint)">시(KST) 기준 · 빨간 줄은 저장된 기사가 한 건도 없는 시간 (정상 일정상 쉬는 시간일 수 있음)</p>
    </div>
  );
}

function ErrorList({ errors, filter, onFilter, counts, total }) {
  const rows = errors.filter((e) => e.level !== 'ok' && (filter === 'all' || e.component === filter));
  const compLabel = Object.fromEntries(COMPONENTS.map((c) => [c.key, c.label]));
  return (
    <div className="rounded-lg border border-(--color-rule) bg-(--color-paper-raised)">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-(--color-rule) px-3 py-2">
        <p className="mr-2 text-sm font-semibold">에러 현황</p>
        {COMPONENTS.map((c) => {
          const n = c.key === 'all' ? total : counts[c.key] || 0;
          const on = filter === c.key;
          return (
            <button
              key={c.key}
              onClick={() => onFilter(c.key)}
              className={`rounded-full border px-2.5 py-0.5 text-[11px] cursor-pointer ${on ? 'border-(--color-ink) bg-(--color-ink) text-(--color-paper)' : 'border-(--color-rule) text-(--color-ink-soft) hover:bg-(--color-ink)/5'}`}
            >
              {c.label}
              <span className={`ml-1 font-semibold ${!on && n > 0 ? 'text-(--color-stamp-red)' : ''}`}>{n}</span>
            </button>
          );
        })}
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-(--color-ink-soft)">
          <span style={{ color: LEVEL.ok.color }}>✓</span> 현재 확인된 에러가 없습니다
        </p>
      ) : (
        <ul className="divide-y divide-(--color-rule) max-h-[420px] overflow-y-auto">
          {rows.map((e, i) => (
            <li key={i} className="flex gap-2.5 px-3 py-2">
              <span className="mt-1"><Dot level={e.level} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] leading-snug break-words">{e.title}</p>
                {e.detail && <p className="text-[11px] text-(--color-ink-faint) break-words font-(family-name:--font-mono)">{e.detail}</p>}
              </div>
              <div className="shrink-0 text-right">
                <p className="text-[10px] font-medium text-(--color-ink-soft)">{compLabel[e.component] || e.component}</p>
                {e.at && <p className="text-[10px] text-(--color-ink-faint)">{formatRelative(e.at)}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function SystemPanel() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [auto, setAuto] = useState(true);
  const [selected, setSelected] = useState('worker');
  const [filter, setFilter] = useState('all');

  const [nowMs, setNowMs] = useState(() => Date.now());

  const load = useCallback(
    (force = false) =>
      getSystemStatus({ force })
        .then((res) => {
          setData(res);
          setError('');
        })
        .catch((err) => setError(err.message)),
    []
  );

  useEffect(() => {
    const first = setTimeout(() => load(), 0);
    return () => clearTimeout(first);
  }, [load]);

  useEffect(() => {
    if (!auto) return undefined;
    const tick = () => {
      if (!document.hidden) load();
    };
    const id = setInterval(tick, REFRESH_MS);
    return () => clearInterval(id);
  }, [auto, load]);

  // "N초 전" 표시를 갱신
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);

  const refresh = async () => {
    setBusy(true);
    await load(true);
    setBusy(false);
  };

  const onSelect = (id) => {
    setSelected(id);
    setFilter(['vercel', 'worker', 'd1', 'kv', 'nas', 'google'].includes(id) ? id : 'all');
  };

  const total = useMemo(() => (data ? Object.values(data.errorCounts).reduce((a, b) => a + b, 0) : 0), [data]);
  const ageSec = data ? Math.max(0, Math.round((nowMs - data.generatedAt) / 1000)) : 0;

  if (!data) {
    return <p className="py-16 text-center text-sm text-(--color-ink-soft)">{error || '시스템 상태를 불러오는 중…'}</p>;
  }

  const overall = LEVEL[data.overall];
  const banner = { ok: '모든 시스템이 정상입니다', warn: '주의가 필요한 항목이 있습니다', down: '문제가 있는 구성이 있습니다', unknown: '일부 상태를 확인하지 못했습니다' }[data.overall];
  const risky = data.resources.filter((r) => r.level === 'warn' || r.level === 'down');
  const sel = data.nodes[selected];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-3 rounded-xl border px-4 py-3" style={{ borderColor: overall.color, background: overall.soft }}>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-sm font-semibold" style={{ color: overall.color }}><Dot level={data.overall} pulse />{banner}</p>
          <p className="text-[11px] text-(--color-ink-soft)">
            {risky.length > 0 ? `무료 한도 주의 ${risky.length}건 · ` : '무료 한도 여유 · '}에러 {total}건 · 정기 수집 {data.collect.ageMin == null ? '—' : `${data.collect.ageMin}분 전`} · 피드 {data.collect.feeds - data.collect.failing}/{data.collect.feeds} 정상
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-(--color-ink-soft)">
          <span>{ageSec}초 전 갱신</span>
          <label className="flex items-center gap-1 cursor-pointer select-none">
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> 1분 자동
          </label>
          <button onClick={refresh} disabled={busy} className={buttonClass}>
            {busy ? '확인 중…' : '지금 새로고침'}
          </button>
        </div>
      </div>
      {error && <p className="text-xs text-(--color-stamp-red)">갱신 실패: {error} (이전 값을 표시 중)</p>}

      <section>
        <h2 className="mb-2 text-sm font-semibold">시스템 구성도</h2>
        <FlowDiagram nodes={data.nodes} errorCounts={data.errorCounts} selected={selected} onSelect={onSelect} />
        {sel && (
          <div className="mt-2 text-[11px] text-(--color-ink-soft)">
            <p>
              <Pill level={sel.level} /> <span className="font-semibold">{sel.label}</span>
              {sel.note ? ` · ${sel.note}` : ''} — 칸을 누르면 상세 값과 에러 현황이 바뀝니다.
            </p>
            {sel.metrics.length > 0 && (
              <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
                {sel.metrics.map(([k, v]) => (
                  <div key={k} className="flex gap-1.5">
                    <dt className="text-(--color-ink-faint)">{k}</dt>
                    <dd className="font-(family-name:--font-mono) break-all">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        )}
      </section>

      <section>
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold">무료 한도 사용 현황</h2>
          <p className="text-[11px] text-(--color-ink-faint)">70% 주의 · 90% 위험 (눈금)</p>
        </div>
        {!data.usage.measured && (
          <div className="mb-2 rounded-lg border border-(--color-signal-amber)/50 bg-(--color-signal-amber)/10 px-3 py-2 text-[11px] text-(--color-ink-soft)">
            <b>KV·D1 읽기·요청 수는 아직 실측하지 못합니다.</b> Cloudflare 분석 읽기 권한의 API 토큰(CF_API_TOKEN)과 계정 ID(CF_ACCOUNT_ID)를 Worker 비밀값으로 등록하면 오늘(UTC) 사용량이 정확히 표시됩니다.
            {data.usage.reason && data.usage.reason !== 'NOT_CONFIGURED' && <span className="text-(--color-stamp-red)"> (조회 실패: {data.usage.reason})</span>}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {data.resources.map((r) => (
            <Gauge key={r.key} r={r} />
          ))}
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <HourlyChart hourly={data.hourly} />
        <ErrorList errors={data.errors} filter={filter} onFilter={setFilter} counts={data.errorCounts} total={total} />
      </section>
    </div>
  );
}
