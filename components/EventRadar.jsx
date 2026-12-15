'use client';

/**
 * 이벤트 레이더 (2026-12-12 사용자 요청): 글로벌 행사·제품 공개 일정을 보고,
 * 일정마다 출시 전·중·후 기사를 모아 분석한다. 자료는 /api/admin/events (어드민 전용).
 */
import { useEffect, useState } from 'react';
import Sheet, { inputClass, labelClass } from '@/components/feeds/Sheet';
import { addEvent, SHARE_BASE, getEventDetail, getEvents, getEventSignals, updateEvent } from '@/lib/api';
import { safeHref, shareLinkFor } from '@/lib/safeLink';

const PHASE_LABEL = { pre: '예고', live: '현장', post: '후속' };
const KIND_LABEL = { expo: '전시회', conference: '개발자 행사', product: '제품 공개', regulation: '규제' };
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** '2027-01-06' → '1/6(수)' */
function shortDay(day) {
  const [y, m, d] = day.split('-').map(Number);
  return `${m}/${d}(${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`;
}

function dateRange(ev) {
  if (ev.tbd || !ev.start) return '날짜 미정';
  const year = ev.start.slice(0, 4);
  return `${year}년 ${shortDay(ev.start)}${ev.end && ev.end !== ev.start ? ` ~ ${shortDay(ev.end)}` : ''}`;
}

function ddayLabel(ev) {
  if (ev.phase === 'watch') return '대기';
  if (ev.phase === 'live') return '진행 중';
  if (ev.phase === 'post') return '후속';
  if (ev.phase === 'done') return '종료';
  return ev.dday === 0 ? 'D-DAY' : `D-${ev.dday}`;
}

function DdayBadge({ ev }) {
  const hot = ev.phase === 'live' || ev.phase === 'pre' || ev.phase === 'post';
  return (
    <span
      className={`inline-flex min-w-16 shrink-0 justify-center rounded px-2 py-1 font-(family-name:--font-mono) text-xs font-semibold ${
        hot ? 'bg-(--color-stamp-red) text-(--color-paper-raised)' : 'border border-(--color-rule) text-(--color-ink-soft)'
      }`}
    >
      {ddayLabel(ev)}
    </span>
  );
}

function Tags({ ev }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5 text-[11px]">
      <span className="text-(--color-ink-faint)">{KIND_LABEL[ev.kind] || '일정'}</span>
      {ev.dateStatus === 'expected' && (
        <span className="rounded border border-(--color-signal-amber) px-1 text-(--color-signal-amber)">예상</span>
      )}
      {ev.collecting && (
        <span className="rounded bg-(--color-wire-blue)/10 px-1 font-semibold text-(--color-wire-blue)">자동 수집 중</span>
      )}
    </span>
  );
}

function EventRow({ ev, onOpen }) {
  return (
    <button
      onClick={() => onOpen(ev.id)}
      className="flex w-full items-start gap-3 rounded-lg border border-(--color-rule) bg-(--color-paper-raised) px-4 py-3 text-left transition-colors hover:border-(--color-wire-blue) cursor-pointer"
    >
      <DdayBadge ev={ev} />
      <span className="min-w-0 flex-1">
        <span className="block font-(family-name:--font-display) text-base font-semibold leading-snug text-(--color-ink)">{ev.name}</span>
        <span className="mt-0.5 block text-xs text-(--color-ink-soft)">
          {dateRange(ev)}
          {ev.place ? ` · ${ev.place}` : ''}
        </span>
        {ev.watch && <span className="mt-1 block text-xs leading-relaxed text-(--color-ink-soft)">볼 것: {ev.watch}</span>}
        <span className="mt-1.5 block">
          <Tags ev={ev} />
        </span>
      </span>
      <span aria-hidden className="self-center text-(--color-ink-faint)">›</span>
    </button>
  );
}

function SectionTitle({ children, note }) {
  return (
    <h3 className="mb-2 mt-6 flex items-baseline gap-2 border-b border-(--color-rule) pb-1.5 font-(family-name:--font-display) text-lg font-bold text-(--color-ink)">
      {children}
      {note && <span className="font-(family-name:--font-sans) text-xs font-normal text-(--color-ink-soft)">{note}</span>}
    </h3>
  );
}

