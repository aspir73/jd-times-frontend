'use client';

/**
 * 긴급 속보 카드 + 폰 푸시 알림 켜기 (2026-12-07 사용자 요청).
 * - 백엔드가 매시 수집 후 업무 관련 긴급 속보 1건을 고른다(GET /api/admin/breaking, 대시보드 응답의 breaking에도 포함).
 *   앱이 열려 있는 동안엔 3분마다 다시 확인해 새 속보가 바로 보이게 한다.
 * - '알림 켜기'를 한 번 누르면 이 기기의 브라우저 푸시 구독을 서버에 등록한다. 새 속보가 감지되면 서버가 알림을 보낸다.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { safeHref, shareLinkFor } from '@/lib/safeLink';
import { SHARE_BASE, getBreaking, subscribePush, unsubscribePush, testPush } from '@/lib/api';
import Sheet from '@/components/feeds/Sheet';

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

// 알림이 안 켜질 때 폰에서 확인할 곳 (2026-12-11: 갤럭시 폰에서 종을 눌러도 아무 반응이 없던 문제)
const PERMISSION_HELP =
  '폰 설정 → 애플리케이션 → 사용 중인 브라우저(또는 JD Times) → 알림을 허용하고, 브라우저 설정의 사이트 알림에서도 news.lifedeck.dev를 허용해 주세요.';

/** 브라우저가 답을 주지 않아 버튼이 멈춘 채로 남지 않게, ms가 지나면 message로 실패 처리 */
function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function serviceWorkerReady() {
  return withTimeout(navigator.serviceWorker.ready, 10000, '앱 준비가 끝나지 않았습니다. 앱을 완전히 닫았다가 다시 열어 주세요.');
}

/** 이 기기의 알림 상태: unsupported | denied | on | off */
async function currentPushState() {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  try {
    const reg = await navigator.serviceWorker.ready;
    return (await reg.pushManager.getSubscription()) ? 'on' : 'off';
  } catch {
    return 'off';
  }
}

const noSubscribe = () => () => {};

function timeAgo(ms) {
  if (!ms) return '';
  const min = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (min < 1) return '방금 감지';
  if (min < 60) return `${min}분 전 감지`;
  return `${Math.floor(min / 60)}시간 ${min % 60}분 전 감지`;
}

