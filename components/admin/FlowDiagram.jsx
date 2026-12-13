'use client';

import { useEffect, useRef, useState } from 'react';

export const LEVEL = {
  ok: { label: '정상', color: '#3f7d5a', soft: 'rgba(63,125,90,0.12)' },
  warn: { label: '주의', color: 'var(--color-signal-amber)', soft: 'rgba(201,138,43,0.14)' },
  down: { label: '문제', color: 'var(--color-stamp-red)', soft: 'rgba(166,61,51,0.12)' },
  unknown: { label: '확인 불가', color: 'var(--color-ink-faint)', soft: 'rgba(154,162,172,0.16)' },
};

const NODES = {
  users: ['사용자', '폰 · PC'],
  vercel: ['Vercel', '앱 화면'],
  worker: ['Worker', '서버'],
  d1: ['D1', '기사 저장'],
  kv: ['KV', '임시 저장'],
  nas: ['NAS', '중계'],
  google: ['구글·언론사', '뉴스 원천'],
  sheets: ['구글 시트', '내보내기'],
};

// 배치 [열, 행]. 모든 연결이 직선이고 서로 겹치지 않는 자리
const WIDE = { vercel: [0, 0], users: [0, 1], d1: [1, 0], worker: [1, 1], kv: [1, 2], nas: [2, 1], sheets: [2, 2], google: [3, 1] };
const TALL = { users: [1, 0], vercel: [2, 0], d1: [0, 1], worker: [1, 1], kv: [2, 1], sheets: [0, 2], nas: [1, 2], google: [1, 3] };
const LINKS = [
  ['users', 'vercel'],
  ['users', 'worker'],
  ['worker', 'd1'],
  ['worker', 'kv'],
  ['worker', 'nas'],
  ['nas', 'google'],
  ['worker', 'sheets'],
];

// [출발, 도착, 설명]. 출발과 도착이 같으면 화살표 없이 그 칸만 켠다
const SCENARIOS = [
  {
    key: 'visit',
    label: '앱에 접속할 때',
    steps: [
      ['users', 'vercel', '사용자가 앱에 접속합니다'],
      ['vercel', 'users', '앱 화면이 폰·PC로 옵니다'],
      ['users', 'worker', '앱이 서버에 뉴스를 요청합니다'],
      ['worker', 'd1', '서버가 저장된 기사를 찾습니다'],
      ['d1', 'worker', '찾은 기사를 서버에 돌려줍니다'],
      ['worker', 'users', '화면에 뉴스가 표시됩니다'],
    ],
  },
  {
    key: 'collect',
    label: '뉴스를 모을 때',
    steps: [
      ['worker', 'worker', '서버가 30분마다 스스로 깨어납니다'],
      ['worker', 'nas', 'NAS에 새 기사를 부탁합니다'],
      ['nas', 'google', 'NAS가 구글·언론사에 접속합니다'],
      ['google', 'nas', '새 기사를 받아옵니다'],
      ['nas', 'worker', '받은 기사를 서버에 넘깁니다'],
      ['worker', 'd1', '새 기사를 저장합니다'],
      ['worker', 'kv', '속보·임시 정보를 적어 둡니다'],
      ['worker', 'sheets', '하루에 여러 번 구글 시트로 보냅니다'],
    ],
  },
];

const STEP_MS = 2600;
const CSS = `
@keyframes jdt-caption{0%{opacity:0;transform:translateY(6px)}12%,88%{opacity:1;transform:none}100%{opacity:0;transform:translateY(-4px)}}
@keyframes jdt-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes jdt-wave{0%,100%{opacity:.25}30%{opacity:1}60%{opacity:.25}}
@keyframes jdt-ring{0%{opacity:.7;transform:scale(1)}100%{opacity:0;transform:scale(1.18)}}
.jdt-caption{animation:jdt-caption ${STEP_MS}ms ease both}
.jdt-caption-hold{animation:none}
.jdt-draw{stroke-dasharray:1;animation:jdt-draw .7s ease-out both}
.jdt-wave{animation:jdt-wave 1.1s ease-in-out infinite both}
.jdt-ring{animation:jdt-ring 1.2s ease-out infinite}
@media (prefers-reduced-motion:reduce){.jdt-caption,.jdt-draw,.jdt-wave,.jdt-ring{animation:none}}
`;

const RANK = { ok: 0, unknown: 0, warn: 1, down: 2 };
const worst = (a, b) => (RANK[b] > RANK[a] ? b : a);