function AddEventSheet({ initial, onClose, onSaved }) {
  const [form, setForm] = useState({ name: '', start: '', end: '', kind: 'product', company: '', keywords: '', dateStatus: 'expected', ...initial });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const submit = async () => {
    if (!form.name.trim()) return setError('이름을 입력해 주세요.');
    setBusy(true);
    setError('');
    try {
      await addEvent(form);
      onSaved();
    } catch (err) {
      setError(err.code === 'INVALID_DATE' ? '날짜를 확인해 주세요. 끝나는 날이 시작일보다 빠를 수 없습니다.' : err.message);
      setBusy(false);
    }
  };
  return (
    <Sheet
      title="일정 추가"
      onClose={onClose}
      footer={
        <button
          onClick={submit}
          disabled={busy}
          className="w-full rounded bg-(--color-ink) px-4 py-2.5 text-sm font-semibold text-(--color-paper) cursor-pointer disabled:opacity-50"
        >
          {busy ? '저장 중…' : '추가'}
        </button>
      }
    >
      <div className="space-y-3 px-5 py-4">
        {error && <p className="text-xs text-(--color-stamp-red)">{error}</p>}
        <label className="block">
          <span className={labelClass}>이름</span>
          <input className={inputClass} value={form.name} onChange={set('name')} placeholder="예: 아마존 가을 신제품 행사" maxLength={80} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className={labelClass}>시작일 (모르면 비움)</span>
            <input type="date" className={inputClass} value={form.start} onChange={set('start')} />
          </label>
          <label className="block">
            <span className={labelClass}>끝나는 날</span>
            <input type="date" className={inputClass} value={form.end} onChange={set('end')} />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className={labelClass}>종류</span>
            <select className={inputClass} value={form.kind} onChange={set('kind')}>
              {Object.entries(KIND_LABEL).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={labelClass}>날짜</span>
            <select className={inputClass} value={form.dateStatus} onChange={set('dateStatus')}>
              <option value="expected">예상</option>
              <option value="confirmed">확정</option>
            </select>
          </label>
        </div>
        <label className="block">
          <span className={labelClass}>기사에서 찾을 말 (쉼표로 구분)</span>
          <input className={inputClass} value={form.keywords} onChange={set('keywords')} placeholder="예: 알렉사 플러스, Alexa+" />
          <span className="mt-1 block text-[11px] text-(--color-ink-faint)">비우면 이름으로 찾습니다. 행사 2주 전부터 자동으로 수집합니다.</span>
        </label>
      </div>
    </Sheet>
  );
}

function EventList({ onOpen }) {
  const [data, setData] = useState(null);
  const [signals, setSignals] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    getEvents()
      .then((d) => alive && setData(d))
      .catch((err) => alive && setError(err.message || '일정을 불러오지 못했습니다.'));
    getEventSignals()
      .then((d) => alive && setSignals(d.items || []))
      .catch(() => alive && setSignals([]));
    return () => {
      alive = false;
    };
  }, [version]);

  if (error) return <p className="py-10 text-center text-sm text-(--color-stamp-red)">{error}</p>;
  if (!data) return <p className="py-10 text-center text-sm text-(--color-ink-soft)">일정을 불러오는 중…</p>;

  const active = data.events.filter((e) => ['pre', 'live', 'post'].includes(e.phase));
  const upcoming = data.events.filter((e) => e.phase === 'upcoming');
  const watching = data.events.filter((e) => e.phase === 'watch');
  const done = data.events.filter((e) => e.phase === 'done');
  const group = (title, list, note) =>
    list.length > 0 && (
      <>
        <SectionTitle note={note}>{title}</SectionTitle>
        <div className="space-y-2">
          {list.map((ev) => (
            <EventRow key={ev.id} ev={ev} onOpen={onOpen} />
          ))}
        </div>
      </>
    );

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs leading-relaxed text-(--color-ink-soft)">
          일정이 가까워지면 관련 뉴스를 자동으로 모읍니다(동시에 {data.maxActiveFeeds}개까지). 일정을 누르면 전·중·후 기사를 분석해 보여 줍니다.
        </p>
        <button
          onClick={() => setAdding({})}
          className="shrink-0 rounded border border-(--color-rule) px-3 py-1.5 text-xs font-medium text-(--color-ink) hover:border-(--color-wire-blue) hover:text-(--color-wire-blue) cursor-pointer"
        >
          + 일정 추가
        </button>
      </div>

      {group('지금 챙길 일정', active)}
      {group('다가오는 일정', upcoming)}
      {group('출시 대기', watching, '날짜가 정해지지 않은 것')}
      {group('지난 일정', done)}

      <SectionTitle note="최근 7일 기사에서 찾은 공개·행사 예고">새 일정 신호</SectionTitle>
      {signals === null && <p className="text-xs text-(--color-ink-soft)">찾는 중…</p>}
      {signals?.length === 0 && <p className="text-xs text-(--color-ink-soft)">지금은 새로 잡힌 일정 예고가 없습니다.</p>}
      <ul className="divide-y divide-(--color-rule)">
        {signals?.map((s) => (
          <li key={s.articleId} className="flex items-start gap-2 py-2">
            <a
              href={safeHref(s.link)}
              target="_blank"
              rel="noopener noreferrer"
              className="min-w-0 flex-1 text-sm leading-snug text-(--color-ink) hover:text-(--color-wire-blue) hover:underline"
            >
              {s.title}
              <span className="ml-1 text-[11px] text-(--color-ink-faint)">{s.source}</span>
            </a>
            <button
              onClick={() => setAdding({ name: s.title.replace(/\s+-\s+[^-]{1,30}$/, '').slice(0, 80) })}
              className="shrink-0 rounded border border-(--color-rule) px-2 py-1 text-[11px] text-(--color-wire-blue) cursor-pointer"
            >
              일정에 추가
            </button>
          </li>
        ))}
      </ul>

      {adding && (
        <AddEventSheet
          initial={adding}
          onClose={() => setAdding(null)}
          onSaved={() => {
            setAdding(null);
            setVersion((v) => v + 1);
          }}
        />
      )}
    </>
  );
}

