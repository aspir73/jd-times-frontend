'use client';

/**
 * 긴급 속보 카드 + 폰 푸시 알림 켜기 (2026-12-07 사용자 요청).
 * - 백엔드가 매시 수집 후 업무 관련 긴급 속보 1건을 고른다(GET /api/admin/breaking, 대시보드 응답의 breaking에도 포함).
 *   앱이 열려 있는 동안엔 3분마다 다시 확인해 새 속보가 바로 보이게 한다.
 * - '알림 켜기'를 한 번 누르면 이 기기의 브라우저 푸시 구독을 서버에 등록한다. 새 속보가 감지되면 서버가 알림을 보낸다.
 */
import { useCallback, useEffect, useState } from 'react';
import { safeHref } from '@/lib/safeLink';
import { getBreaking, subscribePush, unsubscribePush, testPush } from '@/lib/api';

const POLL_MS = 3 * 60 * 1000;
// 닫은 속보는 사건별(detectedAt — 같은 사건이 갱신돼도 유지, 새 사건이면 바뀜)로 이 기기에 기억한다 (2026-12-07 사용자 요청)
const DISMISS_KEY = 'jdt:breaking-dismissed';

function readDismissed() {
  try {
    return localStorage.getItem(DISMISS_KEY) || '';
  } catch {
    return '';
  }
}

function b64urlToBytes(str) {
  const s = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function pushSupported() {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function timeAgo(ms) {
  if (!ms) return '';
  const min = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (min < 1) return '방금 감지';
  if (min < 60) return `${min}분 전 감지`;
  return `${Math.floor(min / 60)}시간 ${min % 60}분 전 감지`;
}

/** 알림 켜기/끄기 버튼 */
function PushToggle({ vapidKey }) {
  const [state, setState] = useState('checking'); // checking | unsupported | off | on | denied | busy
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!pushSupported()) return setState('unsupported');
    if (Notification.permission === 'denied') return setState('denied');
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setState(sub ? 'on' : 'off'))
      .catch(() => setState('off'));
  }, []);

  const enable = async () => {
    if (!vapidKey) return setMsg('서버 알림 설정을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
    setState('busy');
    setMsg('');
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        setState(perm === 'denied' ? 'denied' : 'off');
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(vapidKey) });
      await subscribePush(sub.toJSON());
      setState('on');
      const r = await testPush().catch(() => null);
      setMsg(r?.sent ? '알림을 켰습니다. 확인용 알림을 보냈어요.' : '알림을 켰습니다.');
    } catch (err) {
      setState('off');
      setMsg(`알림을 켜지 못했습니다: ${err?.message || err}`);
    }
  };

  const disable = async () => {
    setState('busy');
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await unsubscribePush(sub.endpoint).catch(() => {});
        await sub.unsubscribe();
      }
      setState('off');
      setMsg('알림을 껐습니다.');
    } catch (err) {
      setState('on');
      setMsg(`알림을 끄지 못했습니다: ${err?.message || err}`);
    }
  };

  const base =
    'min-h-8 rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default';
  let button = null;
  if (state === 'on') {
    button = (
      <button onClick={disable} className={`${base} border-(--color-stamp-red)/40 text-(--color-stamp-red) hover:bg-(--color-stamp-red)/5`}>
        🔔 속보 알림 켜짐
      </button>
    );
  } else if (state === 'off' || state === 'busy') {
    button = (
      <button
        onClick={enable}
        disabled={state === 'busy'}
        className={`${base} border-(--color-rule) text-(--color-ink) hover:border-(--color-stamp-red) hover:text-(--color-stamp-red)`}
      >
        🔕 속보 알림 켜기
      </button>
    );
  } else if (state === 'denied') {
    button = <span className="text-xs text-(--color-ink-soft)">알림이 차단돼 있어요 — 브라우저 설정에서 이 사이트 알림을 허용해 주세요</span>;
  } else if (state === 'unsupported') {
    button = <span className="text-xs text-(--color-ink-soft)">이 브라우저는 푸시 알림을 지원하지 않습니다 (홈 화면에 설치한 앱에서 켜 주세요)</span>;
  }

  return (
    <div className="flex flex-col items-end gap-1">
      {button}
      {msg && <span className="text-[11px] text-(--color-ink-soft)">{msg}</span>}
    </div>
  );
}

