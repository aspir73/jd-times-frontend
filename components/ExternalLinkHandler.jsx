'use client';

import { useEffect } from 'react';

/**
 * 설치한 앱(홈 화면 PWA)에서 기사 링크를 누르면 앱 안 브라우저 창이 아니라 폰의 기본 브라우저로 연다 (2026-12-07 사용자 요청).
 * - 안드로이드: 앱 안에서는 링크가 Chrome 커스텀 탭(앱 위에 뜨는 창)으로 열린다 → intent:// 주소로 바꿔
 *   기본 브라우저(삼성 인터넷·Chrome 등 사용자가 정한 것)로 넘긴다. 열 수 없으면 S.browser_fallback_url로 그대로 연다.
 * - 아이폰: 앱 안 Safari 창으로 열린다 → x-safari-https:// 로 Safari 앱을 연다(iOS 17+).
 *   iOS는 웹에서 '기본 브라우저'를 지정해 열 방법이 없어 Safari로 연다. 안 열리면(구버전) 원래대로 새 창.
 * - 일반 브라우저나 PC 앱에서는 아무것도 바꾸지 않는다 (이미 브라우저 탭으로 열림).
 * 문서 전체 클릭을 한 곳에서 처리하므로 기사 링크마다 고칠 필요가 없다. 읽음 표시 같은 원래 onClick은 그대로 실행된다.
 */
function isInstalledApp() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: window-controls-overlay)').matches ||
    window.navigator.standalone === true
  );
}

function platform() {
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'android';
  if (/iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  return 'other';
}

export function androidIntentUrl(href) {
  const u = new URL(href);
  const scheme = u.protocol.replace(':', '');
  return (
    `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${scheme};` +
    'action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;' +
    `S.browser_fallback_url=${encodeURIComponent(href)};end`
  );
}

export default function ExternalLinkHandler() {
  useEffect(() => {
    if (!isInstalledApp()) return undefined;
    const os = platform();
    if (os === 'other') return undefined;

    const onClick = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!a) return;
      let url;
      try {
        url = new URL(a.href, window.location.href);
      } catch {
        return;
      }
      if (!/^https?:$/.test(url.protocol) || url.origin === window.location.origin) return;

      e.preventDefault(); // 이동만 막는다 — 전파는 그대로라 React onClick(읽음 처리 등)은 실행됨
      const href = url.href;
      if (os === 'android') {
        window.location.href = androidIntentUrl(href);
      } else {
        window.location.href = href.replace(/^http(s?):\/\//, 'x-safari-http$1://');
        setTimeout(() => {
          if (document.visibilityState === 'visible') window.open(href, '_blank', 'noopener');
        }, 700);
      }
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
  return null;
}