function StatTile({ label, value, sub }) {
  return (
    <div className="rounded-lg border border-(--color-rule) bg-(--color-paper-raised) px-3 py-2.5">
      <p className="text-[11px] text-(--color-ink-soft)">{label}</p>
      <p className="font-(family-name:--font-display) text-2xl font-bold leading-tight text-(--color-ink)">{value}</p>
      {sub && <p className="text-[11px] text-(--color-ink-faint)">{sub}</p>}
    </div>
  );
}

/** 최근 14일 하루 기사 수 */
function DailyBars({ daily }) {
  const max = Math.max(1, ...daily.map((d) => d.count));
  return (
    <div>
      <div className="flex h-20 items-end gap-0.5">
        {daily.map((d) => (
          <div key={d.day} className="flex h-full flex-1 items-end" title={`${shortDay(d.day)} ${d.count}건`}>
            <div
              className="w-full rounded-t bg-(--color-wire-blue)"
              style={{ height: `${d.count ? Math.max(6, (d.count / max) * 100) : 0}%` }}
            />
          </div>
        ))}
      </div>
      <div className="flex justify-between border-t border-(--color-rule) pt-1 font-(family-name:--font-mono) text-[10px] text-(--color-ink-faint)">
        <span>{shortDay(daily[0].day)}</span>
        <span>하루 최대 {max}건</span>
        <span>{shortDay(daily[daily.length - 1].day)}</span>
      </div>
    </div>
  );
}

function RankBars({ items }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <ul className="space-y-1">
      {items.map((i) => (
        <li key={i.name} className="flex items-center gap-2 text-xs">
          <span className="w-24 shrink-0 truncate text-(--color-ink)">{i.name}</span>
          <span className="h-2 flex-1">
            <span className="block h-2 rounded-r bg-(--color-wire-blue)" style={{ width: `${(i.count / max) * 100}%` }} />
          </span>
          <span className="w-8 shrink-0 text-right font-(family-name:--font-mono) text-(--color-ink-soft)">{i.count}</span>
        </li>
      ))}
    </ul>
  );
}

/** 메시지로 보낼 요약: 많이 보도된 소식 10개 */
function briefingText(detail, items) {
  const [, m, d] = detail.today.split('-').map(Number);
  const head = `JD Times ${detail.event.name} ${ddayLabel(detail.event)} (${m}/${d} 기준)`;
  const body = items.slice(0, 10).map((a) => `${a.title}\n${shareLinkFor(SHARE_BASE, a.shortId, a.link)}`);
  return [head, '━━━━━━━━━━━━━━━━', '', body.join('\n\n')].join('\n');
}

