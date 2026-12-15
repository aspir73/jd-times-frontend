'use client';

/**
 * Today News 대시보드 — Today News 화면 맨 위 (2026-12-06 사용자 선택 '시안 1 · 브리핑 흐름').
 * 데이터: GET /api/admin/today-dashboard → { run(가장 최근 회차), runs(최근 회차들, 최신순) }
 *   (구글 시트 "Today 대시보드" 탭, 하루 3번 07:00·12:30·16:30 KST Claude 예약 작업이 만든다)
 * 만드는 순서는 주요 뉴스 → 오늘의 뉴스(Top10) → 뉴스 요약이고, 보여 주는 순서는
 *   회차 탭(오전·낮·오후 세그먼트, 알림·새로고침은 앱 바 아이콘 — 2026-12-08 시안 A) → 긴급 속보(2026-12-07, 매시 감지 · 푸시 알림) → 핵심 브리핑(어두운 박스) → 꼭 볼 기사 Top 10(1위 큰 카드 · 2~3위 카드 · 4~10위 목록)
 *   → 분야별 뉴스(분야마다 접기/펴기, Top 10 기사엔 순위 표시). 내 스크랩은 2026-12-08 별도 메뉴로 분리 —
 *   Top 10 카드의 📌 버튼으로 담기/빼기.
 * 시트 '섹션' 값('요약'·'오늘의 뉴스'·'주요 뉴스')은 내부 키라 그대로 둔다.
 */
import { useCallback, useMemo, useState } from 'react';
import { safeHref, shareLinkFor } from '@/lib/safeLink';
import { formatTopItem, dateWithWeekday, MESSAGE_DIVIDER } from '@/lib/topMessage';
import { SHARE_BASE } from '@/lib/api';
import Sheet from '@/components/feeds/Sheet';
import BreakingNews from '@/components/BreakingNews';

// 분야 순서 (사용자 지정, 2026-12-06)
const CATEGORY_ORDER = [
  '스마트홈·홈AI',
  '삼성전자',
  'LG전자',
  'AI·암호 보안',
  '보안사고·정책',
  '빅테크·클라우드·AI',
  '반도체·투자·업계 동향',
];

// 하루 생성 회차. 예약 작업은 정각보다 몇 분 늦게 끝나므로 시각 구간으로 회차를 정한다.
const SLOTS = [
  { label: '07:00', name: '오전', start: 0, end: 10 * 60 },
  { label: '12:30', name: '낮', start: 10 * 60, end: 14 * 60 + 30 },
  { label: '16:30', name: '오후', start: 14 * 60 + 30, end: 24 * 60 },
];
const SLOT_START = { '07:00': 7 * 60, '12:30': 12 * 60 + 30, '16:30': 16 * 60 + 30 };

/** '2026-12-07 07:30' → { date: '2026-12-07', minutes: 450 } */
function parseKst(value) {
  const m = /^(\d{4}-\d{2}-\d{2})\s+(\d{2}):(\d{2})/.exec(value || '');
  return m ? { date: m[1], minutes: Number(m[2]) * 60 + Number(m[3]) } : null;
}

/** '2026-12-07 07:30' → '12/7 07:30' */
function shortDateTime(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}:\d{2})/.exec(value || '');
  return m ? `${Number(m[2])}/${Number(m[3])} ${m[4]}` : value || '';
}

/** '2026-12-07' → '12월 7일 일요일' */
function longDayLabel(date) {
  const [y, mo, d] = date.split('-').map(Number);
  const wd = ['일', '월', '화', '수', '목', '금', '토'][new Date(Date.UTC(y, mo - 1, d)).getUTCDay()];
  return `${mo}월 ${d}일 ${wd}요일`;
}

/** 지금 한국 날짜·분 */
function nowKst() {
  const t = new Date(Date.now() + 9 * 3600 * 1000);
  return { date: t.toISOString().slice(0, 10), minutes: t.getUTCHours() * 60 + t.getUTCMinutes() };
}

