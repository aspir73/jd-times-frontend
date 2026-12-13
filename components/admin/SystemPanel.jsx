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
// 연결별 흐름. 제어(ctl: 요청·트리거)는 항상 왼쪽 → 오른쪽, 데이터(data)는 dirs 방향('fwd' 같은 방향 · 'back' 돌아옴)
const EDGES = [
  { a: 'users', b: 'vercel', ctl: '접속', data: '화면', dirs: ['back'] },
  { a: 'vercel', b: 'worker', ctl: 'API 요청', data: '기사 목록', dirs: ['back'] },
  { a: 'worker', b: 'd1', ctl: 'SQL 실행', data: '저장·조회', dirs: ['back', 'fwd'] },
  { a: 'worker', b: 'kv', ctl: '캐시 확인', data: '캐시·설정', dirs: ['back'] },
  { a: 'worker', b: 'nas', ctl: '수집 요청', data: '기사·링크', dirs: ['back'] },
  { a: 'nas', b: 'google', ctl: '가져오기', data: 'RSS 원본', dirs: ['back'] },
  { a: 'worker', b: 'sheets', ctl: '내보내기', data: '수집 기사', dirs: ['fwd'] },
];
const edgeOf = (a, b) => EDGES.find((e) => e.a === a && e.b === b);
const FLOW_TYPES = [
  { key: 'all', label: '전체 흐름' },
  { key: 'ctl', label: '제어' },
  { key: 'data', label: '데이터' },
];
const FLOW_CSS = `
@keyframes jdt-ctl{to{stroke-dashoffset:-12}}
@keyframes jdt-data{to{stroke-dashoffset:-18}}
.jdt-ctl{animation:jdt-ctl .9s linear infinite}
.jdt-data{animation:jdt-data 1.3s linear infinite}
@media (prefers-reduced-motion:reduce){.jdt-ctl,.jdt-data{animation:none}}
`;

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

// 선 하나. 경로를 그린 방향으로 흐른다. 문제(down) 구간은 빨간색으로 멈춘다
function FlowPath({ d, type, level }) {
  const data = type === 'data';
  const color = level === 'ok' ? (data ? LEVEL.ok.color : 'var(--color-ink-soft)') : LEVEL[level].color;
  return (
    <path
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={data ? 5 : 1.75}
      strokeDasharray={data ? '0.1 17.9' : '6 6'}
      strokeLinecap="round"
      vectorEffect="non-scaling-stroke"
      opacity={level === 'unknown' ? 0.4 : 0.9}
      className={level === 'down' ? '' : data ? 'jdt-data' : 'jdt-ctl'}
    />
  );
}

const showCtl = (flow) => flow !== 'data';
const showData = (flow) => flow !== 'ctl';