export default function BreakingNews({ initial }) {
  const [breaking, setBreaking] = useState(initial ?? null);
  const [vapidKey, setVapidKey] = useState(null);
  const [dismissed, setDismissed] = useState('');

  useEffect(() => setDismissed(readDismissed()), []);

  const eventKey = breaking ? String(breaking.detectedAt || breaking.articleId || breaking.link || '') : '';
  const visible = breaking && eventKey !== dismissed ? breaking : null;

  const dismiss = () => {
    setDismissed(eventKey);
    try {
      localStorage.setItem(DISMISS_KEY, eventKey);
    } catch {
      // 저장 못 해도 이번 화면에선 숨김
    }
  };

  useEffect(() => {
    if (initial !== undefined) setBreaking(initial);
  }, [initial]);

  const refresh = useCallback(async () => {
    try {
      const r = await getBreaking();
      setBreaking(r?.breaking || null);
      setVapidKey(r?.vapidPublicKey || null);
    } catch {
      // 실패해도 기존 카드 유지
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, POLL_MS);
    const onVisible = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-(family-name:--font-display) text-lg font-bold text-(--color-stamp-red)">
          <span className="relative flex h-2.5 w-2.5" aria-hidden>
            {visible && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-(--color-stamp-red) opacity-60" />}
            <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${visible ? 'bg-(--color-stamp-red)' : 'bg-(--color-rule)'}`} />
          </span>
          긴급 속보
        </h2>
        <PushToggle vapidKey={vapidKey} />
      </div>

      {visible ? (
        <div className="relative rounded-xl border-2 border-(--color-stamp-red) bg-(--color-stamp-red)/5 px-4 py-4 pr-11 sm:px-5 sm:pr-12">
          <button
            type="button"
            onClick={dismiss}
            aria-label="이 속보 닫기"
            title="닫기 — 이 사건은 다시 표시하지 않고, 새 속보가 오면 다시 나타납니다"
            className="absolute right-2 top-2 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-lg leading-none text-(--color-ink-soft) hover:bg-(--color-stamp-red)/10 hover:text-(--color-stamp-red)"
          >
            ✕
          </button>
          <a
            href={safeHref(visible.link)}
            target="_blank"
            rel="noopener noreferrer"
            className="block font-(family-name:--font-display) text-lg sm:text-xl font-bold leading-snug text-(--color-ink) hover:text-(--color-stamp-red) hover:underline"
          >
            {visible.title}
          </a>
          <p className="mt-1.5 text-xs text-(--color-ink-soft)">
            {[visible.source, visible.outlets > 1 ? `${visible.outlets}개 매체 보도` : null, timeAgo(visible.detectedAt)]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {visible.related?.length > 0 && (
            <ul className="mt-3 space-y-1.5 border-t border-(--color-stamp-red)/20 pt-2.5">
              {visible.related.map((r) => (
                <li key={r.link} className="text-sm leading-snug">
                  <a
                    href={safeHref(r.link)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-(--color-ink) hover:text-(--color-stamp-red) hover:underline"
                  >
                    {r.title}
                  </a>
                  {r.source && <span className="ml-1.5 text-xs text-(--color-ink-soft)">{r.source}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : breaking ? (
        <p className="rounded-xl border border-dashed border-(--color-rule) px-4 py-3 text-sm text-(--color-ink-soft)">
          닫은 속보입니다. 새 속보가 감지되면 다시 표시됩니다.{' '}
          <button type="button" onClick={() => { setDismissed(''); try { localStorage.removeItem(DISMISS_KEY); } catch {} }} className="cursor-pointer underline hover:text-(--color-stamp-red)">
            다시 보기
          </button>
        </p>
      ) : (
        <p className="rounded-xl border border-dashed border-(--color-rule) px-4 py-3 text-sm text-(--color-ink-soft)">
          지금은 긴급 속보가 없습니다. 매시 수집 후 업무 관련 속보(삼성·LG, 스마트홈, 클라우드·데이터센터, 빅테크·중국 AI, 대형 해킹·장애)를 확인합니다.
        </p>
      )}
    </div>
  );
}