function DateSheet({ event, onClose, onSaved }) {
  const [start, setStart] = useState(event.start || '');
  const [end, setEnd] = useState(event.end || '');
  const [status, setStatus] = useState(event.dateStatus);
  const [error, setError] = useState('');
  const save = async (patch) => {
    setError('');
    try {
      await updateEvent(event.id, patch);
      onSaved(patch);
    } catch (err) {
      setError(err.code === 'INVALID_DATE' ? '날짜를 확인해 주세요.' : err.message);
    }
  };
  return (
    <Sheet
      title="일정 수정"
      subtitle={event.name}
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <button
            onClick={() => window.confirm(`'${event.name}'을(를) 일정표에서 숨길까요?`) && save({ hidden: true })}
            className="rounded border border-(--color-rule) px-3 py-2.5 text-sm text-(--color-stamp-red) cursor-pointer"
          >
            일정표에서 숨기기
          </button>
          <button
            onClick={() => (start ? save({ start, end, dateStatus: status }) : setError('시작일을 입력해 주세요.'))}
            className="flex-1 rounded bg-(--color-ink) px-4 py-2.5 text-sm font-semibold text-(--color-paper) cursor-pointer"
          >
            저장
          </button>
        </div>
      }
    >
      <div className="space-y-3 px-5 py-4">
        {error && <p className="text-xs text-(--color-stamp-red)">{error}</p>}
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className={labelClass}>시작일</span>
            <input type="date" className={inputClass} value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className="block">
            <span className={labelClass}>끝나는 날</span>
            <input type="date" className={inputClass} value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
        </div>
        <label className="block">
          <span className={labelClass}>날짜</span>
          <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="expected">예상</option>
            <option value="confirmed">확정</option>
          </select>
        </label>
      </div>
    </Sheet>
  );
}