/** 회차가 보는 수집 범위 — 오전 회차(10시 전)는 전날 06:00부터, 나머지는 지난 12시간 (2026-12-06 사용자 요청, 2026-12-14 06:00으로 넓힘) */
function windowLabel(generatedAt) {
  return (parseKst(generatedAt)?.minutes ?? 0) < 10 * 60 ? '전날 06:00 이후' : '지난 12시간';
}

/** 핵심 브리핑 박스 맨 위 한 줄: '12월 7일 일요일 · 16:38' ··· '지난 12시간 기준' (2026-12-08 시안 A) */
function RunMeta({ run, isLatest, day, className = '' }) {
  return (
    <p className={`flex items-baseline justify-between gap-3 font-(family-name:--font-mono) text-xs ${className}`}>
      <span>
        {day && longDayLabel(day)} · {shortDateTime(run.generatedAt).split(' ')[1]}
        {!isLatest && ' · 지난 회차'}
      </span>
      <span className="shrink-0">{windowLabel(run.generatedAt)} 기준</span>
    </p>
  );
}

function itemKey(item) {
  return item.articleId || item.link || item.title;
}

function Meta({ source, publishedAt }) {
  const parts = [source, shortDateTime(publishedAt)].filter(Boolean);
  if (!parts.length) return null;
  return <p className="mt-1.5 text-xs text-(--color-ink-soft)">{parts.join(' · ')}</p>;
}

