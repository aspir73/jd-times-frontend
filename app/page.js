'use client';

import { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import Sidebar from '@/components/Sidebar';
import MobileTabBar from '@/components/MobileTabBar';
import { groupFeedsByDomain } from '@/lib/category';
import FilterBar from '@/components/FilterBar';
import SearchFilters from '@/components/SearchFilters';
import Toolbar from '@/components/Toolbar';
import SelectionBar from '@/components/SelectionBar';
import ClusterCard from '@/components/ClusterCard';
import ClusterListItem from '@/components/ClusterListItem';
import TodayNews from '@/components/TodayNews';
import CeoReport from '@/components/CeoReport';
import EventRadar, { UpcomingEventsStrip } from '@/components/EventRadar';
import TodayDashboard from '@/components/TodayDashboard';
import { PushToggle } from '@/components/BreakingNews';
import { useAuth } from '@/components/AuthProvider';
import FeedManagerSheet from '@/components/feeds/FeedManagerSheet';
import { inDomain, sortCategories } from '@/lib/category';
import {
  getFeeds,
  getClusters,
  getCeoReport,
  getTodayDashboard,
  createFeed,
  updateFeed,
  deleteFeed,
  setMemberFeedVisible,
  setArticleStatus,
  bulkSetArticleStatus,
  addPick,
  removePick,
  reorderPicks,
  getPicks,
} from '@/lib/api';

const CEO_REPORT_DAYS = 14; // Top 10 전략 인사이트 화면에서 보여줄 최근 날짜 수

const VIEW_MODE_KEY = 'jdtimes:viewMode';
const DEFAULT_FILTER = 'UNREAD'; // 기본 탭: 첫 진입 & "전체 새로고침" 시
const DEFAULT_PERIOD = '12'; // 기본 표시 기간: 오늘(12시간) — 첫 로드 & "전체 새로고침" 시 이 값으로

function flattenArticles(cluster) {
  return [cluster.primaryArticle, ...cluster.relatedArticles];
}

const DASHBOARD_CACHE_KEY = 'jdt:today-dashboard';

function stripInsightsLocal(data) {
  const cut = (run) => (run?.top ? { ...run, top: run.top.map(({ insight, ...rest }) => rest) } : run);
  return { ...data, run: cut(data.run), runs: data.runs?.map(cut) };
}

export default function Home() {
  const [feeds, setFeeds] = useState([]);
  const [clusters, setClusters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);
  // "전체 새로고침"이 기간을 기본값(DEFAULT_PERIOD)으로 바꾸면서 이미 강제 재조회를 트리거했을 때,
  // 아래 기간-변경 감지 effect가 또 한 번(force 없이) 중복 조회하지 않도록 건너뛰는 플래그
  const skipNextPeriodEffectRef = useRef(false);

  const [selected, setSelected] = useState({ type: 'all' });
  // 앱 첫 화면은 Today News (사용자 요청, 2026-12-06). 피드 기사(loadData)는 뒤에서 함께 불러 둔다.
  // 'browse' | 'today' | 'scraps' | 'ceo' | 'events'
  // - today: 브리핑 대시보드(어드민만 — 데이터가 /api/admin/today-dashboard). 내 스크랩은 2026-12-08 별도 메뉴(scraps)로 분리.
  // - ceo 메뉴는 2026-12-08 Today News에 합쳐 숨김 — Top 10 카드의 '전략 인사이트 보기'
  const [pageMode, setPageMode] = useState('today');
  // 이벤트 레이더: 처음 열 일정(Today News의 일정 줄에서 누른 것), eventView를 올리면 화면을 새로 연다
  const [eventToOpen, setEventToOpen] = useState(null);
  const [eventView, setEventView] = useState(0);
  const { user } = useAuth() || {};
  const isAdmin = user?.role === 'admin'; // Top 10 전략 인사이트·이벤트 레이더는 어드민만
  // 회원 기능 권한(어드민이 관리 화면에서 체크박스로 설정, 서버가 /api/auth/me로 내려 줌). 어드민은 전부 허용.
  const perms = user?.permissions || {};
  const canManageFeeds = isAdmin || !!perms.feeds;
  const canCopyTop = isAdmin || !!perms.copyTop;
  const canInsights = isAdmin || !!perms.insights;
  const canBreaking = isAdmin || perms.breakingPush !== false;
  const canScraps = isAdmin || perms.scraps !== false;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 스크랩 권한이 꺼진 회원이 스크랩 화면에 머물지 않게
    if (user && !canScraps) setPageMode((m) => (m === 'scraps' ? 'today' : m));
  }, [user, canScraps]);
  // 처음 진입할 때도, "전체 새로고침" 후에도 안 읽은 기사부터 보이도록 기본 탭은 "읽지 않음"
  const [activeFilter, setActiveFilter] = useState(DEFAULT_FILTER);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState(DEFAULT_PERIOD);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [feedFilter, setFeedFilter] = useState('ALL');

  const [viewMode, setViewMode] = useState('card');
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  // 피드 관리 창: null(닫힘) | 'list' | 'add' | { edit: feedId }
  const [feedManagerView, setFeedManagerView] = useState(null);

  // 저장된 보기 모드 복원 (마운트 후 1회 — SSR과의 하이드레이션 불일치 방지 위해 effect에서 처리)
  useEffect(() => {
    const saved = window.localStorage.getItem(VIEW_MODE_KEY);
    if (saved === 'card' || saved === 'list') {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 마운트 시 저장된 선호 보기 모드 복원
      setViewMode(saved);
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem(VIEW_MODE_KEY, viewMode);
  }, [viewMode]);

  const loadData = useCallback(
    async (force = false, periodOverride) => {
      force ? setRefreshing(true) : setLoading(true);
      setLoadError('');
      try {
        const effectivePeriod = periodOverride ?? period;
        const hoursForBackend = effectivePeriod === 'ALL' ? 'all' : effectivePeriod;
        const [feedList, rssData] = await Promise.all([
          getFeeds(),
          getClusters({ force, hours: hoursForBackend }),
        ]);
        setFeeds(feedList);
        setClusters(rssData.clusters || []);
        setLastUpdated(rssData.fetchedAt || new Date().toISOString());
      } catch (err) {
        setLoadError(err.message || '데이터를 불러오지 못했습니다.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [period]
  );

  // 최초 로드 + 기간(period) 탭이 바뀔 때마다 서버에 다시 조회 (서버가 아카이브까지 포함해 그 기간만큼만 응답)
  useEffect(() => {
    if (skipNextPeriodEffectRef.current) {
      skipNextPeriodEffectRef.current = false;
      return;
    }
    loadData(false);
  }, [loadData]);

  // "전체 새로고침" — 캐시 무시하고 강제로 다시 수집하면서, 기간 필터도 기본값으로 초기화
  const handleFullRefresh = useCallback(() => {
    // 이미 기본 기간이면 period가 안 바뀌어 effect가 돌지 않으므로, 그때 플래그를 세우면
    // 다음번 기간 변경 조회가 잘못 건너뛰어진다 — 실제로 바뀔 때만 세운다
    if (period !== DEFAULT_PERIOD) skipNextPeriodEffectRef.current = true;
    setPeriod(DEFAULT_PERIOD);
    setActiveFilter(DEFAULT_FILTER);
    loadData(true, DEFAULT_PERIOD);
  }, [loadData, period]);

  // 카테고리별 미확인(unread) 기사 수 — 사이드바 배지용 (전체 스코프 기준)
  const unreadByCategory = useMemo(() => {
    const map = {};
    for (const cluster of clusters) {
      for (const article of flattenArticles(cluster)) {
        if (!article.isRead) {
          map[article.category] = (map[article.category] || 0) + 1;
        }
      }
    }
    return map;
  }, [clusters]);

  // 피드별 미확인(unread) 기사 수 — 사이드바 배지용 (전체 스코프 기준)
  const unreadByFeed = useMemo(() => {
    const map = {};
    for (const cluster of clusters) {
      for (const article of flattenArticles(cluster)) {
        if (!article.isRead) {
          map[article.feedId] = (map[article.feedId] || 0) + 1;
        }
      }
    }
    return map;
  }, [clusters]);

  // 1) 사이드바에서 선택한 카테고리/피드로 범위 축소
  const scopedClusters = useMemo(() => {
    if (selected.type === 'domain') {
      return clusters.filter((c) => inDomain(c.primaryArticle.category, selected.value));
    }
    if (selected.type === 'category') {
      return clusters.filter((c) => c.primaryArticle.category === selected.value);
    }
    if (selected.type === 'feed') {
      return clusters.filter((c) => c.primaryArticle.feedId === selected.value);
    }
    return clusters;
  }, [clusters, selected]);

  // 2) 검색바의 키워드/기간/카테고리/피드 필터 추가 적용
  const searchFilteredClusters = useMemo(() => {
    let list = scopedClusters;

    if (categoryFilter !== 'ALL') {
      list = list.filter((c) => c.primaryArticle.category === categoryFilter);
    }
    if (feedFilter !== 'ALL') {
      list = list.filter((c) => String(c.primaryArticle.feedId) === feedFilter);
    }
    // 기간(period) 필터는 백엔드가 이미 적용해서 응답하므로 여기서는 다시 거르지 않음
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      list = list.filter((c) => flattenArticles(c).some((a) => a.title.toLowerCase().includes(q)));
    }

    return list;
  }, [scopedClusters, categoryFilter, feedFilter, query]);

  // 3) 필터 탭(전체/읽지않음/읽음/북마크) 카운트 — 검색 필터 적용된 범위 기준
  const tabCounts = useMemo(() => {
    let unread = 0;
    let read = 0;
    let bookmark = 0;
    let picked = 0;
    for (const c of searchFilteredClusters) {
      if (c.primaryArticle.isRead) read += 1;
      else unread += 1;
      if (flattenArticles(c).some((a) => a.isBookmarked)) bookmark += 1;
      if (flattenArticles(c).some((a) => a.isPicked)) picked += 1;
    }
    return { ALL: searchFilteredClusters.length, UNREAD: unread, READ: read, PICK: picked, BOOKMARK: bookmark };
  }, [searchFilteredClusters]);

  // 4) 필터 탭까지 최종 적용된, 실제로 화면에 보여줄 목록
  const visibleClusters = useMemo(() => {
    switch (activeFilter) {
      case 'UNREAD':
        return searchFilteredClusters.filter((c) => !c.primaryArticle.isRead);
      case 'READ':
        return searchFilteredClusters.filter((c) => c.primaryArticle.isRead);
      case 'PICK':
        return searchFilteredClusters.filter((c) => flattenArticles(c).some((a) => a.isPicked));
      case 'BOOKMARK':
        return searchFilteredClusters.filter((c) => flattenArticles(c).some((a) => a.isBookmarked));
      default:
        return searchFilteredClusters;
    }
  }, [searchFilteredClusters, activeFilter]);

  const updateArticleInState = useCallback((articleId, patch) => {
    setClusters((prev) =>
      prev.map((cluster) => {
        const updateIfMatch = (a) => (a.articleId === articleId ? { ...a, ...patch } : a);
        return {
          ...cluster,
          primaryArticle: updateIfMatch(cluster.primaryArticle),
          relatedArticles: cluster.relatedArticles.map(updateIfMatch),
        };
      })
    );
  }, []);

  const handleToggleRead = useCallback(
    async (article) => {
      if (article.isRead) return; // 이미 읽음 처리된 기사는 재요청하지 않음
      updateArticleInState(article.articleId, { isRead: true });
      try {
        await setArticleStatus({ articleId: article.articleId, isRead: true });
      } catch {
        updateArticleInState(article.articleId, { isRead: false }); // 실패 시 롤백
      }
    },
    [updateArticleInState]
  );

  const handleToggleBookmark = useCallback(
    async (article) => {
      const next = !article.isBookmarked;
      updateArticleInState(article.articleId, { isBookmarked: next });
      try {
        await setArticleStatus({ articleId: article.articleId, isBookmarked: next });
      } catch {
        updateArticleInState(article.articleId, { isBookmarked: !next }); // 실패 시 롤백
      }
    },
    [updateArticleInState]
  );

  // --- Today News "스크랩" ---
  const [picks, setPicks] = useState([]);
  const [pickPeriod, setPickPeriod] = useState('today');
  const [picksLoading, setPicksLoading] = useState(false);
  const [picksError, setPicksError] = useState('');

  const loadPicks = useCallback(async () => {
    setPicksLoading(true);
    setPicksError('');
    try {
      const data = await getPicks();
      setPicks(data);
    } catch (err) {
      setPicksError(err.message || '스크랩한 기사를 불러오지 못했습니다.');
    } finally {
      setPicksLoading(false);
    }
  }, []);

  useEffect(() => {
    // 사이드바 '내 스크랩' 개수 표시를 위해 Today News에서도 미리 불러 둔다
    if (!canScraps || (pageMode !== 'today' && pageMode !== 'scraps')) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 진입 시 전체 조회 (기간/날짜 필터는 클라이언트에서 처리)
    loadPicks();
  }, [pageMode, loadPicks, canScraps]);

  const handleTogglePick = useCallback(
    async (article) => {
      const next = !article.isPicked;
      updateArticleInState(article.articleId, { isPicked: next });

      if (next) {
        // Today News 목록에도 즉시 반영 (브라우즈 화면에서 스크랩하자마자 나타나도록)
        setPicks((prev) => [
          {
            article_id: article.articleId,
            title: article.title,
            link: article.link,
            source: article.source,
            category: article.category,
            feed_title: article.feedTitle,
            pub_date: article.pubDate,
            picked_at: new Date().toISOString(),
          },
          ...prev.filter((p) => p.article_id !== article.articleId),
        ]);
      } else {
        setPicks((prev) => prev.filter((p) => p.article_id !== article.articleId));
      }

      try {
        if (next) {
          const saved = await addPick({
            articleId: article.articleId,
            title: article.title,
            link: article.link,
            source: article.source,
            category: article.category,
            feedTitle: article.feedTitle,
            pubDate: article.pubDate,
          });
          // 서버가 저장한 제목(번역)·원문 주소·짧은 링크 ID를 바로 반영 — 새로고침 전에 복사해도 짧은 링크가 나가게
          setPicks((prev) =>
            prev.map((p) =>
              p.article_id === article.articleId
                ? { ...p, title: saved.title || p.title, link: saved.link || p.link, short_id: saved.short_id || null }
                : p
            )
          );
        } else {
          await removePick(article.articleId);
        }
      } catch {
        updateArticleInState(article.articleId, { isPicked: !next }); // 실패 시 롤백
        loadPicks(); // Today News 쪽도 서버 상태로 재동기화
      }
    },
    [updateArticleInState, loadPicks]
  );

  // Today News Top 10 카드의 📌 — 브라우즈 화면 스크랩과 같은 경로로 담기/빼기 (2026-12-08)
  const pickedIdSet = useMemo(() => new Set(picks.map((p) => p.article_id)), [picks]);
  const handleTogglePickFromTop = useCallback(
    (item, picked) =>
      handleTogglePick({
        articleId: item.articleId,
        title: item.title,
        link: item.link,
        source: item.source,
        category: item.category,
        feedTitle: item.category,
        pubDate: item.publishedAt,
        isPicked: picked,
      }),
    [handleTogglePick]
  );

  // Today News 화면 내에서 ✕로 빼기 — 브라우즈 화면의 스크랩 버튼 상태도 함께 동기화
  const handleRemovePickById = useCallback(
    async (articleId) => {
      setPicks((prev) => prev.filter((p) => p.article_id !== articleId));
      updateArticleInState(articleId, { isPicked: false });
      try {
        await removePick(articleId);
      } catch {
        updateArticleInState(articleId, { isPicked: true });
        loadPicks();
      }
    },
    [updateArticleInState, loadPicks]
  );

  // Today News에서 위/아래 버튼으로 순서 조정
  const handleReorderPick = useCallback(
    async (articleIds) => {
      setPicks((prev) => {
        const idSet = new Set(articleIds);
        const byId = new Map(prev.map((p) => [p.article_id, p]));
        const result = [];
        let inserted = false;
        for (const p of prev) {
          if (idSet.has(p.article_id)) {
            if (!inserted) {
              for (const id of articleIds) {
                if (byId.has(id)) result.push(byId.get(id));
              }
              inserted = true;
            }
          } else {
            result.push(p);
          }
        }
        return result;
      });
      try {
        await reorderPicks(articleIds);
      } catch {
        loadPicks(); // 실패 시 서버 상태로 재동기화
      }
    },
    [loadPicks]
  );

  const pickedCount = useMemo(
    () => clusters.reduce((sum, c) => sum + flattenArticles(c).filter((a) => a.isPicked).length, 0),
    [clusters]
  );

  const handleSidebarSelect = useCallback((sel) => {
    setPageMode('browse');
    setSelected(sel);
  }, []);


  // --- Top 10 전략 인사이트 (구글 시트 "CEO 보고" 탭, 하루 3번 대시보드 회차마다 Claude가 작성) ---
  const [ceoReports, setCeoReports] = useState([]);
  const [ceoDate, setCeoDate] = useState(null);
  const [ceoLoading, setCeoLoading] = useState(false);
  const [ceoError, setCeoError] = useState('');

  const loadCeoReport = useCallback(async ({ force = false } = {}) => {
    setCeoLoading(true);
    setCeoError('');
    try {
      const data = await getCeoReport({ days: CEO_REPORT_DAYS, force });
      setCeoReports(data.reports || []);
      setCeoDate((prev) => (data.reports || []).some((r) => r.date === prev) ? prev : data.reports?.[0]?.date ?? null);
    } catch (err) {
      setCeoError(err.message || 'Top 10 전략 인사이트를 불러오지 못했습니다.');
    } finally {
      setCeoLoading(false);
    }
  }, []);

  useEffect(() => {
    if (pageMode !== 'ceo') return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 인사이트 탭 진입 시 조회
    loadCeoReport();
  }, [pageMode, loadCeoReport]);

  // --- Today News 대시보드 (구글 시트 "Today 대시보드" 탭, 하루 3번 Claude가 생성 — 어드민만) ---
  const [dashboard, setDashboard] = useState(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [dashboardError, setDashboardError] = useState('');

  // 마지막으로 받은 대시보드를 이 기기에 저장해 두고, 앱을 열면 그것부터 바로 보여 준 뒤 새 내용으로 바꾼다 (2026-12-07 — 진입 속도)
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(DASHBOARD_CACHE_KEY) || 'null');
      // 같은 기기를 어드민과 회원이 번갈아 쓸 수 있으므로, 회원에게는 저장본의 전략 인사이트를 지워서 보여 준다
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 마운트 시 저장된 대시보드 복원
      if (saved?.run) setDashboard((cur) => cur ?? (canInsights ? saved : stripInsightsLocal(saved)));
    } catch {
      // 저장본이 깨졌으면 무시
    }
  }, [canInsights]);

  // 스크랩 복사에 넣을 2줄 요약: 최근 회차 Top 10에 들었던 기사만 요약이 있다 (그 외는 제목+링크)
  const summaryById = useMemo(() => {
    const map = {};
    for (const run of dashboard?.runs || (dashboard?.run ? [dashboard.run] : [])) {
      for (const it of run?.top || []) if (it.articleId && it.summary && !map[it.articleId]) map[it.articleId] = it.summary;
    }
    return map;
  }, [dashboard]);

  const staleRetryRef = useRef(null);
  // 새로고침하면 대시보드를 다시 그려 보던 지난 회차 선택을 풀고 최신 회차로 돌아간다
  const [dashboardView, setDashboardView] = useState(0);
  const loadDashboardRef = useRef(null);
  const loadDashboard = useCallback(async ({ force = false, quiet = false } = {}) => {
    if (!quiet) setDashboardLoading(true);
    setDashboardError('');
    try {
      const data = await getTodayDashboard({ force });
      setDashboard(data);
      try {
        window.localStorage.setItem(DASHBOARD_CACHE_KEY, JSON.stringify({ ...data, autoPick: undefined, breaking: undefined }));
      } catch {
        // 저장 공간 부족 등은 무시
      }
      // 서버가 오래된 저장본을 주고 뒤에서 시트를 새로 읽는 중이면, 잠시 뒤 조용히 한 번 더 받아 온다
      clearTimeout(staleRetryRef.current);
      if (data?.stale && !quiet) staleRetryRef.current = setTimeout(() => loadDashboardRef.current?.({ quiet: true }), 5000);
      // 새 회차의 Top 10이 내 스크랩 맨 위에 자동으로 들어갔으면 스크랩 목록을 다시 읽는다
      if (data?.autoPick?.added) loadPicks();
    } catch (err) {
      if (quiet) return; // 뒤에서 다시 받기 실패는 조용히 넘김(보이는 내용 유지)
      setDashboardError(
        err.code === 'APPS_SCRIPT_OUTDATED'
          ? 'Apps Script를 새 버전으로 배포해야 대시보드가 보입니다.'
          : err.message || '대시보드를 불러오지 못했습니다.'
      );
    } finally {
      if (!quiet) setDashboardLoading(false);
    }
  }, [loadPicks]);

  useEffect(() => {
    loadDashboardRef.current = loadDashboard;
  }, [loadDashboard]);
  useEffect(() => () => clearTimeout(staleRetryRef.current), []);

  useEffect(() => {
    // 내 스크랩에서도 읽는다 — 꼭 볼 기사 자동 스크랩(동기화·표시 아이콘)이 이 응답으로 처리된다
    if (pageMode === 'scraps' ? !isAdmin : pageMode !== 'today') return; // 회원은 홈에서만 읽음(스크랩 자동 담기는 어드민 전용)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Today News·내 스크랩 진입 시 조회
    loadDashboard();
  }, [pageMode, isAdmin, loadDashboard]);

  // --- 선택(체크박스) & 일괄 읽음/읽지 않음 처리 ---
  const handleToggleSelect = useCallback((cluster) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cluster.clusterId)) next.delete(cluster.clusterId);
      else next.add(cluster.clusterId);
      return next;
    });
  }, []);

  const allSelected = visibleClusters.length > 0 && visibleClusters.every((c) => selectedIds.has(c.clusterId));
  const someSelected = visibleClusters.some((c) => selectedIds.has(c.clusterId));

  const handleToggleAll = useCallback(() => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        visibleClusters.forEach((c) => next.delete(c.clusterId));
      } else {
        visibleClusters.forEach((c) => next.add(c.clusterId));
      }
      return next;
    });
  }, [allSelected, visibleClusters]);

  const applyBulk = useCallback(
    async (isRead) => {
      const targets = clusters.filter((c) => selectedIds.has(c.clusterId));
      const articleIds = targets.flatMap(flattenArticles).map((a) => a.articleId);
      if (articleIds.length === 0) return;

      setBulkBusy(true);
      // 낙관적 업데이트
      setClusters((prev) =>
        prev.map((cluster) =>
          selectedIds.has(cluster.clusterId)
            ? {
                ...cluster,
                primaryArticle: { ...cluster.primaryArticle, isRead },
                relatedArticles: cluster.relatedArticles.map((a) => ({ ...a, isRead })),
              }
            : cluster
        )
      );
      try {
        await bulkSetArticleStatus({ articleIds, isRead });
        setSelectedIds(new Set());
      } catch {
        await loadData(false); // 실패 시 서버 상태로 재동기화
      } finally {
        setBulkBusy(false);
      }
    },
    [clusters, selectedIds, loadData]
  );

  const handleBulkRead = useCallback(() => applyBulk(true), [applyBulk]);
  const handleBulkUnread = useCallback(() => applyBulk(false), [applyBulk]);

  const handleAddFeed = useCallback(
    async (payload) => {
      await createFeed(payload);
      await loadData(false);
    },
    [loadData]
  );

  const handleUpdateFeed = useCallback(
    async (feedId, payload) => {
      await updateFeed(feedId, payload);
      await loadData(false);
    },
    [loadData]
  );

  const handleDeleteFeed = useCallback(
    async (feedId) => {
      await deleteFeed(feedId);
      setSelected((s) => (s.type === 'feed' && s.value === feedId ? { type: 'all' } : s));
      await loadData(false);
    },
    [loadData]
  );

  // 어드민: 피드를 일반 회원에게 공개/비공개 (화면은 바로 바꾸고, 실패하면 되돌림)
  const handleToggleMemberVisible = useCallback(async (feed, visible) => {
    setFeeds((list) => list.map((f) => (f.id === feed.id ? { ...f, memberVisible: visible } : f)));
    try {
      await setMemberFeedVisible(feed.id, visible);
    } catch (err) {
      setFeeds((list) => list.map((f) => (f.id === feed.id ? { ...f, memberVisible: !visible } : f)));
      alert(`회원 공개 설정을 바꾸지 못했습니다: ${err?.message || err}`);
    }
  }, []);

  const existingCategories = useMemo(
    () => sortCategories(feeds.map((f) => f.category).filter(Boolean)),
    [feeds]
  );

  const scopeLabel =
    selected.type === 'all'
      ? '전체 보기'
      : selected.type === 'category' || selected.type === 'domain'
        ? selected.value
        : feeds.find((f) => f.id === selected.value)?.title || '피드';

  const ClusterComponent = viewMode === 'list' ? ClusterListItem : ClusterCard;

  return (
    <div className="flex min-h-[calc(100dvh-var(--titlebar-h))]">
      <Sidebar
        feeds={feeds}
        unreadByCategory={unreadByCategory}
        unreadByFeed={unreadByFeed}
        selected={selected}
        onSelect={handleSidebarSelect}
        onAddFeedClick={() => setFeedManagerView('add')}
        onManageFeedsClick={() => setFeedManagerView('list')}
        onEditFeedClick={(feed) => setFeedManagerView({ edit: feed.id })}
        canManageFeeds={canManageFeeds}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        pageMode={pageMode}
        onSelectToday={() => setPageMode('today')}
        onSelectScraps={canScraps ? () => setPageMode('scraps') : undefined}
        onSelectEvents={isAdmin ? () => { setEventToOpen(null); setEventView((v) => v + 1); setPageMode('events'); } : undefined}
        pickedCount={pickedCount}
      />

      <main className="flex-1 min-w-0 pb-20 md:pb-0">
        <header className="px-6 pt-6 pb-3 flex items-baseline justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              aria-label="메뉴 열기"
              className="md:hidden text-(--color-ink) text-xl leading-none cursor-pointer"
            >
              ☰
            </button>
            <h2 className="font-(family-name:--font-display) text-2xl font-bold truncate">
              {pageMode === 'today' ? 'Today News' : pageMode === 'scraps' ? '내 스크랩' : pageMode === 'ceo' ? 'Top 10 전략 인사이트' : pageMode === 'events' ? '이벤트 레이더' : scopeLabel}
            </h2>
          </div>
          {pageMode === 'today' ? (
            // 속보 알림·새로고침은 아이콘으로 앱 바에 (2026-12-08 시안 A · 한 줄 툴바)
            <div className="-my-2 -mr-2 flex shrink-0 items-center self-center">
              {canBreaking && <PushToggle />}
              <button
                onClick={() => {
                  setDashboardView((v) => v + 1);
                  loadDashboard({ force: true });
                }}
                disabled={dashboardLoading}
                aria-label="새로고침"
                title="새로고침"
                className="flex h-11 w-11 items-center justify-center rounded-full text-(--color-ink-soft) hover:bg-(--color-ink)/5 hover:text-(--color-ink) transition-colors cursor-pointer disabled:cursor-default"
              >
                <svg aria-hidden width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={dashboardLoading ? 'animate-spin' : ''}>
                  <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
                  <path d="M21 3v5h-5" />
                </svg>
              </button>
            </div>
          ) : (
          <span className="shrink-0 font-(family-name:--font-mono) text-xs text-(--color-ink-faint)">
            {pageMode === 'scraps'
              ? `${pickedCount}건`
              : pageMode === 'today'
              ? ''
              : pageMode === 'ceo' || pageMode === 'events'
                ? ''
                : `${visibleClusters.length}건 표시 중`}
          </span>
          )}
        </header>

        {pageMode === 'browse' && (
          <div className="md:hidden flex gap-2 overflow-x-auto px-6 pb-2" aria-label="분야 선택">
            {[{ type: 'all', label: '전체' }, ...groupFeedsByDomain(feeds).map((d) => ({ type: 'domain', value: d.domain, label: d.domain }))].map((c) => {
              const on = selected.type === c.type && (c.type === 'all' || selected.value === c.value);
              return (
                <button
                  key={c.label}
                  type="button"
                  onClick={() => setSelected(c.type === 'all' ? { type: 'all' } : { type: 'domain', value: c.value })}
                  className={['shrink-0 min-h-9 rounded-full px-3 text-xs cursor-pointer', on ? 'bg-(--color-ink) text-(--color-paper)' : 'border border-(--color-rule) text-(--color-ink)'].join(' ')}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        )}

        {pageMode === 'today' ? (
          <>
            {isAdmin && (
              <UpcomingEventsStrip
                onOpen={(id) => {
                  setEventToOpen(id);
                  setEventView((v) => v + 1);
                  setPageMode('events');
                }}
              />
            )}
            <TodayDashboard
              key={dashboardView}
              data={dashboard}
              loading={dashboardLoading}
              error={dashboardError}
              pickedIds={pickedIdSet}
              onTogglePick={canScraps ? handleTogglePickFromTop : undefined}
              canCopy={canCopyTop}
              showBreaking={canBreaking}
            />
          </>
        ) : pageMode === 'events' && isAdmin ? (
          <EventRadar key={eventView} initialEventId={eventToOpen} />
        ) : pageMode === 'today' || pageMode === 'scraps' ? (
          <TodayNews
            key={pickPeriod}
            picks={picks}
            loading={picksLoading}
            error={picksError}
            period={pickPeriod}
            onPeriodChange={setPickPeriod}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            onRemovePick={handleRemovePickById}
            onReorderPick={handleReorderPick}
            autoPickIds={isAdmin ? dashboard?.autoPick?.autoIds || [] : []}
            summaryById={summaryById}
          />
        ) : pageMode === 'ceo' ? (
          <CeoReport
            reports={ceoReports}
            selectedDate={ceoDate}
            onSelectDate={setCeoDate}
            loading={ceoLoading}
            error={ceoError}
            onRefresh={() => loadCeoReport({ force: true })}
          />
        ) : (
        <>
        <Toolbar
          onRefresh={handleFullRefresh}
          refreshing={refreshing}
          lastUpdated={lastUpdated}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
        />

        <SearchFilters
          query={query}
          onQueryChange={setQuery}
          period={period}
          onPeriodChange={setPeriod}
          category={categoryFilter}
          onCategoryChange={setCategoryFilter}
          feedId={feedFilter}
          onFeedIdChange={setFeedFilter}
          categories={existingCategories}
          feeds={feeds}
        />

        <FilterBar active={activeFilter} onChange={setActiveFilter} counts={tabCounts} />

        {visibleClusters.length > 0 && (
          <SelectionBar
            allSelected={allSelected}
            someSelected={someSelected}
            onToggleAll={handleToggleAll}
            selectedCount={selectedIds.size}
            onBulkRead={handleBulkRead}
            onBulkUnread={handleBulkUnread}
            busy={bulkBusy}
          />
        )}

        <div className={viewMode === 'list' ? 'px-6 py-3 max-w-3xl' : 'px-6 py-5 space-y-3 max-w-3xl'}>
          {loading && (
            <p className="text-sm text-(--color-ink-soft) py-10 text-center">
              기사를 불러오는 중…
            </p>
          )}

          {!loading && loadError && (
            <div className="rounded border border-(--color-stamp-red)/40 bg-(--color-stamp-red)/5 px-4 py-3">
              <p className="text-sm text-(--color-stamp-red)">{loadError}</p>
              <button
                onClick={() => loadData(false)}
                className="mt-2 text-xs underline text-(--color-stamp-red) cursor-pointer"
              >
                다시 시도
              </button>
            </div>
          )}

          {!loading && !loadError && feeds.length === 0 && (
            <div className="text-center py-16">
              <p className="font-(family-name:--font-display) text-lg mb-1">
                아직 등록된 피드가 없습니다
              </p>
              {!isAdmin ? (
                <p className="text-sm text-(--color-ink-soft)">관리자가 피드를 설정하면 여기에 뉴스가 보입니다.</p>
              ) : (
              <>
              <p className="text-sm text-(--color-ink-soft) mb-4">
                왼쪽 메뉴의 &ldquo;피드 추가&rdquo;로 키워드나 언론사를 등록해보세요.
              </p>
              <button
                onClick={() => setFeedManagerView('add')}
                className="rounded bg-(--color-ink) text-(--color-paper) px-4 py-2 text-sm cursor-pointer"
              >
                + 피드 추가하기
              </button>
              </>
              )}
            </div>
          )}

          {!loading && !loadError && feeds.length > 0 && visibleClusters.length === 0 && (
            <p className="text-sm text-(--color-ink-soft) py-10 text-center">
              이 조건에 해당하는 기사가 없습니다.
            </p>
          )}

          {!loading &&
            (viewMode === 'list' ? (
              <div className="rounded border border-(--color-rule) bg-(--color-paper-raised) overflow-hidden">
                {visibleClusters.map((cluster) => (
                  <ClusterComponent
                    key={cluster.clusterId}
                    cluster={cluster}
                    onToggleRead={handleToggleRead}
                    onToggleBookmark={handleToggleBookmark}
                    onTogglePick={canScraps ? handleTogglePick : undefined}
                    selected={selectedIds.has(cluster.clusterId)}
                    onToggleSelect={handleToggleSelect}
                  />
                ))}
              </div>
            ) : (
              visibleClusters.map((cluster) => (
                <ClusterComponent
                  key={cluster.clusterId}
                  cluster={cluster}
                  onToggleRead={handleToggleRead}
                  onToggleBookmark={handleToggleBookmark}
                  onTogglePick={canScraps ? handleTogglePick : undefined}
                  selected={selectedIds.has(cluster.clusterId)}
                  onToggleSelect={handleToggleSelect}
                />
              ))
            ))}
        </div>
        </>
        )}
      </main>

      <MobileTabBar
        pageMode={pageMode}
        isAdmin={isAdmin}
        pickedCount={pickedCount}
        canManageFeeds={canManageFeeds}
        onSelectHome={() => setPageMode('today')}
        onSelectBrowse={() => setPageMode('browse')}
        onSelectScraps={canScraps ? () => setPageMode('scraps') : undefined}
        onSelectEvents={isAdmin ? () => { setEventToOpen(null); setEventView((v) => v + 1); setPageMode('events'); } : undefined}
        onAddFeed={() => setFeedManagerView('add')}
        onManageFeeds={() => setFeedManagerView('list')}
      />

      {feedManagerView && canManageFeeds && (
        <FeedManagerSheet
          feeds={feeds}
          unreadByFeed={unreadByFeed}
          initialView={feedManagerView}
          onCreate={handleAddFeed}
          onUpdate={handleUpdateFeed}
          onDelete={handleDeleteFeed}
          onToggleMemberVisible={isAdmin ? handleToggleMemberVisible : undefined}
          onClose={() => setFeedManagerView(null)}
        />
      )}
    </div>
  );
}