function FlowLegend({ flow, onFlow }) {
  return (
    <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
      <div className="flex rounded-lg border border-(--color-rule) overflow-hidden text-[11px]">
        {FLOW_TYPES.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => onFlow(t.key)}
            aria-pressed={flow === t.key}
            className={`px-2.5 py-1 cursor-pointer ${flow === t.key ? 'bg-(--color-ink) text-white' : 'bg-(--color-paper-raised) text-(--color-ink-soft)'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-3 text-[11px] text-(--color-ink-soft)">
        <span className="flex items-center gap-1">
          <svg width="28" height="8" aria-hidden="true"><FlowPath d="M 2 4 H 26" type="ctl" level="ok" /></svg>
          제어(요청·트리거)
        </span>
        <span className="flex items-center gap-1">
          <svg width="28" height="8" aria-hidden="true"><FlowPath d="M 2 4 H 26" type="data" level="ok" /></svg>
          데이터(저장·응답)
        </span>
      </div>
    </div>
  );
}

// 넓은 화면: 가로 구성도
function WideDiagram({ nodes, edgeLevel, flow, card }) {
  const curve = ([x1, y1], [x2, y2], off) => {
    const mid = (x1 + x2) / 2;
    return `M ${x1} ${y1 + off} C ${mid} ${y1 + off}, ${mid} ${y2 + off}, ${x2} ${y2 + off}`;
  };
  return (
    <div className="hidden lg:block relative w-full rounded-xl border border-(--color-rule) bg-(--color-paper-raised)/60 overflow-hidden" style={{ height: 580 }}>
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {EDGES.map((e) => {
          const lv = edgeLevel(e);
          return (
            <g key={`${e.a}-${e.b}`}>
              {showCtl(flow) && <FlowPath d={curve(POS[e.a], POS[e.b], -1.1)} type="ctl" level={lv} />}
              {showData(flow) &&
                e.dirs.map((dir, i) => (
                  <FlowPath
                    key={dir}
                    d={dir === 'fwd' ? curve(POS[e.a], POS[e.b], 0.4 + i * 1.3) : curve(POS[e.b], POS[e.a], 0.4 + i * 1.3)}
                    type="data"
                    level={lv}
                  />
                ))}
            </g>
          );
        })}
      </svg>
      {EDGES.map((e) => (
        <span
          key={`l-${e.a}-${e.b}`}
          className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded bg-(--color-paper) px-1 text-[9px] leading-tight text-(--color-ink-soft)"
          // NAS–구글은 카드 사이가 좁아 라벨을 카드 위쪽에 둔다
          style={{ left: `${(POS[e.a][0] + POS[e.b][0]) / 2}%`, top: e.a === 'nas' ? `calc(${POS[e.a][1]}% - 62px)` : `${(POS[e.a][1] + POS[e.b][1]) / 2}%` }}
        >
          {showCtl(flow) && <span className="block">→ {e.ctl}</span>}
          {showData(flow) && <span className="block" style={{ color: LEVEL.ok.color }}>{e.dirs.length > 1 ? '⇄' : e.dirs[0] === 'back' ? '←' : '→'} {e.data}</span>}
        </span>
      ))}
      {Object.keys(POS).map((id) =>
        card(id, {
          className: 'absolute -translate-x-1/2 -translate-y-1/2',
          style: { left: `${POS[id][0]}%`, top: `${POS[id][1]}%`, width: '16%', minWidth: 150 },
        })
      )}
    </div>
  );
}

// 좁은 화면: 위에서 아래로 내려가는 연결
function DownLink({ edge, level, flow }) {
  return (
    <div className="flex items-center gap-2">
      <svg width="48" height="52" viewBox="0 0 48 52" aria-hidden="true">
        {showCtl(flow) && <FlowPath d="M 14 1 V 51" type="ctl" level={level} />}
        {showData(flow) && <FlowPath d={edge.dirs[0] === 'back' ? 'M 32 51 V 1' : 'M 32 1 V 51'} type="data" level={level} />}
      </svg>
      <div className="text-[11px] leading-snug text-(--color-ink-soft)">
        {showCtl(flow) && <p>↓ {edge.ctl}</p>}
        {showData(flow) && <p style={{ color: LEVEL.ok.color }}>{edge.dirs[0] === 'back' ? '↑' : '↓'} {edge.data}</p>}
      </div>
    </div>
  );
}

// 좁은 화면: Worker에서 왼쪽 줄기를 따라 갈라지는 연결 (줄기: x=12 제어 내려감, x=24 데이터 올라옴)
function Branch({ edge, level, trunkLevel, flow, last, children }) {
  return (
    <div className="flex items-stretch">
      <div className="flex w-11 shrink-0 flex-col">
        <svg width="44" height="68" viewBox="0 0 44 68" className="shrink-0" aria-hidden="true">
          {showCtl(flow) && <FlowPath d="M 12 0 V 44 H 43" type="ctl" level={level} />}
          {!last && showCtl(flow) && <FlowPath d="M 12 44 V 68" type="ctl" level={trunkLevel} />}
          {showData(flow) &&
            edge.dirs.map((dir, i) => (
              <FlowPath key={dir} d={dir === 'back' ? `M 43 ${54 + i * 9} H 24 V 0` : `M 24 0 V ${54 + i * 9} H 43`} type="data" level={level} />
            ))}
          {!last && showData(flow) && <FlowPath d="M 24 68 V 0" type="data" level={trunkLevel} />}
        </svg>
        {!last && (
          <div className="relative min-h-0 flex-1">
            <svg viewBox="0 0 44 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
              {showCtl(flow) && <FlowPath d="M 12 0 V 100" type="ctl" level={trunkLevel} />}
              {showData(flow) && <FlowPath d="M 24 100 V 0" type="data" level={trunkLevel} />}
            </svg>
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1 pt-2 pb-1">
        <p className="mb-1 flex flex-wrap gap-x-3 text-[11px] text-(--color-ink-soft)">
          {showCtl(flow) && <span>→ {edge.ctl}</span>}
          {showData(flow) && <span style={{ color: LEVEL.ok.color }}>{edge.dirs.length > 1 ? '⇄' : edge.dirs[0] === 'back' ? '←' : '→'} {edge.data}</span>}
        </p>
        {children}
      </div>
    </div>
  );
}

function TallDiagram({ nodes, edgeLevel, flow, card }) {
  const branches = ['d1', 'kv', 'nas', 'sheets'];
  const nasGoogle = edgeOf('nas', 'google');
  return (
    <div className="lg:hidden mx-auto max-w-md rounded-xl border border-(--color-rule) bg-(--color-paper-raised)/60 p-3">
      {card('users', { className: 'w-full' })}
      <DownLink edge={edgeOf('users', 'vercel')} level={edgeLevel(edgeOf('users', 'vercel'))} flow={flow} />
      {card('vercel', { className: 'w-full' })}
      <DownLink edge={edgeOf('vercel', 'worker')} level={edgeLevel(edgeOf('vercel', 'worker'))} flow={flow} />
      {showCtl(flow) && (
        <p className="mb-1 inline-block rounded-full border border-dashed border-(--color-ink-faint) px-2 py-0.5 text-[11px] text-(--color-ink-soft)">
          ⏱ Cron이 30분마다 Worker를 깨움 ↓
        </p>
      )}
      {card('worker', { className: 'w-full' })}
      {branches.map((id, i) => {
        const e = edgeOf('worker', id);
        return (
          <Branch key={id} edge={e} level={edgeLevel(e)} trunkLevel={nodes.worker.level} flow={flow} last={i === branches.length - 1}>
            {card(id, { className: 'w-full' })}
            {id === 'nas' && (
              <>
                <DownLink edge={nasGoogle} level={edgeLevel(nasGoogle)} flow={flow} />
                {card('google', { className: 'w-full' })}
              </>
            )}
          </Branch>
        );
      })}
    </div>
  );
}

function Diagram({ nodes, errorCounts, selected, onSelect }) {
  const [flow, setFlow] = useState('all');
  const edgeLevel = (e) => worst(nodes[e.a].level, nodes[e.b].level);
  const card = (id, props) => (
    <NodeCard key={id} id={id} node={nodes[id]} errorCount={errorCounts[id] || 0} selected={selected === id} onSelect={onSelect} {...props} />
  );
  return (
    <>
      <style>{FLOW_CSS}</style>
      <FlowLegend flow={flow} onFlow={setFlow} />
      <WideDiagram nodes={nodes} edgeLevel={edgeLevel} flow={flow} card={card} />
      <TallDiagram nodes={nodes} edgeLevel={edgeLevel} flow={flow} card={card} />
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
