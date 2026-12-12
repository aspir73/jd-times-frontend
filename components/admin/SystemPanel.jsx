'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { getSystemStatus } from '@/lib/api';
import { buttonClass, formatRelative } from './adminUtils';

const REFRESH_MS = 30_000;

const LEVEL = {
  ok: { label: '정상', color: '#3f7d5a', soft: 'rgba(63,125,90,0.12)' },
  warn: { label: '주의', color: 'var(--color-signal-amber)', soft: 'rgba(201,138,43,0.14)' },
  down: { label: '문제', color: 'var(--color-stamp-red)', soft: 'rgba(166,61,51,0.12)' },
  unknown: { label: '확인 불가', color: 'var(--color-ink-faint)', soft: 'rgba(154,162,172,0.16)' },
};

const COMPONENTS = [
  { key: 'all', label: '전체' },
  { key: 'vercel', label: 'Vercel' },
  { key: 'worker', label: 'Worker' },
  { key: 'd1', label: 'D1' },
  { key: 'kv', label: 'KV' },
  { key: 'nas', label: 'NAS' },
  { key: 'google', label: '구글·언론사' },
];

// 구성도 배치 (컨테이너 대비 %, 중심 좌표)
const POS = {
  users: [9, 50],
  vercel: [28, 50],
  worker: [49, 50],
  d1: [71, 11],
  kv: [71, 35],
  nas: [71, 62],
  sheets: [71, 89],
  google: [90, 62],
};
const EDGES = [
  ['users', 'vercel', '요청'],
  ['vercel', 'worker', 'API'],
  ['worker', 'd1', 'SQL'],
  ['worker', 'kv', '캐시'],
  ['worker', 'nas', '수집·변환'],
  ['nas', 'google', 'RSS'],
  ['worker', 'sheets', '내보내기'],
];
const FLOW_ORDER = ['users', 'vercel', 'worker', 'd1', 'kv', 'nas', 'google', 'sheets'];

const worst = (a, b) => ({ ok: 0, unknown: 0, warn: 1, down: 2 })[b] > ({ ok: 0, unknown: 0, warn: 1, down: 2 })[a] ? b : a;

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

function NodeCard({ id, node, errorCount, selected, onSelect, className = '', style }) {
  const l = LEVEL[node.level];
  return (
    <button
      type="button"
      onClick={() => onSelect(id)}
      style={{ ...style, borderColor: selected ? l.color : undefined, boxShadow: selected ? `0 0 0 2px ${l.soft}` : undefined }}
      className={`text-left rounded-lg border border-(--color-rule) bg-(--color-paper-raised) px-3 py-2 transition hover:shadow-sm cursor-pointer ${className}`}
    >
      <div className="flex items-center gap-1.5">
        <Dot level={node.level} pulse />
        <span className="text-[13px] font-semibold truncate">{node.label}</span>
        {errorCount > 0 && (
          <span className="ml-auto rounded-full bg-(--color-stamp-red) px-1.5 text-[10px] font-semibold text-white">{errorCount}</span>
        )}
      </div>
      <p className="text-[10px] text-(--color-ink-faint) truncate">{node.sub}</p>
      <dl className="mt-1 space-y-px">
        {node.metrics.slice(0, 3).map(([k, v]) => (
          <div key={k} className="flex justify-between gap-2 text-[10px] leading-tight">
            <dt className="text-(--color-ink-faint) shrink-0">{k}</dt>
            <dd className="font-(family-name:--font-mono) text-(--color-ink-soft) truncate">{v}</dd>
          </div>
        ))}
      </dl>
      {node.level !== 'ok' && (
        <p className="mt-1 text-[10px] font-medium" style={{ color: l.color }}>
          {l.label}
          {node.note ? ` · ${node.note}` : ''}
        </p>
      )}
    </button>
  );
}

function Diagram({ nodes, errorCounts, selected, onSelect }) {
  const edgeLevel = (a, b) => worst(nodes[a].level, nodes[b].level);
  return (
    <>
      {/* 넓은 화면: 구성도 */}
      <div className="hidden lg:block relative w-full rounded-xl border border-(--color-rule) bg-(--color-paper-raised)/60 overflow-hidden" style={{ height: 580 }}>
        <style>{`@keyframes jdt-flow{to{stroke-dashoffset:-12}}.jdt-edge-ok{animation:jdt-flow 1.2s linear infinite}`}</style>
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {EDGES.map(([a, b]) => {
            const lv = edgeLevel(a, b);
            const [x1, y1] = POS[a];
            const [x2, y2] = POS[b];
            const mid = (x1 + x2) / 2;
            return (
              <path
                key={`${a}-${b}`}
                d={`M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`}
                fill="none"
                stroke={LEVEL[lv].color}
                strokeWidth="2"
                strokeDasharray={lv === 'down' ? '2 6' : '6 6'}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                opacity={lv === 'unknown' ? 0.45 : 0.85}
                className={lv === 'ok' ? 'jdt-edge-ok' : ''}
              />
            );
          })}
        </svg>
        {EDGES.map(([a, b, label]) => {
          const mx = (POS[a][0] + POS[b][0]) / 2;
          const my = (POS[a][1] + POS[b][1]) / 2;
          return (
            <span
              key={`l-${a}-${b}`}
              className="absolute -translate-x-1/2 -translate-y-1/2 rounded bg-(--color-paper) px-1 text-[9px] text-(--color-ink-faint)"
              style={{ left: `${mx}%`, top: `${my}%` }}
            >
              {label}
            </span>
          );
        })}
        {Object.keys(POS).map((id) => (
          <NodeCard
            key={id}
            id={id}
            node={nodes[id]}
            errorCount={errorCounts[id] || 0}
            selected={selected === id}
            onSelect={onSelect}
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${POS[id][0]}%`, top: `${POS[id][1]}%`, width: '16%', minWidth: 150 }}
          />
        ))}
      </div>
      {/* 좁은 화면: 흐름 순서대로 카드 */}
      <div className="lg:hidden">
        <p className="mb-2 text-[11px] text-(--color-ink-faint)">사용자 → Vercel → Worker → D1·KV / NAS → 구글 · 시트</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {FLOW_ORDER.map((id) => (
            <NodeCard key={id} id={id} node={nodes[id]} errorCount={errorCounts[id] || 0} selected={selected === id} onSelect={onSelect} />
          ))}
        </div>
      </div>
    </>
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
    const id = setInterval(() => load(), REFRESH_MS);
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
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> 30초 자동
          </label>
          <button onClick={refresh} disabled={busy} className={buttonClass}>
            {busy ? '확인 중…' : '지금 새로고침'}
          </button>
        </div>
      </div>
      {error && <p className="text-xs text-(--color-stamp-red)">갱신 실패: {error} (이전 값을 표시 중)</p>}

      <section>
        <h2 className="mb-2 text-sm font-semibold">시스템 구성도</h2>
        <Diagram nodes={data.nodes} errorCounts={data.errorCounts} selected={selected} onSelect={onSelect} />
        {sel && (
          <p className="mt-2 text-[11px] text-(--color-ink-soft)">
            <Pill level={sel.level} /> <span className="font-semibold">{sel.label}</span> 선택됨 — 아래 에러 현황이 이 구성으로 필터됩니다.
          </p>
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
