'use client';

import { useEffect } from 'react';

/**
 * 삼성 인터넷으로 설치한 앱(홈 화면 웹 앱)에서 기사 링크를 누르면 앱 안 창이 아니라 삼성 인터넷 브라우저로 연다 (2026-12-07 사용자 요청).
 *
 * 사용자 갤럭시 폰에서 직접 시험한 결과(2026-12-07):
 *   - samsunginternet://open?url=…, intent://…(삼성 인터넷 지정 / 기본 브라우저) → 셋 다 아무 반응 없음 (앱이 막음)
 *   - 새 창(target=_blank) → 앱 안 창으로 열림
 *   - 같은 창에서 앱 범위 밖 주소로 이동 → 삼성 인터넷 브라우저로 열림  ← 이 방식을 쓴다
 * 그래서 삼성 인터넷 앱 모드일 때만 외부 링크의 새 창 열기를 막고 같은 창 이동으로 바꾼다.
 * 다른 브라우저·PC·일반 탭에서는 아무것도 바꾸지 않는다 (Chrome 앱은 같은 창 이동이 앱 안에 열려 오히려 불편).
 * 문서 전체 클릭을 한 곳에서 처리하므로 기사 링크마다 고칠 필요가 없고, 읽음 표시 같은 원래 onClick은 그대로 실행된다.
 */
function isSamsungInternetApp() {
  if (typeof window === 'undefined') return false;
  const installed =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: minimal-ui)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches;
  return Boolean(installed) && /SamsungBrowser/i.test(navigator.userAgent || '');
}

export default function ExternalLinkHandler() {
  useEffect(() => {
    if (!isSamsungInternetApp()) return undefined;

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
      e.preventDefault(); // 새 창(앱 안 창) 대신 같은 창 이동 → 삼성 인터넷이 브라우저로 넘긴다. 전파는 그대로라 onClick은 실행됨
      window.location.href = url.href;
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
  return null;
}
