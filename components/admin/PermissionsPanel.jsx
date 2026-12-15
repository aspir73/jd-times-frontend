'use client';

import { useEffect, useState } from 'react';
import { getMemberPermissions, saveMemberPermissions } from '@/lib/api';

const HINTS = {
  feeds: '켜면 회원이 사이드바에서 자기 피드를 추가·수정·삭제할 수 있습니다.',
  copyTop: '켜면 회원 화면의 "꼭 볼 기사" 옆에 메시지용 복사 버튼이 나옵니다.',
  insights: '켜면 회원이 "꼭 볼 기사"의 "전략 인사이트 보기"(핵심 요약·시사점)를 펼쳐 볼 수 있습니다.',
  breakingPush: '켜면 회원이 긴급 속보 카드를 보고, 속보 푸시 알림을 켤 수 있습니다.',
  scraps: '켜면 회원이 기사를 스크랩하고 "내 스크랩"에서 순서·삭제를 관리할 수 있습니다.',
};

/** 일반 회원에게 줄 기능을 체크박스로 켜고 끄는 화면 (어드민 계정은 항상 전부 사용) */
export default function PermissionsPanel() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busyKey, setBusyKey] = useState('');

  useEffect(() => {
    let alive = true;
    getMemberPermissions()
      .then((r) => alive && setData(r))
      .catch((e) => alive && setError(e.message || '불러오지 못했습니다.'));
    return () => {
      alive = false;
    };
  }, []);

  const toggle = async (key, value) => {
    setBusyKey(key);
    setError('');
    try {
      setData(await saveMemberPermissions({ [key]: value }));
    } catch (e) {
      setError(e.message || '저장하지 못했습니다.');
    } finally {
      setBusyKey('');
    }
  };

  return (
    <section className="max-w-2xl space-y-4">
      <div>
        <h2 className="font-(family-name:--font-display) text-lg font-bold">회원 기능 권한</h2>
        <p className="mt-1 text-sm text-(--color-ink-soft)">
          일반 회원에게 줄 기능을 고릅니다. 체크하면 바로 저장되고, 회원이 앱을 새로 열면 적용됩니다. 어드민 계정은 항상 모든 기능을 씁니다.
        </p>
      </div>
      {error && <p className="rounded border border-(--color-stamp-red)/40 bg-(--color-stamp-red)/5 px-3 py-2 text-sm text-(--color-stamp-red)">{error}</p>}
      {!data && !error && <p className="text-sm text-(--color-ink-soft)">불러오는 중…</p>}
      {data && (
        <ul className="divide-y divide-(--color-rule) rounded-lg border border-(--color-rule) bg-(--color-paper-raised)">
          {data.defs.map((d) => (
            <li key={d.key}>
              <label className="flex cursor-pointer items-start gap-3 px-4 py-3">
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 cursor-pointer"
                  checked={!!data.permissions[d.key]}
                  disabled={busyKey === d.key}
                  onChange={(e) => toggle(d.key, e.target.checked)}
                />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{d.label}</span>
                  <span className="block text-xs text-(--color-ink-soft)">{HINTS[d.key]}</span>
                  <span className="block text-[11px] text-(--color-ink-faint)">기본값: {d.default ? '켜짐' : '꺼짐'}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