/** 알림 켜기/끄기 버튼 — 속보가 없으면 카드가 통째로 안 보이므로 맨 위 앱 바에 종 아이콘으로 따로 둔다 */
export function PushToggle() {
  const [state, setState] = useState('checking'); // checking | unsupported | off | on | denied | busy
  const [msg, setMsg] = useState('');
  const [vapidKey, setVapidKey] = useState(null);

  useEffect(() => {
    getBreaking()
      .then((r) => setVapidKey(r?.vapidPublicKey || null))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    currentPushState().then((next) => alive && setState(next));
    return () => {
      alive = false;
    };
  }, []);

  const enable = async () => {
    if (!vapidKey) return setMsg('서버 알림 설정을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
    setState('busy');
    setMsg('알림을 켜는 중…');
    try {
      const perm = await withTimeout(Notification.requestPermission(), 30000, `알림 허용 창에 응답이 없습니다. ${PERMISSION_HELP}`);
      if (perm !== 'granted') {
        setState(perm === 'denied' ? 'denied' : 'off');
        setMsg(`알림 권한이 허용되지 않았습니다. ${PERMISSION_HELP}`);
        return;
      }
      const reg = await serviceWorkerReady();
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await withTimeout(
          reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(vapidKey) }),
          20000,
          `알림 등록에 응답이 없습니다. ${PERMISSION_HELP}`
        );
      }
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
    setMsg('알림을 끄는 중…');
    try {
      const reg = await serviceWorkerReady();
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

  // 맨 위 앱 바의 종 아이콘 (2026-12-08 시안 A · 한 줄 툴바). 안내 문구는 아이콘 아래 작은 말풍선으로 잠깐 보여 준다.
  const on = state === 'on';
  const blocked = state === 'denied' || state === 'unsupported';
  const label = on
    ? '속보 알림 켜짐 (누르면 끄기)'
    : state === 'denied'
      ? '알림이 차단돼 있어요'
      : state === 'unsupported'
        ? '이 브라우저는 푸시 알림을 지원하지 않아요'
        : '속보 알림 켜기';
  const onClick = () => {
    if (on) return disable();
    if (state === 'denied') return setMsg(`알림이 차단돼 있어요. ${PERMISSION_HELP}`);
    if (state === 'unsupported') return setMsg('이 브라우저는 푸시 알림을 지원하지 않습니다 (홈 화면에 설치한 앱에서 켜 주세요)');
    return enable();
  };

  useEffect(() => {
    if (!msg) return undefined;
    const t = setTimeout(() => setMsg(''), Math.max(5000, msg.length * 120)); // 긴 안내는 더 오래
    return () => clearTimeout(t);
  }, [msg]);

  if (state === 'checking') return <span className="inline-block h-11 w-11" aria-hidden />;

  return (
    <div className="relative">
      <button
        onClick={onClick}
        disabled={state === 'busy'}
        aria-label={label}
        aria-pressed={on}
        title={label}
        className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
          on ? 'text-(--color-stamp-red) hover:bg-(--color-stamp-red)/5' : 'text-(--color-ink-soft) hover:bg-(--color-ink)/5 hover:text-(--color-ink)'
        } ${blocked ? 'opacity-60' : ''}`}
      >
        <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
          {!on && <path d="M3 3l18 18" />}
        </svg>
      </button>
      {msg && (
        <span role="status" className="absolute right-0 top-full z-20 mt-1 w-56 rounded-lg border border-(--color-rule) bg-(--color-paper-raised) px-3 py-2 text-xs leading-relaxed text-(--color-ink) shadow-sm">
          {msg}
        </span>
      )}
    </div>
  );
}

/** ms epoch → '12/10 13:05' (KST) */
function shortDateTimeMs(ms) {
  if (!ms) return '';
  const t = new Date(ms + 9 * 3600 * 1000);
  const hh = String(t.getUTCHours()).padStart(2, '0');
  const mm = String(t.getUTCMinutes()).padStart(2, '0');
  return `${t.getUTCMonth() + 1}/${t.getUTCDate()} ${hh}:${mm}`;
}

/**
 * 메시지 전송용 속보 문구 (2026-12-10 사용자 요청) — 관련 보도가 여러 건이어도 대표 기사 1건만.
 * 대표 기사는 서버가 신뢰도 높은 매체의 내용이 충실한 기사로 골라 준다(representative). 없으면 카드의 맨 위 기사.
 *   JD Times 속보 (12/10 13:05)
 *   ━━━━━━━━━━━━━━━━
 *   기사 제목
 *   링크
 */
function formatBreakingMessage(item) {
  const head = `JD Times 속보 (${shortDateTimeMs(item.detectedAt)})`;
  const a = item.representative || item;
  return [head, '━━━━━━━━━━━━━━━━', '', a.title, shareLinkFor(SHARE_BASE, a.shortId, a.link)].filter((l) => l !== undefined && l !== null).join('\n');
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

/** 복사 아이콘 → 클립보드에 복사하고 팝업으로 복사된 내용을 보여 준다 (2026-12-10 사용자 요청) */
function CopyBreakingButton({ item }) {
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
    const value = formatBreakingMessage(item);
    setText(value);
    setStatus('');
    copy(value);
  };

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label="속보 메시지용으로 복사"
        title="메시지용으로 복사"
        className="inline-flex min-h-8 items-center gap-1 rounded border border-(--color-stamp-red)/30 px-2.5 text-xs font-medium text-(--color-ink-soft) hover:border-(--color-stamp-red) hover:text-(--color-stamp-red) transition-colors cursor-pointer"
      >
        <CopyIcon />
        복사
      </button>
      {text !== null && (
        <Sheet
          title="메시지용 복사"
          subtitle={`대표 기사 1건${item.representative?.source ? ` · ${item.representative.source}` : ''}`}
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

export default function BreakingNews({ initial }) {
  const [breaking, setBreaking] = useState(initial ?? null);
  const [dismissedNow, setDismissed] = useState('');
  const storedDismissed = useSyncExternalStore(noSubscribe, readDismissed, () => '');
  const dismissed = dismissedNow || storedDismissed;

  // 부모(대시보드 응답)가 새 값을 주면 그것으로 바꾼다
  const [seenInitial, setSeenInitial] = useState(initial);
  if (initial !== seenInitial) {
    setSeenInitial(initial);
    if (initial !== undefined) setBreaking(initial);
  }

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

  const refresh = useCallback(() => {
    getBreaking()
      .then((r) => setBreaking(r?.breaking || null))
      .catch(() => {
        // 실패해도 기존 카드 유지
      });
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

  // 속보가 없거나 닫았으면 이 항목을 통째로 숨긴다 (2026-12-07 사용자 요청)
  if (!visible) return null;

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
        {visible && <CopyBreakingButton item={visible} />}
      </div>

      {visible && (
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
      )}
    </div>
  );
}