function EventDetail({ id, onBack }) {
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState(null);
  const [copyState, setCopyState] = useState('');
  const [copyText, setCopyText] = useState('');
  const [editing, setEditing] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    getEventDetail(id)
      .then((d) => alive && setDetail(d))
      .catch((err) => alive && setError(err.message || '불러오지 못했습니다.'));
    return () => {
      alive = false;
    };
  }, [id, version]);

  const back = (
    <button onClick={onBack} className="mb-3 text-xs text-(--color-wire-blue) cursor-pointer">
      ← 일정표
    </button>
  );
  if (error) return <>{back}<p className="py-10 text-center text-sm text-(--color-stamp-red)">{error}</p></>;
  if (!detail) return <>{back}<p className="py-10 text-center text-sm text-(--color-ink-soft)">기사를 분석하는 중…</p></>;

  const ev = detail.event;
  // 처음 보이는 탭: 지금 단계에 기사가 있으면 그 단계, 없으면 기사가 있는 가장 뒤 단계
  const fallback = ['post', 'live', 'pre'].find((k) => detail.phases[k].stories > 0) || 'pre';
  const current = tab || (detail.phases[ev.phase]?.stories ? ev.phase : fallback);
  const items = detail.phases[current].items;

  const copy = async () => {
    const text = briefingText(detail, items);
    try {
      await navigator.clipboard.writeText(text);
      setCopyState('복사됨 ✓');
      setTimeout(() => setCopyState(''), 2000);
    } catch {
      setCopyText(text);
    }
  };

  return (
    <>
      {back}
      <div className="flex items-start gap-3">
        <DdayBadge ev={ev} />
        <div className="min-w-0 flex-1">
          <h3 className="font-(family-name:--font-display) text-xl font-bold leading-snug">{ev.name}</h3>
          <p className="text-xs text-(--color-ink-soft)">
            {dateRange(ev)}
            {ev.place ? ` · ${ev.place}` : ''}
          </p>
          {ev.dateNote && <p className="text-xs text-(--color-signal-amber)">{ev.dateNote}</p>}
          <div className="mt-1">
            <Tags ev={ev} />
          </div>
        </div>
      </div>
      {ev.watch && <p className="mt-2 text-sm leading-relaxed text-(--color-ink)">볼 것: {ev.watch}</p>}
      <p className="mt-1 flex gap-3 text-xs">
        {safeHref(ev.source) && (
          <a href={safeHref(ev.source)} target="_blank" rel="noopener noreferrer" className="text-(--color-wire-blue) hover:underline">
            일정 출처
          </a>
        )}
        <button onClick={() => setEditing(true)} className="text-(--color-wire-blue) hover:underline cursor-pointer">
          날짜 수정·숨기기
        </button>
      </p>

      <div className="mt-4 grid grid-cols-3 gap-2">
        <StatTile label="모은 기사" value={detail.total} sub="최근 수집분" />
        <StatTile label="서로 다른 소식" value={detail.stories} sub="같은 내용은 묶음" />
        <StatTile label="최근 7일" value={detail.last7} sub={`그 전 7일 ${detail.prev7}`} />
      </div>

      {detail.total === 0 ? (
        <p className="py-10 text-center text-sm text-(--color-ink-soft)">
          아직 관련 기사가 없습니다. 일정이 가까워지면 자동으로 모입니다.
        </p>
      ) : (
        <>
          <SectionTitle note="최근 14일">기사 흐름</SectionTitle>
          <DailyBars daily={detail.daily} />

          <div className="grid gap-x-6 sm:grid-cols-2">
            <div>
              <SectionTitle note="소식 수">많이 나온 기업</SectionTitle>
              <RankBars items={detail.companies.slice(0, 6)} />
            </div>
            <div>
              <SectionTitle note="소식 수">많이 나온 주제</SectionTitle>
              <RankBars items={detail.topics.slice(0, 6)} />
            </div>
          </div>

          <SectionTitle note="여러 매체가 쓴 소식부터">기사</SectionTitle>
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex overflow-hidden rounded border border-(--color-rule) text-xs">
              {Object.entries(PHASE_LABEL).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setTab(key)}
                  disabled={ev.phase === 'watch' && key !== 'pre'}
                  aria-pressed={current === key}
                  className={`px-3 py-1.5 cursor-pointer disabled:cursor-default disabled:opacity-40 ${
                    current === key ? 'bg-(--color-ink) text-(--color-paper)' : 'text-(--color-ink-soft)'
                  }`}
                >
                  {label} {detail.phases[key].stories}
                </button>
              ))}
            </div>
            {items.length > 0 && (
              <button onClick={copy} className="shrink-0 rounded border border-(--color-rule) px-3 py-1.5 text-xs cursor-pointer">
                {copyState || '📋 상위 10건 복사'}
              </button>
            )}
          </div>
          {items.length === 0 && <p className="py-4 text-center text-xs text-(--color-ink-soft)">이 단계의 기사는 아직 없습니다.</p>}
          <ul className="divide-y divide-(--color-rule)">
            {items.map((a) => (
              <li key={a.articleId} className="py-2.5">
                <a
                  href={safeHref(a.link)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-(family-name:--font-display) text-[15px] font-semibold leading-snug text-(--color-ink) hover:text-(--color-wire-blue) hover:underline"
                >
                  {a.title}
                </a>
                <p className="mt-0.5 text-[11px] text-(--color-ink-soft)">
                  {shortDay(a.day)} · {a.source || '출처 미상'}
                  {a.outlets > 1 && <span className="ml-1.5 font-semibold text-(--color-stamp-red)">{a.outlets}개 매체</span>}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}

      {copyText && (
        <Sheet title="복사할 내용" onClose={() => setCopyText('')}>
          <div className="px-5 py-4">
            <textarea readOnly value={copyText} onFocus={(e) => e.target.select()} rows={16} className={inputClass} />
          </div>
        </Sheet>
      )}
      {editing && (
        <DateSheet
          event={ev}
          onClose={() => setEditing(false)}
          onSaved={(patch) => {
            setEditing(false);
            if (patch.hidden) onBack();
            else setVersion((v) => v + 1);
          }}
        />
      )}
    </>
  );
}

export default function EventRadar({ initialEventId = null }) {
  const [openId, setOpenId] = useState(initialEventId);
  const open = (id) => {
    setOpenId(id);
    window.scrollTo(0, 0);
  };
  return (
    <div className="max-w-3xl px-6 pb-10 pt-2">
      {openId ? <EventDetail key={openId} id={openId} onBack={() => open(null)} /> : <EventList onOpen={open} />}
    </div>
  );
}

/** Today News 맨 위 한 줄: 지금 챙길 일정과 다음 일정 (누르면 이벤트 레이더로) */
export function UpcomingEventsStrip({ onOpen }) {
  const [events, setEvents] = useState([]);
  useEffect(() => {
    let alive = true;
    getEvents()
      .then((d) => alive && setEvents((d.events || []).filter((e) => ['pre', 'live', 'post', 'upcoming'].includes(e.phase)).slice(0, 3)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  if (!events.length) return null;
  return (
    <div className="flex max-w-3xl items-center gap-2 overflow-x-auto px-6 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <span aria-hidden className="shrink-0 text-sm">📅</span>
      {events.map((e) => (
        <button
          key={e.id}
          onClick={() => onOpen(e.id)}
          className="flex shrink-0 items-center gap-1.5 rounded-full border border-(--color-rule) bg-(--color-paper-raised) px-3 py-1 text-xs text-(--color-ink) cursor-pointer hover:border-(--color-wire-blue)"
        >
          <span className="font-(family-name:--font-mono) font-semibold text-(--color-stamp-red)">{ddayLabel(e)}</span>
          {e.name}
        </button>
      ))}
    </div>
  );
}
