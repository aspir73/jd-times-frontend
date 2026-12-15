'use client';

import { useEffect, useMemo, useState } from 'react';
import { getShortLinkStats } from '@/lib/api';
import { buttonClass, formatRelative } from './adminUtils';

const RANGES = [7, 30, 90];

/** 최근 n일(KST) 날짜 목록 — 클릭 없는 날도 0으로 채워 막대 간격이 시간에 비례하게 */
function lastDaysKst(n) {
  const todayKst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(todayKst);
    d.setUTCDate(d.getUTCDate() - (n - 1 - i));
    return d.toISOString().slice(0, 10);
  });
}

function StatTile({ label, value, sub }) {
  return (
    <div className="rounded-lg border border-(--color-rule) bg-(--color-paper-raised) px-4 py-3">
      <p className="text-xs text-(--color-ink-soft)">{label}</p>
      <p className="font-(family-name:--font-display) text-2xl font-bold mt-0.5">{value.toLocaleString('ko-KR')}</p>
      {sub && <p className="text-[11px] text-(--color-ink-faint) mt-0.5">{sub}</p>}
    </div>
  );
}

/** 일별 사람 클릭 막대 (단일 시리즈 — 봇 클릭은 툴팁에만 표시) */
function DailyClicks({ days, daily }) {
  const [hover, setHover] = useState(null);
  const data = useMemo(() => {
    const byDay = new Map(daily.map((d) => [d.day, d]));
    return lastDaysKst(days).map((day) => ({
      day,
      human: byDay.get(day)?.human_clicks ?? 0,
      bot: byDay.get(day)?.bot_clicks ?? 0,
    }));
  }, [days, daily]);
  const max = Math.max(1, ...data.map((d) => d.human));
  const shortDay = (day) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;

  return (
    <div className="rounded-lg border border-(--color-rule) bg-(--color-paper-raised) px-4 py-3">
      <h3 className="text-sm font-semibold mb-3">일별 사람 클릭</h3>
      <div className="relative">
        <div className="flex items-end h-36 border-b border-(--color-ink-faint)/60" onMouseLeave={() => setHover(null)}>
          {data.map((d, i) => (
            <div
              key={d.day}
              className="relative flex-1 h-full flex items-end px-px cursor-default"
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              tabIndex={0}
              aria-label={`${d.day} 사람 클릭 ${d.human}회`}
            >
              {hover === i && <div className="absolute inset-0 bg-(--color-ink)/5" />}
              <div
                className="relative w-full rounded-t-[4px] bg-(--color-wire-blue)"
                style={{ height: d.human > 0 ? `${Math.max(2, (d.human / max) * 100)}%` : 0 }}
              />
            </div>
          ))}
        </div>
        <div className="flex justify-between mt-1 text-[10px] text-(--color-ink-faint) font-(family-name:--font-mono)">
          <span>{shortDay(data[0].day)}</span>
          <span>{shortDay(data[Math.floor(days / 2)].day)}</span>
          <span>{shortDay(data[days - 1].day)}</span>
        </div>
        <span className="absolute -top-1 left-0 text-[10px] text-(--color-ink-faint) font-(family-name:--font-mono)">최대 {max}</span>
        {hover !== null && (
          <div
            className="pointer-events-none absolute -top-9 z-10 -translate-x-1/2 whitespace-nowrap rounded border border-(--color-rule) bg-(--color-paper) px-2 py-1 text-[11px] shadow-sm"
            style={{ left: `${((hover + 0.5) / days) * 100}%` }}
          >
            <span className="text-(--color-ink-soft)">{data[hover].day}</span>{' '}
            <span className="font-semibold">{data[hover].human}회</span>
            <span className="text-(--color-ink-faint)"> · 미리보기 봇 {data[hover].bot}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ClicksPanel() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    getShortLinkStats({ days, limit: 50 })
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError('');
      })
      .catch((err) => alive && setError(err.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [days]);

  if (error) return <p className="text-sm text-(--color-stamp-red)">{error}</p>;
  if (!data) return <p className="text-sm text-(--color-ink-soft) py-10 text-center">클릭 통계를 불러오는 중…</p>;

  const ranked = data.items.filter((i) => i.human_clicks > 0);
  const botOnly = data.items.length - ranked.length;
  const topDay = [...data.daily].sort((a, b) => b.human_clicks - a.human_clicks)[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-(--color-ink-faint) max-w-xl">
          메시지로 공유한 짧은 링크(news-api…/s/…)를 열어 본 횟수입니다. 메신저 링크 미리보기 같은 봇은 &lsquo;봇&rsquo;으로 따로 세어 순위에서 뺍니다.
          같은 브라우저가 1시간 안에 다시 누른 클릭은 세지 않고, 같은 기사를 같은 종류의 앱이 10초 안에 연달아 연 것(대화방 미리보기)은 1번으로 셉니다.
        </p>
        <div className="flex gap-1">
          {RANGES.map((r) => (
            <button
              key={r}
              onClick={() => {
                setLoading(true);
                setDays(r);
              }}
              className={[buttonClass, days === r ? 'bg-(--color-ink)/10 font-semibold text-(--color-ink)' : ''].join(' ')}
            >
              최근 {r}일
            </button>
          ))}
        </div>
      </div>

      {/* 회차별: '꼭 볼 기사 복사' 메시지 링크(?r=)로 열린 횟수 — 07:00·12:30·16:30 */}
      <div>
        <h3 className="mb-1.5 text-sm font-semibold">회차별 클릭 (꼭 볼 기사 복사 메시지)</h3>
        {(data.byRun || []).length === 0 ? (
          <p className="text-xs text-(--color-ink-soft)">아직 회차 표시가 붙은 클릭이 없습니다. 2026-12-16 07:00 선정분부터 복사한 메시지의 링크로 집계됩니다.</p>
        ) : (
          <table className="w-full max-w-md text-sm">
            <thead>
              <tr className="border-b border-(--color-rule) text-left text-xs text-(--color-ink-soft)">
                <th className="py-1 font-medium">날짜</th>
                <th className="py-1 font-medium">회차</th>
                <th className="py-1 text-right font-medium">사람 클릭</th>
                <th className="py-1 text-right font-medium">봇</th>
              </tr>
            </thead>
            <tbody>
              {data.byRun.map((r) => (
                <tr key={`${r.day}-${r.run}`} className="border-b border-(--color-rule)/60">
                  <td className="py-1">{r.day}</td>
                  <td className="py-1">{`${r.run.slice(0, 2)}:${r.run.slice(2)}`}</td>
                  <td className="py-1 text-right font-semibold">{r.human_clicks}</td>
                  <td className="py-1 text-right text-(--color-ink-faint)">{r.bot_clicks}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className={['grid grid-cols-2 lg:grid-cols-4 gap-3', loading ? 'opacity-60' : ''].join(' ')}>
        <StatTile label="사람 클릭" value={data.totals.human} sub={`최근 ${data.days}일`} />
        <StatTile label="클릭된 기사" value={ranked.length} sub={botOnly > 0 ? `봇만 열어 본 기사 ${botOnly}건 제외` : '사람이 연 기사'} />
        <StatTile
          label="기사당 평균"
          value={ranked.length ? Math.round((data.totals.human / ranked.length) * 10) / 10 : 0}
          sub="사람 클릭 / 클릭된 기사"
        />
        <StatTile label="미리보기 봇" value={data.totals.bot} sub={topDay ? `가장 많은 날 ${topDay.day.slice(5)} (${topDay.human_clicks}회)` : '아직 클릭 없음'} />
      </div>

      <DailyClicks days={data.days} daily={data.daily} />

      <div className="rounded-lg border border-(--color-rule) bg-(--color-paper-raised) px-4 py-3">
        <h3 className="text-sm font-semibold mb-2">인기 기사 (사람 클릭순)</h3>
        {ranked.length === 0 ? (
          <p className="text-sm text-(--color-ink-soft) py-6 text-center">
            아직 사람 클릭이 없습니다. 꼭 볼 기사를 메시지로 공유하면 여기에 쌓입니다.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-(--color-ink-faint) text-left">
                  <th className="font-medium py-1 pr-2 w-8">#</th>
                  <th className="font-medium py-1 pr-2">기사</th>
                  <th className="font-medium py-1 pr-2 text-right whitespace-nowrap">클릭</th>
                  <th className="font-medium py-1 pr-2 text-right whitespace-nowrap">봇</th>
                  <th className="font-medium py-1 text-right whitespace-nowrap">마지막</th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((it, i) => (
                  <tr key={it.article_id} className="border-t border-(--color-rule) align-top">
                    <td className="py-1.5 pr-2 font-(family-name:--font-mono) text-(--color-ink-faint)">{i + 1}</td>
                    <td className="py-1.5 pr-2">
                      <span>{it.title || '(보관되지 않은 기사)'}</span>
                      {it.source && <span className="text-(--color-ink-faint)"> · {it.source}</span>}
                    </td>
                    <td className="py-1.5 pr-2 text-right font-(family-name:--font-mono) font-semibold">{it.human_clicks}</td>
                    <td className="py-1.5 pr-2 text-right font-(family-name:--font-mono) text-(--color-ink-faint)">{it.bot_clicks}</td>
                    <td className="py-1.5 text-right whitespace-nowrap text-(--color-ink-faint)">{formatRelative(it.last_click)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