function geometry(width) {
  const tall = width < 620;
  const cols = tall ? 3 : 4;
  const pos = tall ? TALL : WIDE;
  // 좁은 화면은 칸을 작게 해서 가로 화살표가 보일 자리를 남긴다
  const w = tall
    ? Math.max(76, Math.min(116, Math.floor((width - 120) / cols)))
    : Math.min(140, Math.floor((width - 260) / cols));
  const h = 54;
  const rowGap = tall ? 58 : 60;
  const rows = tall ? 4 : 3;
  const pad = tall ? 4 : 16;
  const center = (id) => {
    const [c, r] = pos[id];
    return [pad + w / 2 + (c * (width - 2 * pad - w)) / (cols - 1), pad + h / 2 + r * (h + rowGap)];
  };
  return { w, h, center, height: pad * 2 + rows * h + (rows - 1) * rowGap };
}

// 두 칸 중심을 잇는 선에서 칸 바깥 부분만 남긴다
function segment(g, from, to) {
  const [ax, ay] = g.center(from);
  const [bx, by] = g.center(to);
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.min((g.w / 2 + 4) / Math.abs(dx || 1e-9), (g.h / 2 + 4) / Math.abs(dy || 1e-9));
  return {
    x1: ax + dx * t,
    y1: ay + dy * t,
    x2: bx - dx * t,
    y2: by - dy * t,
    length: Math.hypot(dx, dy) * (1 - 2 * t),
    angle: (Math.atan2(dy, dx) * 180) / Math.PI,
  };
}

function ActiveArrow({ seg, color }) {
  const { x1, y1, x2, y2, length, angle } = seg;
  const count = Math.max(2, Math.floor(length / 13));
  const line = { x1, y1, x2, y2, stroke: color, strokeLinecap: 'round', pathLength: 1, className: 'jdt-draw' };
  return (
    <g>
      <line {...line} strokeWidth="14" opacity="0.16" />
      <line {...line} strokeWidth="2" />
      {Array.from({ length: count }, (_, i) => {
        const p = (i + 0.5) / count;
        return (
          <g key={i} transform={`translate(${x1 + (x2 - x1) * p} ${y1 + (y2 - y1) * p}) rotate(${angle})`}>
            <path
              d="M -3 -6 L 3 0 L -3 6"
              fill="none"
              stroke={color}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="jdt-wave"
              style={{ animationDelay: `${(i * 0.7) / count}s` }}
            />
          </g>
        );
      })}
    </g>
  );
}