function ArticleLink({ item, className }) {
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

function Summary({ text, className = '' }) {
  if (!text) return null;
  return <p className={`whitespace-pre-line leading-relaxed ${className}`}>{text}</p>;
}

function Rank({ n, size }) {
  return (
    <span
      className={`shrink-0 text-center font-(family-name:--font-display) font-bold leading-none text-(--color-stamp-red) ${size}`}
    >
      {n}
    </span>
  );
}

function SectionHeading({ title, note, action }) {
  return (
    <div className="mb-3.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1 border-b border-(--color-rule) pb-2">
      <h2 className="font-(family-name:--font-display) text-xl font-bold text-(--color-ink)">{title}</h2>
      {note && <span className="text-xs text-(--color-ink-soft)">{note}</span>}
      {action && <span className="ml-auto self-center">{action}</span>}
    </div>
  );
}

/** 회차 시각 → 회차 이름('07:00'·'12:30'·'16:30'). 07:23에 만든 회차도 '07:00'으로 부른다. */
function slotLabelOf(generatedAt) {
  const p = parseKst(generatedAt);
  if (!p) return '';
  return SLOTS.find((s) => p.minutes >= s.start && p.minutes < s.end)?.label || '';
}

/**
 * 메시지에 넣을 링크 (2026-12-09 사용자 요청: 긴 주소 때문에 알아보기 어려움).
 * 서버가 shortId를 준 항목은 짧은 링크(https://<서버>/s/<id>, 누르면 원문으로 이동), 아니면 추적 파라미터를 뗀 원래 주소.
 */
function shareLink(item, runCode) {
  return shareLinkFor(SHARE_BASE, item.shortId, item.link, runCode);
}

/**
 * 메시지 전송용 꼭 볼 기사 문구 (2026-12-07 사용자 요청)
 *   JD Times 12/7 07:00 기준
 *   ━━━━━━━━━━━━━━━━
 *   기사 제목
 *   링크
 *   (빈 줄)
 * 순번 없음. 외신은 시트에 이미 '[외신] 번역 제목'으로 들어 있다.
 */
function formatTopMessage(run) {
  const p = parseKst(run.generatedAt);
  const [yy, mo, d] = (p?.date || '').split('-').map(Number);
  const head = `JD Times ${dateWithWeekday(yy, mo, d)} ${slotLabelOf(run.generatedAt)} 기준`;
  const runCode = slotLabelOf(run.generatedAt).replace(':', ''); // '07:00' → '0700' (회차별 클릭 집계용)
  const items = run.top.map((item) => formatTopItem(item.title, item.summary, shareLink(item, runCode)));
  return [head, MESSAGE_DIVIDER, '', items.join('\n\n')].join('\n');
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

/** 복사 아이콘 → 클립보드에 복사하고 팝업으로 복사된 내용을 보여 준다 */
function CopyTopButton({ run }) {
  const [text, setText] = useState(null);
  const [status, setStatus] = useState('');

  const copy = useCallback(async (value) => {
    try {
      await navigator.clipboard.writeText(value);
      setStatus('복사했습니다. 메시지 창에 붙여 넣으세요.');
    } catch {
      setStatus('자동 복사가 막혀 있습니다. 아래 내용을 길게 눌러 직접 복사해 주세요.');
    }
  }, []);

  const open = () => {
    const value = formatTopMessage(run);
    setText(value);
    setStatus('');
    copy(value).then(() => {
      // 짧은 링크가 없는 항목(유료→무료 교체 등)은 원래 주소로 들어가 클릭을 셀 수 없다
      const untracked = run.top.filter((i) => !i.shortId).length;
      if (untracked > 0) setStatus((s) => `${s} (클릭 추적이 안 되는 링크 ${untracked}건 — 원래 주소로 들어갔습니다)`);
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label="꼭 볼 기사 메시지용으로 복사"
        title="메시지용으로 복사"
        className="inline-flex min-h-9 items-center gap-1 rounded border border-(--color-rule) px-2.5 text-xs font-medium text-(--color-ink-soft) hover:border-(--color-wire-blue) hover:text-(--color-wire-blue) transition-colors cursor-pointer"
      >
        <CopyIcon />
        복사
      </button>
      {text !== null && (
        <Sheet
          title="메시지용 복사"
          subtitle={`꼭 볼 기사 ${run.top.length}건 · 제목·핵심 요약·링크`}
          onClose={() => setText(null)}
          wide
          footer={
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => copy(text)}
                className="min-h-9 rounded border border-(--color-rule) px-3 text-sm text-(--color-ink) hover:border-(--color-wire-blue) hover:text-(--color-wire-blue) cursor-pointer"
              >
                다시 복사
              </button>
              <button
                type="button"
                onClick={() => setText(null)}
                className="min-h-9 rounded bg-(--color-ink) px-4 text-sm font-medium text-(--color-paper-raised) cursor-pointer"
              >
                닫기
              </button>
            </div>
          }
        >
          <div className="space-y-2 px-5 py-4">
            {status && <p className="text-xs font-medium text-(--color-wire-blue)">{status}</p>}
            <textarea
              readOnly
              value={text}
              onFocus={(e) => e.target.select()}
              rows={Math.min(24, text.split('\n').length + 1)}
              className="w-full resize-none rounded border border-(--color-rule) bg-(--color-paper) px-3 py-2.5 font-sans text-sm leading-relaxed text-(--color-ink)"
            />
          </div>
        </Sheet>
      )}
    </>
  );
}

/**
 * 회차 탭: 보고 있는 날의 오전·낮·오후 — 화면 너비를 채우는 3칸 세그먼트 (2026-12-08 시안 A · 한 줄 툴바).
 * 회차가 있으면 실제 생성 시각, 없으면 '예정'·'없음'.
 */
function RunTabs({ runs, selected, onSelect }) {
  const day = parseKst(selected.generatedAt)?.date;
  if (!day) return null;
  const now = nowKst();
  const slots = SLOTS.map((slot) => {
    const run = runs.find((r) => {
      const p = parseKst(r.generatedAt);
      return p && p.date === day && p.minutes >= slot.start && p.minutes < slot.end;
    });
    const upcoming = !run && (day > now.date || (day === now.date && now.minutes < SLOT_START[slot.label] + 15));
    return { ...slot, run, upcoming };
  });
  return (
    <nav className="grid grid-cols-3 gap-1 rounded-xl bg-(--color-ink)/[0.06] p-1" aria-label="생성 회차">
      {slots.map(({ label, name, run, upcoming }) => {
        if (!run) {
          return (
            <span key={label} className="flex min-h-10 items-center justify-center gap-1 rounded-lg text-[13px] text-(--color-ink-faint)">
              {name} <span className="font-(family-name:--font-mono) text-xs">{upcoming ? '예정' : '없음'}</span>
            </span>
          );
        }
        const active = run.generatedAt === selected.generatedAt;
        return (
          <button
            key={label}
            onClick={() => onSelect(run.generatedAt)}
            aria-pressed={active}
            className={`flex min-h-10 items-center justify-center gap-1.5 rounded-lg text-[13px] transition-colors cursor-pointer ${
              active
                ? 'bg-(--color-paper-raised) font-bold text-(--color-ink) shadow-sm'
                : 'text-(--color-ink-soft) hover:text-(--color-wire-blue)'
            }`}
          >
            {name}
            <span className={`font-(family-name:--font-mono) text-xs ${active ? '' : 'text-(--color-ink-faint)'}`}>
              {shortDateTime(run.generatedAt).split(' ')[1]}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

/**
 * Top 10 항목의 전략 인사이트(핵심 내용 3줄 + 전략적 시사점) — "CEO 보고" 탭 내용을 서버가 기사ID로 붙여 준다.
 * 'Top 10 전략 인사이트' 화면을 Today News에 합친 것 (2026-12-08 사용자 요청). 한 번에 한 항목만 펼친다.
 */
function Insight({ item, open, onToggle }) {
  const insight = item.insight;
  if (!insight) return null;
  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="inline-flex min-h-8 items-center gap-1 rounded-full border border-(--color-wire-blue)/30 px-2.5 text-xs font-medium text-(--color-wire-blue) hover:bg-(--color-wire-blue)/5 cursor-pointer"
      >
        전략 인사이트 {open ? '접기' : '보기'}
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden className={open ? 'rotate-180' : ''}>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="mt-2.5 space-y-2.5 rounded-lg border border-dashed border-(--color-rule) bg-white px-3.5 py-3">
          {insight.core && (
            <div>
              <p className="mb-1 text-[11px] font-bold text-(--color-ink)">핵심 내용</p>
              <p className="whitespace-pre-line text-[13px] leading-relaxed text-(--color-ink)">{insight.core}</p>
            </div>
          )}
          {insight.implication && (
            <div className="rounded-md bg-(--color-wire-blue)/8 px-3 py-2.5">
              <p className="mb-1 text-[11px] font-bold text-(--color-wire-blue)">전략적 시사점</p>
              <p className="text-[13px] leading-relaxed text-(--color-ink)">{insight.implication}</p>
            </div>
          )}
          <p className="text-[11px] text-(--color-ink-soft)">{insight.verified ? '원문을 읽고 작성' : '원문을 열지 못해 다른 보도로 작성'}</p>
        </div>
      )}
    </div>
  );
}

/** Top 10 카드의 스크랩 버튼 — 담겨 있으면(자동 스크랩 포함) 채운 핀. 눌러서 담기/빼기 (2026-12-08) */
function PickButton({ item, pickedIds, onTogglePick }) {
  if (!onTogglePick || !item.articleId) return null;
  const picked = pickedIds?.has(item.articleId);
  const label = picked ? '내 스크랩에서 빼기' : '내 스크랩에 담기';
  return (
    <button
      type="button"
      onClick={() => onTogglePick(item, picked)}
      aria-pressed={picked}
      aria-label={label}
      title={label}
      className={`-mr-2 -mt-1.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer ${
        picked ? 'text-(--color-stamp-red) hover:bg-(--color-stamp-red)/5' : 'text-(--color-ink-faint) hover:bg-(--color-ink)/5 hover:text-(--color-ink)'
      }`}
    >
      <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill={picked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
        <path d="M6 3h12v18l-6-4.5L6 21z" />
      </svg>
    </button>
  );
}

function TopTen({ top, pickedIds, onTogglePick }) {
  const pickProps = { pickedIds, onTogglePick };
  const [openKey, setOpenKey] = useState(null);
  const insightProps = (item) => {
    const key = itemKey(item);
    return { item, open: openKey === key, onToggle: () => setOpenKey(openKey === key ? null : key) };
  };
  const [first, ...rest] = top;
  const cards = rest.slice(0, 2);
  const list = rest.slice(2);
  return (
    <div className="space-y-3.5">
      {first && (
        <article className="flex gap-4 rounded-lg border border-(--color-rule) bg-(--color-paper-raised) px-5 py-4">
          <Rank n={1} size="w-7 text-3xl" />
          <div className="min-w-0 flex-1">
            <ArticleLink item={first} className="font-(family-name:--font-display) text-lg font-bold leading-snug" />
            <Summary text={first.summary} className="mt-2 text-sm text-(--color-ink)" />
            <Meta source={first.source} publishedAt={first.publishedAt} />
            <Insight {...insightProps(first)} />
          </div>
          <PickButton item={first} {...pickProps} />
        </article>
      )}
      {cards.length > 0 && (
        <div className="grid gap-3.5 sm:grid-cols-2">
          {cards.map((item, i) => (
            <article
              key={itemKey(item) || i}
              className="flex gap-3 rounded-lg border border-(--color-rule) bg-(--color-paper-raised) px-4 py-3.5"
            >
              <Rank n={i + 2} size="w-6 text-2xl" />
              <div className="min-w-0 flex-1">
                <ArticleLink item={item} className="font-(family-name:--font-display) text-base font-bold leading-snug" />
                <Summary text={item.summary} className="mt-1.5 text-[13px] text-(--color-ink)" />
                <Meta source={item.source} publishedAt={item.publishedAt} />
                <Insight {...insightProps(item)} />
              </div>
              <PickButton item={item} {...pickProps} />
            </article>
          ))}
        </div>
      )}
      {list.length > 0 && (
        <ol className="divide-y divide-(--color-rule) rounded-lg border border-(--color-rule) bg-(--color-paper-raised)">
          {list.map((item, i) => (
            <li key={itemKey(item) || i} className="flex gap-3.5 px-4 py-3.5">
              <Rank n={i + 4} size="w-6 text-lg" />
              <div className="min-w-0 flex-1">
                <ArticleLink item={item} className="text-[15px] font-bold leading-snug" />
                <Summary text={item.summary} className="mt-1 text-[13px] text-(--color-ink-soft)" />
                <Meta source={item.source} publishedAt={item.publishedAt} />
                <Insight {...insightProps(item)} />
              </div>
              <PickButton item={item} {...pickProps} />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function CategorySections({ sections, topRank }) {
  const groups = new Map(CATEGORY_ORDER.map((c) => [c, []]));
  for (const item of sections) {
    const key = item.category || '기타';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  const entries = [...groups.entries()];
  const firstFilled = entries.find(([, list]) => list.length > 0)?.[0];

  return (
    <div className="space-y-2.5">
      {entries.map(([category, list]) => {
        if (!list.length) {
          return (
            <p
              key={category}
              className="rounded-lg border border-dashed border-(--color-rule) px-4 py-3 text-sm text-(--color-ink-soft)"
            >
              <span className="font-semibold">{category}</span> · 이번 회차 새 기사 없음
            </p>
          );
        }
        const inTop = list.filter((item) => topRank.has(itemKey(item))).length;
        return (
          <details
            key={category}
            open={category === firstFilled}
            className="group rounded-lg border border-(--color-rule) bg-(--color-paper-raised)"
          >
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
              <span className="text-(--color-ink-faint) transition-transform group-open:rotate-90" aria-hidden>
                ▸
              </span>
              <span className="font-semibold text-(--color-wire-blue)">{category}</span>
              <span className="font-(family-name:--font-mono) text-xs text-(--color-ink-soft)">
                {list.length}건{inTop > 0 ? ` · Top 10 ${inTop}건` : ''}
              </span>
            </summary>
            <ul className="space-y-3 px-4 pb-4">
              {list.map((item, i) => {
                const rank = topRank.get(itemKey(item));
                return (
                  <li key={itemKey(item) || i}>
                    {rank && (
                      <span className="mr-1.5 inline-block rounded-sm border border-(--color-stamp-red)/60 px-1 align-[2px] font-(family-name:--font-mono) text-[10px] leading-4 text-(--color-stamp-red)">
                        Top {rank}
                      </span>
                    )}
                    <ArticleLink item={item} className="text-[15px] font-medium leading-snug" />
                    {item.summary && <p className="mt-0.5 text-sm text-(--color-ink-soft)">{item.summary}</p>}
                    <Meta source={item.source} publishedAt={item.publishedAt} />
                  </li>
                );
              })}
            </ul>
          </details>
        );
      })}
    </div>
  );
}

export default function TodayDashboard({ data, loading, error, pickedIds, onTogglePick, canCopy = false, showBreaking = true }) {
  const runs = useMemo(() => data?.runs || (data?.run ? [data.run] : []), [data]);
  const [picked, setPicked] = useState(null);
  const run = runs.find((r) => r.generatedAt === picked) || runs[0] || null;
  const isLatest = run && run === runs[0];

  const topRank = useMemo(() => new Map((run?.top || []).map((item, i) => [itemKey(item), i + 1])), [run]);
  const day = parseKst(run?.generatedAt)?.date;

  return (
    <section className="px-4 sm:px-6 pt-5 pb-2 max-w-3xl space-y-8" aria-label="Today News 대시보드">
      {/* 회차 탭만 남기고, 알림·새로고침은 맨 위 앱 바 아이콘, 날짜·기준은 핵심 브리핑 박스 안으로 (2026-12-08 시안 A) */}
      {run ? (
        <RunTabs runs={runs} selected={run} onSelect={setPicked} />
      ) : (
        <p className="text-sm text-(--color-ink-soft)">하루 3번(07:00·12:30·16:30) 만듭니다. 오전은 전날 06:00 이후, 낮·오후는 지난 12시간 수집 기사 기준.</p>
      )}

      {/* 긴급 속보 1건 — 회차와 상관없이 맨 위 (앱이 열려 있으면 3분마다 다시 확인) */}
      {showBreaking && <BreakingNews initial={data?.breaking} />}

      {loading && !run && <p className="py-6 text-center text-sm text-(--color-ink-soft)">대시보드 불러오는 중…</p>}

      {!loading && error && (
        <div className="rounded border border-(--color-stamp-red)/40 bg-(--color-stamp-red)/5 px-4 py-3 text-sm text-(--color-stamp-red)">
          {error}
        </div>
      )}

      {!loading && !error && !run && (
        <p className="rounded border border-dashed border-(--color-rule) px-4 py-5 text-center text-sm text-(--color-ink-soft)">
          아직 만들어진 대시보드가 없습니다. 다음 생성 시각(07:00·12:30·16:30)에 채워집니다.
        </p>
      )}

      {run && (
        <>
          {run.summary.length > 0 ? (
            <div className="rounded-xl bg-(--color-ink) px-5 py-5 sm:px-6 text-(--color-paper-raised)">
              <RunMeta run={run} isLatest={isLatest} day={day} className="mb-2.5 text-(--color-ink-faint)" />
              <h2 className="mb-3 font-(family-name:--font-display) text-xl font-bold">핵심 브리핑</h2>
              {/* 번호 없이 점으로 — Top 10 순위 숫자와 겹쳐 지저분해 보인다는 의견(2026-12-06) */}
              <ul className="space-y-2 text-[15px] leading-relaxed">
                {run.summary.map((line, i) => (
                  <li key={i} className="flex gap-2.5">
                    <span aria-hidden className="mt-[0.6em] h-1.5 w-1.5 shrink-0 rounded-full bg-(--color-ink-faint)" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <RunMeta run={run} isLatest={isLatest} day={day} className="-mt-4 text-(--color-ink-soft)" />
          )}

          {run.top.length > 0 && (
            <div>
              <SectionHeading
                title={`꼭 볼 기사 Top ${run.top.length}`}
                note={`${shortDateTime(run.generatedAt)} 기준 ${windowLabel(run.generatedAt)}`}
                action={canCopy ? <CopyTopButton run={run} /> : undefined}
              />
              <TopTen key={run.generatedAt} top={run.top} pickedIds={pickedIds} onTogglePick={onTogglePick} />
            </div>
          )}

          {run.sections.length > 0 && (
            <div>
              <SectionHeading title="분야별 뉴스" note={`${CATEGORY_ORDER.length}개 분야 · 분야별 최대 5건 · 눌러서 펼치기`} />
              <CategorySections sections={run.sections} topRank={topRank} />
            </div>
          )}
        </>
      )}

    </section>
  );
}
