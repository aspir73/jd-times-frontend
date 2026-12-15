'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';

// 모바일 하단 탭바 — UX 시안 A "4탭 기본형" (2026-12-15)
// 회원: 홈 · 분야별 · 스크랩 · MY / 어드민: 홈 · 분야별 · 레이더 · 스크랩 · MY·관리
// 화면 폭 md(768px) 미만에서만 보인다. PC는 기존 사이드바를 그대로 쓴다.

const ICONS = {
  home: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  grid: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </>
  ),
  radar: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <path d="M12 12 18 6" />
    </>
  ),
  bookmark: <path d="M6 3h12v18l-6-4-6 4z" />,
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
    </>
  ),
};

function Tab({ icon, label, active, onClick, badge, danger }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={[
        'relative flex min-h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 text-[11px]',
        active ? 'font-bold text-(--color-wire-blue)' : danger ? 'text-(--color-stamp-red)' : 'text-(--color-ink-soft)',
      ].join(' ')}
    >
      <svg aria-hidden width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {ICONS[icon]}
      </svg>
      {label}
      {badge > 0 && (
        <span className="absolute left-1/2 top-1.5 ml-2 rounded-full bg-(--color-stamp-red) px-1.5 text-[10px] font-bold leading-4 text-white">
          {badge > 99 ? '99+' : badge}
        </span>
      )}
    </button>
  );
}

export default function MobileTabBar({
  pageMode,
  onSelectHome,
  onSelectBrowse,
  onSelectScraps,
  onSelectEvents,
  pickedCount = 0,
  isAdmin = false,
  canManageFeeds = false,
  onAddFeed,
  onManageFeeds,
}) {
  const { user, logout } = useAuth() || {};
  const [myOpen, setMyOpen] = useState(false);
  const go = (fn) => () => {
    setMyOpen(false);
    fn?.();
  };

  return (
    <>
      {myOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button type="button" aria-label="닫기" onClick={() => setMyOpen(false)} className="absolute inset-0 bg-(--color-ink)/40" />
          <div
            role="dialog"
            aria-label="MY"
            className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-(--color-rule) bg-(--color-paper-raised) px-5 pt-4"
            style={{ paddingBottom: 'calc(72px + env(safe-area-inset-bottom))' }}
          >
            {user && (
              <div className="mb-3 flex items-center gap-3">
                {user.picture ? (
                  // eslint-disable-next-line @next/next/no-img-element -- Google 프로필 사진(외부 도메인)
                  <img src={user.picture} alt="" referrerPolicy="no-referrer" className="h-10 w-10 shrink-0 rounded-full" />
                ) : (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-(--color-ink) text-(--color-paper)">
                    {(user.name || user.email || '?').slice(0, 1)}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{user.name || user.email}</p>
                  <p className="font-(family-name:--font-mono) text-[11px] text-(--color-ink-faint)">{isAdmin ? '어드민' : '회원'}</p>
                </div>
              </div>
            )}
            <div className="flex flex-col">
              {canManageFeeds && (
                <>
                  <button type="button" onClick={go(onAddFeed)} className="min-h-11 cursor-pointer border-t border-(--color-rule) text-left text-sm">+ 피드 추가</button>
                  <button type="button" onClick={go(onManageFeeds)} className="min-h-11 cursor-pointer border-t border-(--color-rule) text-left text-sm">⚙ 피드 관리</button>
                </>
              )}
              {isAdmin && (
                <Link href="/admin" className="flex min-h-11 items-center border-t border-(--color-rule) text-sm text-(--color-wire-blue)">
                  어드민 (전략 인사이트 · 회원 권한 · 통계)
                </Link>
              )}
              <button type="button" onClick={() => { setMyOpen(false); logout?.(); }} className="min-h-11 cursor-pointer border-t border-(--color-rule) text-left text-sm text-(--color-ink-soft)">로그아웃</button>
            </div>
          </div>
        </div>
      )}

      <nav
        aria-label="하단 탭"
        className="fixed inset-x-0 bottom-0 z-50 flex border-t border-(--color-rule) bg-(--color-paper-raised) px-1.5 pt-1 md:hidden"
        style={{ paddingBottom: 'max(6px, env(safe-area-inset-bottom))' }}
      >
        <Tab icon="home" label="홈" active={pageMode === 'today' && !myOpen} onClick={go(onSelectHome)} />
        <Tab icon="grid" label="분야별" active={pageMode === 'browse' && !myOpen} onClick={go(onSelectBrowse)} />
        {isAdmin && <Tab icon="radar" label="레이더" danger active={pageMode === 'events' && !myOpen} onClick={go(onSelectEvents)} />}
        {onSelectScraps && <Tab icon="bookmark" label="스크랩" badge={pickedCount} active={pageMode === 'scraps' && !myOpen} onClick={go(onSelectScraps)} />}
        <Tab icon="user" label={isAdmin ? 'MY·관리' : 'MY'} active={myOpen} onClick={() => setMyOpen((v) => !v)} />
      </nav>
    </>
  );
}