export default function FlowDiagram({ nodes, errorCounts, selected, onSelect }) {
  const boxRef = useRef(null);
  const [width, setWidth] = useState(0);
  // pinned: 사용자가 상황을 골랐으면 그것만 반복, 아니면 두 상황을 번갈아 재생
  const [play, setPlay] = useState({ scenario: 0, step: 0, pinned: false });
  const [running, setRunning] = useState(true);

  useEffect(() => {
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(boxRef.current);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!running) return undefined;
    const id = setTimeout(() => {
      setPlay((p) => {
        if (p.step + 1 < SCENARIOS[p.scenario].steps.length) return { ...p, step: p.step + 1 };
        return { ...p, step: 0, scenario: p.pinned ? p.scenario : (p.scenario + 1) % SCENARIOS.length };
      });
    }, STEP_MS);
    return () => clearTimeout(id);
  }, [play, running]);

  const scenario = SCENARIOS[play.scenario];
  const [from, to, text] = scenario.steps[play.step];
  const moving = from !== to;
  const level = worst(nodes[from].level, nodes[to].level);
  const color = LEVEL[level === 'unknown' ? 'ok' : level].color;
  const involved = new Set(scenario.steps.flatMap(([a, b]) => [a, b]));
  const stepKey = `${scenario.key}-${play.step}`;

  const g = width ? geometry(width) : null;
  const seg = g && moving ? segment(g, from, to) : null;
  // 번호표: 화살표 가운데. 짧은 화살표는 가리지 않게 선 위로 올린다
  const badge =
    g &&
    (seg
      ? [(seg.x1 + seg.x2) / 2, (seg.y1 + seg.y2) / 2 - (seg.length < 70 && Math.abs(seg.y2 - seg.y1) < 1 ? 20 : 0)]
      : [g.center(from)[0], g.center(from)[1] - g.h / 2]);

  return (
    <div className="rounded-xl border border-(--color-rule) bg-(--color-paper-raised)/60 p-3">
      <style>{CSS}</style>
      <div className="flex flex-wrap gap-1.5">
        {SCENARIOS.map((s, i) => (
          <button
            key={s.key}
            type="button"
            aria-pressed={i === play.scenario}
            onClick={() => {
              setPlay({ scenario: i, step: 0, pinned: true });
              setRunning(true);
            }}
            className={`rounded-full border px-3 py-1 text-[12px] font-medium cursor-pointer ${i === play.scenario ? 'border-(--color-ink) bg-(--color-ink) text-(--color-paper)' : 'border-(--color-rule) text-(--color-ink-soft)'}`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="mt-3 flex min-h-14 items-center justify-center" aria-live="off">
        <p key={stepKey} className={`flex items-center gap-2.5 text-[15px] font-semibold leading-snug ${running ? 'jdt-caption' : 'jdt-caption-hold'}`}>
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] text-white" style={{ background: color }}>
            {play.step + 1}
          </span>
          <span>
            {text}
            {(level === 'warn' || level === 'down') && (
              <span className="ml-1 text-[11px]" style={{ color }}>
                ({LEVEL[level].label} 구간)
              </span>
            )}
          </span>
        </p>
      </div>

      <div ref={boxRef} className="relative w-full" style={{ height: g?.height ?? 440 }}>
        {g && (
          <>
            <svg width={width} height={g.height} className="absolute inset-0" aria-hidden="true">
              {LINKS.map(([a, b]) => {
                const s = segment(g, a, b);
                const lv = worst(nodes[a].level, nodes[b].level);
                const bad = lv === 'warn' || lv === 'down';
                return (
                  <line
                    key={`${a}-${b}`}
                    x1={s.x1}
                    y1={s.y1}
                    x2={s.x2}
                    y2={s.y2}
                    stroke={bad ? LEVEL[lv].color : 'var(--color-rule)'}
                    strokeWidth="2"
                    strokeDasharray={bad ? '4 4' : undefined}
                  />
                );
              })}
              {seg && <ActiveArrow key={stepKey} seg={seg} color={color} />}
            </svg>

            {Object.entries(NODES).map(([id, [name, role]]) => {
              const [x, y] = g.center(id);
              const active = id === from || id === to;
              const nl = LEVEL[nodes[id].level];
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelect(id)}
                  style={{
                    left: x - g.w / 2,
                    top: y - g.h / 2,
                    width: g.w,
                    height: g.h,
                    borderColor: active ? color : selected === id ? 'var(--color-ink)' : 'var(--color-rule)',
                    borderWidth: active ? 2 : 1,
                    opacity: involved.has(id) ? 1 : 0.35,
                  }}
                  className="absolute flex flex-col items-center justify-center rounded-lg border bg-(--color-paper-raised) px-1 cursor-pointer transition-[border-color,opacity]"
                >
                  {active && <span className="jdt-ring pointer-events-none absolute -inset-0.5 rounded-lg border-2" style={{ borderColor: color }} />}
                  <span className="flex items-center gap-1 text-[11px] sm:text-[12px] font-semibold whitespace-nowrap">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: nl.color }} title={nl.label} />
                    {name}
                  </span>
                  <span className="text-[10px] text-(--color-ink-faint) whitespace-nowrap">{role}</span>
                  {errorCounts[id] > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 rounded-full bg-(--color-stamp-red) px-1.5 text-[10px] font-semibold text-white">
                      {errorCounts[id]}
                    </span>
                  )}
                </button>
              );
            })}

            <span
              key={`badge-${stepKey}`}
              className="pointer-events-none absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white text-[12px] font-bold text-white shadow"
              style={{ left: badge[0], top: badge[1], background: color }}
              aria-hidden="true"
            >
              {play.step + 1}
            </span>
          </>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
        {scenario.steps.map(([, , label], i) => (
          <button
            key={label}
            type="button"
            title={label}
            aria-label={`${i + 1}단계: ${label}`}
            onClick={() => {
              setPlay((p) => ({ ...p, step: i, pinned: true }));
              setRunning(false);
            }}
            className="h-7 w-7 rounded-full border text-[12px] font-semibold cursor-pointer"
            style={
              i === play.step
                ? { background: color, borderColor: color, color: '#fff' }
                : { borderColor: 'var(--color-rule)', color: 'var(--color-ink-soft)' }
            }
          >
            {i + 1}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setRunning((r) => !r)}
          className="ml-1.5 h-7 rounded-full border border-(--color-rule) px-3 text-[11px] text-(--color-ink-soft) cursor-pointer"
        >
          {running ? '❚❚ 멈춤' : '▶ 재생'}
        </button>
      </div>
    </div>
  );
}
