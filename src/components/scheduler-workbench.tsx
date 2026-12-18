'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Schemas } from '@zumpo/sdk';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  FileEdit,
  KeyRound,
  Layers,
  Link2,
  Lock,
  PenSquare,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import {
  PLATFORM_DISPLAY_NAMES,
  TWITTER_LINK_POST_COST_USD,
  TWITTER_LINK_TAX_MULTIPLIER,
  TWITTER_LINK_TAX_SAVINGS_PERCENT,
  TWITTER_TEXT_POST_COST_USD,
  getPlatformCharBudget,
  isPostablePlatform,
  previewAutoThreadSplit,
  textContainsHttpLink,
  zonedWallTimeToIso,
  type PostablePlatform,
} from '@/lib/link-tax';
import {
  DEMO_ACCOUNTS,
  DEMO_DEFAULT_DRAFT,
  DEMO_INITIAL_POSTS,
  DEMO_PROFILES,
  DEMO_QUEUES,
  DEMO_QUICK_TEMPLATES,
} from './demo-fixtures';
import { NativePostPreview, type PreviewChannel } from './native-post-preview';
import { PlatformIcon, getPlatformAccentClasses } from './platform-icons';

type PublishMode = 'schedule' | 'now' | 'queue' | 'draft';
type StatusFilter = 'all' | 'scheduled' | 'queued' | 'published' | 'draft' | 'failed';
type SidebarNav = 'compose' | 'scheduled' | 'published' | 'failed';

interface SchedulerWorkbenchProps {
  readonly configured: boolean;
  readonly passcodeProtected: boolean;
  readonly defaultProfileId: string | null;
}

const PASSCODE_STORAGE_KEY = 'open_buffer_passcode';

const COMMON_TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Istanbul',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

const STATUS_FILTERS: ReadonlyArray<{ readonly value: StatusFilter; readonly label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'queued', label: 'Queued' },
  { value: 'published', label: 'Published' },
  { value: 'draft', label: 'Drafts' },
  { value: 'failed', label: 'Failed' },
];

const METER_PLATFORMS: ReadonlyArray<{
  readonly platform: PostablePlatform;
  readonly short: string;
  readonly limit: number;
}> = [
  { platform: 'twitter', short: 'X', limit: 280 },
  { platform: 'linkedin', short: 'LinkedIn', limit: 3000 },
  { platform: 'bluesky', short: 'Bluesky', limit: 300 },
  { platform: 'instagram', short: 'Instagram', limit: 2200 },
];

function createClientIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ob-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function defaultScheduleLocal(): string {
  const nextHour = new Date(Date.now() + 60 * 60 * 1000);
  nextHour.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${nextHour.getFullYear()}-${pad(nextHour.getMonth() + 1)}-${pad(nextHour.getDate())}T${pad(nextHour.getHours())}:${pad(nextHour.getMinutes())}`;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Unscheduled';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function platformLabel(platform: string): string {
  if (isPostablePlatform(platform)) {
    return PLATFORM_DISPLAY_NAMES[platform];
  }
  return platform;
}

function canRetryPost(post: Schemas['PostDetailDto']): boolean {
  if (post.status === 'failed' || post.status === 'partial') return true;
  return (post.platforms ?? []).some((target) => target.status === 'failed');
}

function postMatchesFilter(post: Schemas['PostDetailDto'], filter: StatusFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'failed') {
    return post.status === 'failed' || post.status === 'partial' || canRetryPost(post);
  }
  return post.status === filter;
}

function statusPillClasses(status: string): string {
  switch (status) {
    case 'published':
      return 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30';
    case 'scheduled':
    case 'queued':
      return 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30';
    case 'failed':
      return 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/30';
    case 'partial':
      return 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30';
    default:
      return 'bg-zinc-800 text-zinc-300 ring-1 ring-white/10';
  }
}

export function SchedulerWorkbench({
  configured,
  passcodeProtected,
  defaultProfileId,
}: SchedulerWorkbenchProps) {
  const isDemoMode = !configured;

  const [accounts, setAccounts] = useState<Schemas['AccountDto'][]>(() =>
    isDemoMode ? [...DEMO_ACCOUNTS] : [],
  );
  const [queues, setQueues] = useState<Schemas['QueueDto'][]>(() =>
    isDemoMode ? [...DEMO_QUEUES] : [],
  );
  const [posts, setPosts] = useState<Schemas['PostDetailDto'][]>(() =>
    isDemoMode ? [...DEMO_INITIAL_POSTS] : [],
  );

  const [activeProfileId, setActiveProfileId] = useState<string>(
    defaultProfileId ?? DEMO_PROFILES[0]!.id,
  );
  const [sidebarNav, setSidebarNav] = useState<SidebarNav>('compose');
  const [showSetupDrawer, setShowSetupDrawer] = useState<boolean>(false);

  const [loadingData, setLoadingData] = useState<boolean>(configured);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>(() =>
    isDemoMode
      ? ['acc_demo_x_brand', 'acc_demo_li_brand', 'acc_demo_bsky_brand']
      : [],
  );
  const [content, setContent] = useState<string>(() =>
    isDemoMode ? DEMO_DEFAULT_DRAFT : '',
  );
  const [mode, setMode] = useState<PublishMode>('schedule');
  const [scheduledLocal, setScheduledLocal] = useState<string>(() => defaultScheduleLocal());
  const [timezone, setTimezone] = useState<string>('UTC');
  const [selectedQueueId, setSelectedQueueId] = useState<string>(
    isDemoMode ? DEMO_QUEUES[0]!.id : '',
  );
  const [autoThreadLinks, setAutoThreadLinks] = useState<boolean>(isDemoMode);
  const [previewChannel, setPreviewChannel] = useState<PreviewChannel>('twitter');
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    createClientIdempotencyKey(),
  );
  const [copiedIdemKey, setCopiedIdemKey] = useState<boolean>(false);

  const [passcode, setPasscode] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [retryingPostId, setRetryingPostId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    readonly tone: 'success' | 'error';
    readonly text: string;
  } | null>(null);

  useEffect(() => {
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected) setTimezone(detected);
    } catch {
      // Keep UTC fallback.
    }
    if (passcodeProtected) {
      try {
        const stored = window.sessionStorage.getItem(PASSCODE_STORAGE_KEY);
        if (stored) setPasscode(stored);
      } catch {
        // Ignore unavailable sessionStorage.
      }
    }
  }, [passcodeProtected]);

  const handlePasscodeChange = (value: string) => {
    setPasscode(value);
    try {
      if (value) {
        window.sessionStorage.setItem(PASSCODE_STORAGE_KEY, value);
      } else {
        window.sessionStorage.removeItem(PASSCODE_STORAGE_KEY);
      }
    } catch {
      // Ignore unavailable sessionStorage.
    }
  };

  const fetchPosts = useCallback(
    async (filter: StatusFilter) => {
      if (isDemoMode) return;
      const params = new URLSearchParams();
      if (defaultProfileId) params.set('profileId', defaultProfileId);
      if (filter !== 'all') params.set('status', filter);
      const queryString = params.toString();
      const response = await fetch(`/api/posts${queryString ? `?${queryString}` : ''}`, {
        cache: 'no-store',
      });
      const json = (await response.json()) as {
        posts?: Schemas['PostDetailDto'][];
        error?: string;
      };
      if (!response.ok) {
        throw new Error(json.error ?? `Failed to load posts (HTTP ${response.status}).`);
      }
      setPosts(json.posts ?? []);
    },
    [defaultProfileId, isDemoMode],
  );

  const refreshAll = useCallback(async () => {
    if (!configured) return;
    setLoadingData(true);
    setLoadError(null);
    try {
      const profileQuery = defaultProfileId
        ? `?profileId=${encodeURIComponent(defaultProfileId)}`
        : '';
      const [accountsRes, queuesRes] = await Promise.all([
        fetch(`/api/accounts${profileQuery}`, { cache: 'no-store' }),
        fetch(`/api/queues${profileQuery}`, { cache: 'no-store' }),
      ]);

      const accountsJson = (await accountsRes.json()) as {
        accounts?: Schemas['AccountDto'][];
        error?: string;
      };
      if (!accountsRes.ok) {
        throw new Error(
          accountsJson.error ?? `Failed to load accounts (HTTP ${accountsRes.status}).`,
        );
      }

      const queuesJson = (await queuesRes.json()) as {
        queues?: Schemas['QueueDto'][];
        error?: string;
      };
      if (!queuesRes.ok) {
        throw new Error(
          queuesJson.error ?? `Failed to load queues (HTTP ${queuesRes.status}).`,
        );
      }

      const loadedAccounts = accountsJson.accounts ?? [];
      const loadedQueues = queuesJson.queues ?? [];
      setAccounts(loadedAccounts);
      setQueues(loadedQueues);

      if (loadedAccounts.length > 0) {
        const firstProfile = loadedAccounts[0]!.profileId;
        setActiveProfileId((prev) =>
          loadedAccounts.some((acc) => acc.profileId === prev) ? prev : firstProfile,
        );
      }

      setSelectedAccountIds((prev) => {
        const validPrev = prev.filter((id) => loadedAccounts.some((acc) => acc.id === id));
        if (validPrev.length > 0) return validPrev;
        const firstActive = loadedAccounts.find((acc) => acc.status === 'active');
        return firstActive ? [firstActive.id] : [];
      });

      await fetchPosts(statusFilter);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Failed to load workspace data.');
    } finally {
      setLoadingData(false);
    }
  }, [configured, defaultProfileId, fetchPosts, statusFilter]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const availableProfiles = useMemo(() => {
    if (isDemoMode) return DEMO_PROFILES;
    const map = new Map<string, { id: string; count: number }>();
    for (const acc of accounts) {
      const existing = map.get(acc.profileId);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(acc.profileId, { id: acc.profileId, count: 1 });
      }
    }
    return [...map.values()].map((item, idx) => ({
      id: item.id,
      name: idx === 0 ? 'Primary Workspace' : `Profile ${item.id.slice(-6)}`,
      role: `ID ...${item.id.slice(-6)}`,
      handleSummary: `${item.count} channel${item.count === 1 ? '' : 's'} connected`,
    }));
  }, [accounts, isDemoMode]);

  const visibleAccounts = useMemo(() => {
    if (availableProfiles.length <= 1) return accounts;
    return accounts.filter((acc) => acc.profileId === activeProfileId);
  }, [accounts, activeProfileId, availableProfiles.length]);

  const handleProfileSwitch = (profileId: string) => {
    setActiveProfileId(profileId);
    const profileAccounts = accounts.filter(
      (acc) => acc.profileId === profileId && acc.status === 'active',
    );
    setSelectedAccountIds(profileAccounts.slice(0, 3).map((acc) => acc.id));
  };

  const selectedAccounts = useMemo(
    () => accounts.filter((account) => selectedAccountIds.includes(account.id)),
    [accounts, selectedAccountIds],
  );

  const lockedProfileId = selectedAccounts[0]?.profileId ?? activeProfileId ?? null;

  const matchingQueues = useMemo(() => {
    if (!lockedProfileId) return queues;
    return queues.filter((queue) => queue.profileId === lockedProfileId);
  }, [queues, lockedProfileId]);

  useEffect(() => {
    if (matchingQueues.length === 0) {
      setSelectedQueueId('');
      return;
    }
    if (!matchingQueues.some((queue) => queue.id === selectedQueueId)) {
      setSelectedQueueId(matchingQueues[0]!.id);
    }
  }, [matchingQueues, selectedQueueId]);

  const toggleAccount = (account: Schemas['AccountDto']) => {
    setSelectedAccountIds((prev) => {
      if (prev.includes(account.id)) {
        return prev.filter((id) => id !== account.id);
      }
      if (lockedProfileId && account.profileId !== lockedProfileId && prev.length > 0) {
        return prev;
      }
      return [...prev, account.id];
    });
  };

  const hasTwitterSelected = selectedAccounts.some((account) => account.platform === 'twitter');
  const hasHttpLink = useMemo(() => textContainsHttpLink(content), [content]);
  const showLinkTaxGuard = hasTwitterSelected && hasHttpLink;
  const linkSplitPreview = useMemo(
    () => (showLinkTaxGuard && autoThreadLinks ? previewAutoThreadSplit(content) : null),
    [showLinkTaxGuard, autoThreadLinks, content],
  );

  const charBudgets = useMemo(() => {
    const seen = new Set<PostablePlatform>();
    const results = [];
    for (const account of selectedAccounts) {
      if (!isPostablePlatform(account.platform) || seen.has(account.platform)) continue;
      seen.add(account.platform);
      results.push(
        getPlatformCharBudget(account.platform, content, {
          autoThreadLinks: account.platform === 'twitter' && autoThreadLinks,
        }),
      );
    }
    return results;
  }, [selectedAccounts, content, autoThreadLinks]);

  const hasOverBudgetPlatform = charBudgets.some((budget) => budget.overLimit);

  const timezoneChoices = useMemo(() => {
    if (COMMON_TIMEZONES.includes(timezone)) return COMMON_TIMEZONES;
    return [timezone, ...COMMON_TIMEZONES];
  }, [timezone]);

  const profileScopedPosts = useMemo(() => {
    if (isDemoMode) {
      return posts.filter((p) => p.profileId === activeProfileId);
    }
    return posts;
  }, [posts, activeProfileId, isDemoMode]);

  const filteredPosts = useMemo(() => {
    if (!isDemoMode) return posts;
    return profileScopedPosts.filter((post) => postMatchesFilter(post, statusFilter));
  }, [isDemoMode, posts, profileScopedPosts, statusFilter]);

  const statusCounts = useMemo(() => {
    const base = profileScopedPosts;
    return {
      all: base.length,
      scheduled: base.filter((p) => p.status === 'scheduled' || p.status === 'queued').length,
      published: base.filter((p) => p.status === 'published').length,
      failed: base.filter((p) => p.status === 'failed' || p.status === 'partial' || canRetryPost(p))
        .length,
    };
  }, [profileScopedPosts]);

  const previewAccount = useMemo(() => {
    const match =
      selectedAccounts.find((a) => a.platform === previewChannel) ??
      visibleAccounts.find((a) => a.platform === previewChannel) ??
      selectedAccounts[0] ??
      visibleAccounts[0];
    return {
      name: match?.displayName || match?.username || 'Acme Cloud',
      handle: match?.username || 'acme_cloud',
    };
  }, [selectedAccounts, visibleAccounts, previewChannel]);

  const scheduledSummary = useMemo(() => {
    if (mode === 'now') return 'Immediate dispatch';
    if (mode === 'draft') return 'Draft snapshot';
    if (mode === 'queue') {
      const q = matchingQueues.find((item) => item.id === selectedQueueId);
      return q ? `Queue: ${q.name}` : 'Next queue slot';
    }
    const iso = zonedWallTimeToIso(scheduledLocal, timezone);
    return iso ? formatDateTime(iso) : 'Scheduled slot';
  }, [mode, matchingQueues, selectedQueueId, scheduledLocal, timezone]);

  const handleCopyIdempotencyKey = async () => {
    try {
      await navigator.clipboard.writeText(idempotencyKey);
      setCopiedIdemKey(true);
      window.setTimeout(() => setCopiedIdemKey(false), 1800);
    } catch {
      // Ignore clipboard unavailability.
    }
  };

  const handleSidebarFilter = (nav: SidebarNav) => {
    setSidebarNav(nav);
    const mapped: StatusFilter =
      nav === 'compose' ? 'all' : nav === 'scheduled' ? 'scheduled' : nav === 'published' ? 'published' : 'failed';
    setStatusFilter(mapped);
    if (!isDemoMode) {
      void fetchPosts(mapped).catch((error) => {
        setLoadError(error instanceof Error ? error.message : 'Failed to filter posts.');
      });
    }
  };

  const handleSubmit = async () => {
    setFeedback(null);

    if (selectedAccounts.length === 0) {
      setFeedback({ tone: 'error', text: 'Select at least one connected social account.' });
      return;
    }

    if (content.trim() === '') {
      setFeedback({ tone: 'error', text: 'Write your post text before submitting.' });
      return;
    }

    let scheduledForIso: string | undefined;
    if (mode === 'schedule') {
      const converted = zonedWallTimeToIso(scheduledLocal, timezone);
      if (!converted) {
        setFeedback({ tone: 'error', text: 'Choose a valid schedule date, time, and timezone.' });
        return;
      }
      scheduledForIso = converted;
    }

    if (isDemoMode) {
      setSubmitting(true);
      window.setTimeout(() => {
        const nowIso = new Date().toISOString();
        const postStatus: Schemas['PostDetailDto']['status'] =
          mode === 'now'
            ? 'published'
            : mode === 'draft'
              ? 'draft'
              : mode === 'queue'
                ? 'queued'
                : 'scheduled';
        const targetStatus: Schemas['PostResponsePlatformDto']['status'] =
          mode === 'now' ? 'published' : mode === 'queue' ? 'queued' : 'scheduled';
        const syntheticId = `66b2${Date.now().toString(16).padStart(20, '0').slice(0, 20)}`;

        const newPost: Schemas['PostDetailDto'] = {
          _id: syntheticId,
          id: syntheticId,
          profileId: activeProfileId,
          status: postStatus,
          content: content.trim(),
          scheduledFor: scheduledForIso ?? (mode === 'queue' ? new Date(Date.now() + 2 * 3600 * 1000).toISOString() : null),
          timezone,
          exactTiming: mode === 'schedule',
          scheduleAdjusted: false,
          scheduleKind: mode === 'queue' ? 'recurring' : mode === 'schedule' ? 'absolute' : null,
          queueId: mode === 'queue' ? selectedQueueId || null : null,
          queueSlot: null,
          approvalStatus: null,
          approvalNote: null,
          approvalReviewedAt: null,
          internalNotes: null,
          createdAt: nowIso,
          updatedAt: nowIso,
          platforms: selectedAccounts
            .filter((acc) => isPostablePlatform(acc.platform))
            .map((acc) => ({
              accountId: acc.id,
              platform: acc.platform as PostablePlatform,
              status: targetStatus,
              ...(mode === 'now'
                ? {
                    publishedAt: nowIso,
                    platformPostUrl: `https://zumpo.io/demo/${acc.platform}/${syntheticId.slice(-6)}`,
                  }
                : { scheduledFor: scheduledForIso }),
            })),
        };

        setPosts((prev) => [newPost, ...prev]);
        setFeedback({
          tone: 'success',
          text: `Demo post ${postStatus} across ${selectedAccounts.length} channel${selectedAccounts.length === 1 ? '' : 's'}${
            showLinkTaxGuard && autoThreadLinks ? ' with X autoThreadLinks ($0.015 tier)' : ''
          }.`,
        });
        setContent('');
        setIdempotencyKey(createClientIdempotencyKey());
        setSubmitting(false);
      }, 280);
      return;
    }

    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'idempotency-key': idempotencyKey,
    };
    if (passcodeProtected && passcode.trim() !== '') {
      headers['x-open-buffer-passcode'] = passcode.trim();
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/posts', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          content,
          mode,
          targets: selectedAccounts.map((account) => ({
            accountId: account.id,
            platform: account.platform,
            profileId: account.profileId,
          })),
          ...(scheduledForIso ? { scheduledFor: scheduledForIso, timezone } : {}),
          ...(mode === 'queue' && selectedQueueId ? { queueId: selectedQueueId } : {}),
          autoThreadLinks: hasTwitterSelected && autoThreadLinks,
        }),
      });

      const json = (await response.json()) as {
        error?: string;
        message?: string;
        existingPost?: boolean;
        post?: Schemas['CreatedPostDto'];
      };

      if (!response.ok) {
        throw new Error(json.error ?? `Failed to create post (HTTP ${response.status}).`);
      }

      setFeedback({
        tone: 'success',
        text: json.existingPost
          ? `Idempotent replay matched existing post (${json.post?.id ?? 'ok'}).`
          : (json.message ?? 'Post created successfully.'),
      });
      setContent('');
      setAutoThreadLinks(false);
      setIdempotencyKey(createClientIdempotencyKey());
      await fetchPosts(statusFilter);
    } catch (error) {
      setFeedback({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Could not submit post.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetry = async (postId: string) => {
    setFeedback(null);
    setRetryingPostId(postId);

    if (isDemoMode) {
      window.setTimeout(() => {
        const nowIso = new Date().toISOString();
        setPosts((prev) =>
          prev.map((post) => {
            if (post.id !== postId) return post;
            return {
              ...post,
              status: 'published',
              updatedAt: nowIso,
              platforms: (post.platforms ?? []).map((target) =>
                target.status === 'failed'
                  ? {
                      ...target,
                      status: 'published',
                      errorMessage: undefined,
                      errorCategory: undefined,
                      publishedAt: nowIso,
                      platformPostUrl: `https://zumpo.io/demo/${target.platform}/retried-${postId.slice(-5)}`,
                    }
                  : target,
              ),
            };
          }),
        );
        setFeedback({
          tone: 'success',
          text: 'Failed target retried idempotently and marked delivered in demo timeline.',
        });
        setRetryingPostId(null);
      }, 360);
      return;
    }

    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'idempotency-key': createClientIdempotencyKey(),
    };
    if (passcodeProtected && passcode.trim() !== '') {
      headers['x-open-buffer-passcode'] = passcode.trim();
    }

    try {
      const response = await fetch(`/api/posts/${encodeURIComponent(postId)}/retry`, {
        method: 'POST',
        headers,
        body: JSON.stringify({}),
      });
      const json = (await response.json()) as { error?: string; message?: string };
      if (!response.ok) {
        throw new Error(json.error ?? `Retry failed (HTTP ${response.status}).`);
      }
      setFeedback({ tone: 'success', text: json.message ?? 'Retry queued.' });
      await fetchPosts(statusFilter);
    } catch (error) {
      setFeedback({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Retry request failed.',
      });
    } finally {
      setRetryingPostId(null);
    }
  };

  const submitLabel: Readonly<Record<PublishMode, string>> = {
    schedule: 'Schedule Post',
    now: 'Publish Now',
    queue: 'Add to Queue',
    draft: 'Save Draft',
  };

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      {/* Top Studio Bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#09090b]/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1520px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-100 font-mono text-xs font-bold tracking-tight text-zinc-950 shadow-sm">
              ob
            </div>
            <div className="flex items-baseline gap-2.5">
              <h1 className="text-sm font-semibold tracking-tight text-zinc-100">open-buffer</h1>
              <span className="hidden font-mono text-[11px] text-zinc-500 sm:inline">
                @zumpo/sdk publishing studio
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {isDemoMode ? (
              <button
                type="button"
                onClick={() => setShowSetupDrawer((prev) => !prev)}
                className="studio-press inline-flex h-8 items-center gap-2 rounded-lg bg-amber-500/12 px-3 font-mono text-[11px] font-medium text-amber-300 ring-1 ring-amber-500/25 hover:bg-amber-500/20"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                <span>INTERACTIVE DEMO</span>
                <span className="hidden text-amber-200/70 sm:inline">/ Connect API Key</span>
              </button>
            ) : (
              <span className="inline-flex h-8 items-center gap-2 rounded-lg bg-emerald-500/10 px-3 font-mono text-[11px] font-medium text-emerald-300 ring-1 ring-emerald-500/25">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span>LIVE WORKSPACE</span>
              </span>
            )}

            {passcodeProtected && !isDemoMode && (
              <label className="hidden items-center gap-1.5 rounded-lg bg-[#141418] px-2.5 py-1 ring-1 ring-white/[0.08] md:inline-flex">
                <Lock className="h-3.5 w-3.5 text-zinc-500" />
                <input
                  type="password"
                  placeholder="Write passcode"
                  value={passcode}
                  onChange={(event) => handlePasscodeChange(event.target.value)}
                  autoComplete="current-password"
                  className="w-28 bg-transparent font-mono text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                />
              </label>
            )}

            {!isDemoMode && (
              <button
                type="button"
                onClick={() => void refreshAll()}
                disabled={loadingData}
                className="studio-press inline-flex h-8 items-center gap-1.5 rounded-lg bg-zinc-900 px-3 text-xs font-medium text-zinc-200 ring-1 ring-white/[0.08] hover:bg-zinc-800 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} />
                <span>{loadingData ? 'Syncing' : 'Refresh'}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Collapsible Connect API Key drawer in Demo Mode */}
      {isDemoMode && showSetupDrawer && (
        <div className="border-b border-white/[0.07] bg-[#0e0e12]">
          <div className="mx-auto max-w-[1520px] px-4 py-4 sm:px-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-[11px] font-semibold tracking-[0.08em] text-amber-300 uppercase">
                  Connect Your Live Zumpo Workspace
                </p>
                <p className="mt-1 text-sm text-zinc-400 [text-wrap:pretty]">
                  You are exploring full interactive demo data. Add <code className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-xs text-zinc-200">ZUMPO_API_KEY</code> in{' '}
                  <code className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-xs text-zinc-200">.env.local</code> to publish directly to your real accounts via{' '}
                  <code className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-xs text-zinc-200">@zumpo/sdk</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSetupDrawer(false)}
                aria-label="Close setup instructions"
                className="studio-press flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
              {[
                {
                  key: 'ZUMPO_API_KEY',
                  desc: 'Required. Create an API key at zumpo.io (first 2 connected accounts free permanently).',
                },
                {
                  key: 'ZUMPO_PROFILE_ID',
                  desc: 'Optional. Scope connected accounts, queues, and posts to one Zumpo profile.',
                },
                {
                  key: 'OPEN_BUFFER_PASSCODE',
                  desc: 'Optional. Guards POST /api/posts and retry routes on public deployments.',
                },
              ].map((env) => (
                <div key={env.key} className="studio-card-inset rounded-xl p-3">
                  <code className="font-mono text-xs font-semibold text-zinc-100">{env.key}</code>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">{env.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {loadError && (
        <div className="mx-auto max-w-[1520px] px-4 pt-4 sm:px-6">
          <div className="flex items-center gap-2.5 rounded-xl bg-rose-500/10 px-4 py-3 text-sm text-rose-200 ring-1 ring-rose-500/30">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>{loadError}</span>
          </div>
        </div>
      )}

      {/* 3-Column Publishing Studio */}
      <main className="mx-auto grid max-w-[1520px] grid-cols-1 gap-5 px-4 py-5 sm:px-6 lg:grid-cols-12">
        {/* LEFT SIDEBAR: Workspace Switcher + Connected Accounts + Quick Views */}
        <aside className="animate-studio-in stagger-1 space-y-4 lg:col-span-3">
          {/* Workspace Profile Switcher */}
          <section className="studio-panel rounded-2xl p-3">
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold tracking-[0.08em] text-zinc-400 uppercase">
                Workspace Profile
              </span>
              <span className="font-mono text-[10px] text-zinc-500">
                {availableProfiles.length} active
              </span>
            </div>
            <div className="space-y-1.5">
              {availableProfiles.map((profile) => {
                const isActive = profile.id === activeProfileId;
                return (
                  <button
                    key={profile.id}
                    type="button"
                    onClick={() => handleProfileSwitch(profile.id)}
                    className={`studio-press flex w-full items-center justify-between rounded-[10px] px-3 py-2.5 text-left ${
                      isActive
                        ? 'bg-zinc-100/[0.08] text-zinc-100 ring-1 ring-white/[0.14]'
                        : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold">{profile.name}</p>
                      <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                        {profile.handleSummary}
                      </p>
                    </div>
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        isActive ? 'bg-emerald-400' : 'bg-zinc-700'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </section>

          {/* Quick View Filters */}
          <section className="studio-panel rounded-2xl p-3">
            <div className="mb-2 px-1">
              <span className="text-[11px] font-semibold tracking-[0.08em] text-zinc-400 uppercase">
                Studio Views
              </span>
            </div>
            <nav className="space-y-1" aria-label="Studio views">
              {(
                [
                  {
                    id: 'compose',
                    label: 'Compose',
                    count: statusCounts.all,
                    icon: PenSquare,
                  },
                  {
                    id: 'scheduled',
                    label: 'Scheduled',
                    count: statusCounts.scheduled,
                    icon: CalendarClock,
                  },
                  {
                    id: 'published',
                    label: 'Published',
                    count: statusCounts.published,
                    icon: CheckCircle2,
                  },
                  {
                    id: 'failed',
                    label: 'Failed',
                    count: statusCounts.failed,
                    icon: AlertTriangle,
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = sidebarNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSidebarFilter(item.id)}
                    className={`studio-press flex w-full items-center justify-between rounded-[10px] px-3 py-2 text-xs font-medium ${
                      active
                        ? 'bg-zinc-100 text-zinc-950'
                        : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon className="h-3.5 w-3.5" />
                      <span>{item.label}</span>
                    </span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                        active
                          ? 'bg-zinc-950/15 text-zinc-950'
                          : item.id === 'failed' && item.count > 0
                            ? 'bg-rose-500/15 text-rose-300'
                            : 'bg-white/[0.06] text-zinc-400'
                      }`}
                    >
                      {item.count}
                    </span>
                  </button>
                );
              })}
            </nav>
          </section>

          {/* Connected Accounts */}
          <section className="studio-panel rounded-2xl p-3">
            <div className="mb-2.5 flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold tracking-[0.08em] text-zinc-400 uppercase">
                Connected Accounts
              </span>
              <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                {selectedAccounts.length}/{visibleAccounts.length}
              </span>
            </div>

            {visibleAccounts.length === 0 ? (
              <p className="rounded-xl bg-[#0d0d10] p-3 text-xs leading-relaxed text-zinc-500">
                {loadingData
                  ? 'Loading connected social accounts...'
                  : 'No active accounts found for this profile.'}
              </p>
            ) : (
              <div className="space-y-1.5">
                {visibleAccounts.map((account) => {
                  const selected = selectedAccountIds.includes(account.id);
                  const disabled = account.status !== 'active';
                  const accent = getPlatformAccentClasses(account.platform);
                  return (
                    <button
                      key={account.id}
                      type="button"
                      role="checkbox"
                      aria-checked={selected}
                      disabled={disabled}
                      onClick={() => toggleAccount(account)}
                      className={`studio-press flex w-full items-center justify-between gap-2.5 rounded-[10px] px-2.5 py-2 text-left disabled:opacity-40 ${
                        selected
                          ? 'bg-zinc-100/[0.07] ring-1 ring-white/[0.14]'
                          : 'bg-[#0e0e11] ring-1 ring-white/[0.04] hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ring-1 ${accent.badge} ${accent.ring}`}
                        >
                          <PlatformIcon platform={account.platform} className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-zinc-100">
                            @{account.username}
                          </p>
                          <p className="font-mono text-[10px] text-zinc-500">
                            {platformLabel(account.platform)}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] transition-[background-color,border-color] duration-150 ${
                          selected
                            ? 'bg-zinc-100 text-zinc-950'
                            : 'border border-zinc-700 bg-transparent text-transparent'
                        }`}
                      >
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* X Link-Tax Cost Reference Card */}
          <div className="studio-card-inset rounded-2xl p-3.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-semibold tracking-[0.08em] text-zinc-400 uppercase">
                X API Cost Guard
              </span>
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300 tabular-nums">
                -{TWITTER_LINK_TAX_SAVINGS_PERCENT}
              </span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <div className="rounded-lg bg-zinc-900/90 p-2 ring-1 ring-white/[0.05]">
                <p className="font-mono text-[10px] text-zinc-500">Root w/ URL</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-amber-300 tabular-nums">
                  {TWITTER_LINK_POST_COST_USD}
                </p>
              </div>
              <div className="rounded-lg bg-zinc-900/90 p-2 ring-1 ring-emerald-500/20">
                <p className="font-mono text-[10px] text-zinc-500">Auto-Thread</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-emerald-300 tabular-nums">
                  {TWITTER_TEXT_POST_COST_USD}
                </p>
              </div>
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-zinc-500">
              Official X API charges {TWITTER_LINK_TAX_MULTIPLIER} more for root posts containing
              external links.
            </p>
          </div>
        </aside>

        {/* CENTER COLUMN: Distraction-Free Composer + Link-Tax Guard + Native Preview */}
        <section className="animate-studio-in stagger-2 space-y-4 lg:col-span-5">
          {/* Composer Shell */}
          <div className="studio-panel rounded-2xl p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold tracking-tight text-zinc-100 [text-wrap:balance]">
                  Composer
                </h2>
                <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                  {[...content].length} chars
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {DEMO_QUICK_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() => setContent(tpl.text)}
                    className="studio-press rounded-md bg-white/[0.04] px-2 py-1 font-mono text-[10px] text-zinc-400 ring-1 ring-white/[0.07] hover:bg-white/[0.09] hover:text-zinc-100"
                    title={tpl.tag}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Editor Surface */}
            <div className="studio-card-inset rounded-xl p-3.5 focus-within:ring-1 focus-within:ring-zinc-400/40">
              <textarea
                value={content}
                onChange={(event) => setContent(event.target.value)}
                rows={6}
                placeholder="Write once, schedule everywhere. Paste an https:// URL with X selected to preview the 13.3x link-tax guard..."
                className="w-full resize-none bg-transparent text-[14.5px] leading-[1.65] text-zinc-100 placeholder:text-zinc-600 focus:outline-none"
              />

              {/* Multi-Platform Character Meters */}
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/[0.06] pt-3 sm:grid-cols-4">
                {METER_PLATFORMS.map((item) => {
                  const budget = getPlatformCharBudget(item.platform, content, {
                    autoThreadLinks: item.platform === 'twitter' && autoThreadLinks,
                  });
                  const pct = Math.min(100, Math.round((budget.used / budget.limit) * 100));
                  const isTargeted = selectedAccounts.some((acc) => acc.platform === item.platform);
                  return (
                    <div
                      key={item.platform}
                      className={`rounded-lg px-2.5 py-2 transition-[background-color,opacity] duration-150 ${
                        isTargeted
                          ? 'bg-white/[0.04] ring-1 ring-white/[0.08]'
                          : 'bg-transparent opacity-50 ring-1 ring-white/[0.04]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] font-medium text-zinc-300">
                          <PlatformIcon platform={item.platform} className="h-3 w-3" />
                          {item.short}
                        </span>
                        <span
                          className={`font-mono text-[10px] tabular-nums ${
                            budget.overLimit
                              ? 'font-semibold text-rose-400'
                              : pct > 85
                                ? 'text-amber-300'
                                : 'text-zinc-400'
                          }`}
                        >
                          {budget.used}/{budget.limit}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-zinc-800">
                        <div
                          className={`h-full rounded-full transition-[width,background-color] duration-200 ${
                            budget.overLimit
                              ? 'bg-rose-500'
                              : pct > 85
                                ? 'bg-amber-400'
                                : isTargeted
                                  ? 'bg-zinc-200'
                                  : 'bg-zinc-600'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Signature X 13.3x Link-Tax Guard Card */}
            {showLinkTaxGuard && (
              <div
                className={`mt-3.5 rounded-xl p-3.5 transition-[background-color,box-shadow] duration-200 ${
                  autoThreadLinks
                    ? 'bg-emerald-950/30 shadow-[0_0_0_1px_rgba(16,185,129,0.28)]'
                    : 'bg-amber-950/25 shadow-[0_0_0_1px_rgba(245,158,11,0.3)]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {autoThreadLinks ? (
                        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
                      ) : (
                        <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" />
                      )}
                      <span className="text-xs font-semibold text-zinc-100">
                        {autoThreadLinks
                          ? 'X 13.3x Link-Tax Guard Active'
                          : 'X 13.3x Link-Tax Detected'}
                      </span>

                      {/* $0.200 vs $0.015 Cost Pill */}
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-black/40 px-2.5 py-0.5 font-mono text-[11px] tabular-nums ring-1 ring-white/10">
                        <span
                          className={
                            autoThreadLinks
                              ? 'text-zinc-500 line-through'
                              : 'font-semibold text-amber-300'
                          }
                        >
                          {TWITTER_LINK_POST_COST_USD}
                        </span>
                        <span className="text-zinc-600">-&gt;</span>
                        <span className="font-semibold text-emerald-300">
                          {TWITTER_TEXT_POST_COST_USD}
                        </span>
                      </span>
                    </div>

                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-400 [text-wrap:pretty]">
                      {autoThreadLinks
                        ? `options.autoThreadLinks: true strips URLs from Tweet 1 and threads them into an instant first reply, saving ${TWITTER_LINK_TAX_SAVINGS_PERCENT} per X post.`
                        : `External links in an X root post bill at ${TWITTER_LINK_POST_COST_USD} instead of ${TWITTER_TEXT_POST_COST_USD}. Toggle Auto-thread links to save ${TWITTER_LINK_TAX_SAVINGS_PERCENT}.`}
                    </p>
                  </div>

                  {/* Animated 1-click Auto-thread links toggle */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoThreadLinks}
                    onClick={() => setAutoThreadLinks((prev) => !prev)}
                    className="studio-press inline-flex shrink-0 items-center gap-2.5 rounded-lg bg-black/40 px-3 py-2 ring-1 ring-white/10 hover:bg-black/60"
                  >
                    <span className="text-xs font-medium text-zinc-200">Auto-thread links</span>
                    <span
                      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-200 ${
                        autoThreadLinks ? 'bg-emerald-500' : 'bg-zinc-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                          autoThreadLinks ? 'translate-x-[18px]' : 'translate-x-[3px]'
                        }`}
                      />
                    </span>
                  </button>
                </div>

                {/* Live Split Preview: Tweet 1 -> Connector -> Tweet 2 */}
                {autoThreadLinks && linkSplitPreview && (
                  <div className="mt-3 rounded-lg bg-[#0a0a0d]/90 p-3 ring-1 ring-white/[0.06]">
                    <div className="flex gap-3">
                      <div className="flex flex-col items-center pt-1">
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 font-mono text-[10px] font-bold text-emerald-300 ring-1 ring-emerald-500/40">
                          1
                        </span>
                        <div className="my-1 w-[2px] flex-1 rounded-full bg-gradient-to-b from-emerald-500/60 to-sky-500/50" />
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-500/20 font-mono text-[10px] font-bold text-sky-300 ring-1 ring-sky-500/40">
                          2
                        </span>
                      </div>

                      <div className="min-w-0 flex-1 space-y-2.5">
                        <div className="rounded-lg bg-white/[0.03] px-3 py-2 ring-1 ring-white/[0.06]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] font-semibold tracking-wider text-emerald-300 uppercase">
                              Tweet 1 (Root -- {TWITTER_TEXT_POST_COST_USD})
                            </span>
                            <span className="font-mono text-[10px] text-zinc-500 tabular-nums">
                              {[...linkSplitPreview.mainText].length}/280
                            </span>
                          </div>
                          <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-200">
                            {linkSplitPreview.mainText}
                          </p>
                        </div>

                        <div className="rounded-lg bg-white/[0.03] px-3 py-2 ring-1 ring-sky-500/20">
                          <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-wider text-sky-300 uppercase">
                            <Link2 className="h-3 w-3" />
                            <span>Tweet 2 (Auto-Reply with URL)</span>
                          </div>
                          <p className="mt-1 whitespace-pre-wrap break-all font-mono text-xs text-sky-400">
                            {linkSplitPreview.replyText}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {autoThreadLinks && !linkSplitPreview && (
                  <p className="mt-2.5 text-xs text-amber-200/80">
                    Add commentary text alongside your URL so Tweet 1 has a non-empty body when the
                    link moves into Tweet 2.
                  </p>
                )}
              </div>
            )}

            {/* Publish Mode Tabs */}
            <div className="mt-4">
              <div
                className="grid grid-cols-4 gap-1 rounded-xl bg-[#0b0b0e] p-1 ring-1 ring-white/[0.06]"
                role="tablist"
                aria-label="Publish mode"
              >
                {(
                  [
                    { id: 'schedule', label: 'Schedule', icon: CalendarClock },
                    { id: 'queue', label: 'Queue', icon: Layers },
                    { id: 'now', label: 'Publish', icon: Send },
                    { id: 'draft', label: 'Draft', icon: FileEdit },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = mode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setMode(tab.id)}
                      className={`studio-press inline-flex items-center justify-center gap-1.5 rounded-[8px] px-2 py-2 text-xs font-medium ${
                        active
                          ? 'bg-zinc-100 text-zinc-950 shadow-sm'
                          : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-2.5 rounded-xl bg-[#0d0d10] p-3 ring-1 ring-white/[0.06]">
                {mode === 'schedule' && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="ob-schedule-time"
                        className="mb-1 block font-mono text-[10px] tracking-wider text-zinc-400 uppercase"
                      >
                        Date &amp; Time
                      </label>
                      <input
                        id="ob-schedule-time"
                        type="datetime-local"
                        value={scheduledLocal}
                        onChange={(event) => setScheduledLocal(event.target.value)}
                        className="w-full rounded-lg bg-[#141418] px-2.5 py-2 font-mono text-xs text-zinc-100 ring-1 ring-white/[0.08] focus:ring-zinc-400/50 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="ob-schedule-tz"
                        className="mb-1 block font-mono text-[10px] tracking-wider text-zinc-400 uppercase"
                      >
                        IANA Timezone
                      </label>
                      <select
                        id="ob-schedule-tz"
                        value={timezone}
                        onChange={(event) => setTimezone(event.target.value)}
                        className="w-full rounded-lg bg-[#141418] px-2.5 py-2 font-mono text-xs text-zinc-100 ring-1 ring-white/[0.08] focus:ring-zinc-400/50 focus:outline-none"
                      >
                        {timezoneChoices.map((tz) => (
                          <option key={tz} value={tz} className="bg-zinc-900">
                            {tz}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {mode === 'queue' && (
                  <div>
                    <label
                      htmlFor="ob-queue-select"
                      className="mb-1 block font-mono text-[10px] tracking-wider text-zinc-400 uppercase"
                    >
                      Recurring Queue Slot
                    </label>
                    {matchingQueues.length === 0 ? (
                      <p className="text-xs text-zinc-500">
                        No recurring queues configured for this profile yet.
                      </p>
                    ) : (
                      <select
                        id="ob-queue-select"
                        value={selectedQueueId}
                        onChange={(event) => setSelectedQueueId(event.target.value)}
                        className="w-full rounded-lg bg-[#141418] px-2.5 py-2 font-mono text-xs text-zinc-100 ring-1 ring-white/[0.08] focus:ring-zinc-400/50 focus:outline-none"
                      >
                        {matchingQueues.map((queue) => (
                          <option key={queue.id} value={queue.id} className="bg-zinc-900">
                            {queue.name} ({queue.slots.length} weekly slots, {queue.timezone})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

                {mode === 'now' && (
                  <p className="flex items-center gap-2 text-xs text-zinc-400">
                    <Sparkles className="h-3.5 w-3.5 text-zinc-300" />
                    <span>
                      Dispatches immediately to{' '}
                      <strong className="font-mono text-zinc-100 tabular-nums">
                        {selectedAccounts.length}
                      </strong>{' '}
                      target{selectedAccounts.length === 1 ? '' : 's'} with{' '}
                      <code className="font-mono text-zinc-200">publishNow: true</code>.
                    </span>
                  </p>
                )}

                {mode === 'draft' && (
                  <p className="flex items-center gap-2 text-xs text-zinc-400">
                    <FileEdit className="h-3.5 w-3.5 text-zinc-300" />
                    <span>
                      Persists as an unscheduled draft using{' '}
                      <code className="font-mono text-zinc-200">isDraft: true</code>.
                    </span>
                  </p>
                )}
              </div>
            </div>

            {/* Action Bar + Idempotency-Key Chip */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-3.5">
              <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#0d0d10] px-2.5 py-1.5 font-mono text-[11px] text-zinc-400 ring-1 ring-white/[0.07]">
                <KeyRound className="h-3 w-3 text-zinc-500" />
                <span className="text-zinc-500">Idempotency-Key:</span>
                <span className="text-zinc-200 tabular-nums">{idempotencyKey.slice(0, 12)}</span>
                <button
                  type="button"
                  onClick={() => void handleCopyIdempotencyKey()}
                  title="Copy Idempotency-Key"
                  className="studio-press relative ml-1 flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100"
                >
                  <Copy
                    className={`h-3 w-3 transition-[opacity,transform,filter] duration-200 ${
                      copiedIdemKey ? 'scale-25 opacity-0 blur-[4px]' : 'scale-100 opacity-100 blur-0'
                    }`}
                  />
                  <Check
                    className={`absolute h-3 w-3 text-emerald-400 transition-[opacity,transform,filter] duration-200 ${
                      copiedIdemKey ? 'scale-100 opacity-100 blur-0' : 'scale-25 opacity-0 blur-[4px]'
                    }`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setIdempotencyKey(createClientIdempotencyKey())}
                  title="Generate fresh Idempotency-Key"
                  className="studio-press flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-100"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              </div>

              <button
                type="button"
                disabled={
                  submitting ||
                  selectedAccounts.length === 0 ||
                  content.trim() === '' ||
                  hasOverBudgetPlatform ||
                  (mode === 'queue' && matchingQueues.length === 0)
                }
                onClick={() => void handleSubmit()}
                className="studio-press inline-flex h-10 items-center gap-2 rounded-xl bg-zinc-100 px-4 text-xs font-semibold text-zinc-950 shadow-sm hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{submitting ? 'Dispatching...' : submitLabel[mode]}</span>
              </button>
            </div>

            {feedback && (
              <div
                className={`mt-3 flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs ${
                  feedback.tone === 'success'
                    ? 'bg-emerald-500/12 text-emerald-200 ring-1 ring-emerald-500/25'
                    : 'bg-rose-500/12 text-rose-200 ring-1 ring-rose-500/25'
                }`}
              >
                {feedback.tone === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}
          </div>

          {/* Live Native Social Card Preview */}
          <NativePostPreview
            channel={previewChannel}
            onSelectChannel={setPreviewChannel}
            content={content}
            autoThreadLinks={autoThreadLinks}
            accountName={previewAccount.name}
            accountHandle={previewAccount.handle}
            scheduledSummary={scheduledSummary}
            selectedPlatforms={selectedAccounts.map((acc) => acc.platform)}
          />
        </section>

        {/* RIGHT RAIL: Queue & Timeline */}
        <aside className="animate-studio-in stagger-3 lg:col-span-4">
          <div className="studio-panel rounded-2xl p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-zinc-100">
                  Queue &amp; Timeline
                </h2>
                <p className="mt-0.5 font-mono text-[11px] text-zinc-500 tabular-nums">
                  {filteredPosts.length} post{filteredPosts.length === 1 ? '' : 's'} shown
                </p>
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#0d0d10] px-2.5 py-1 font-mono text-[10px] text-zinc-400 ring-1 ring-white/[0.07]">
                <Clock3 className="h-3 w-3 text-zinc-500" />
                {timezone}
              </span>
            </div>

            {/* Filter Pills */}
            <div
              className="mb-3.5 flex flex-wrap gap-1.5"
              role="tablist"
              aria-label="Filter timeline by status"
            >
              {STATUS_FILTERS.map((item) => {
                const active = statusFilter === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setStatusFilter(item.value);
                      if (item.value === 'scheduled' || item.value === 'published' || item.value === 'failed') {
                        setSidebarNav(item.value);
                      } else if (item.value === 'all') {
                        setSidebarNav('compose');
                      }
                      if (!isDemoMode) {
                        void fetchPosts(item.value).catch((error) => {
                          setLoadError(
                            error instanceof Error ? error.message : 'Failed to filter posts.',
                          );
                        });
                      }
                    }}
                    className={`studio-press rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                      active
                        ? 'bg-zinc-100 text-zinc-950'
                        : 'bg-white/[0.04] text-zinc-400 ring-1 ring-white/[0.06] hover:bg-white/[0.08] hover:text-zinc-200'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {/* Posts Feed */}
            {filteredPosts.length === 0 ? (
              <div className="studio-card-inset rounded-xl p-6 text-center">
                <Terminal className="mx-auto h-5 w-5 text-zinc-600" />
                <p className="mt-2 text-xs font-medium text-zinc-300">
                  {loadingData ? 'Loading timeline...' : 'No posts in this view yet'}
                </p>
                <p className="mt-1 text-[11px] text-zinc-500">
                  Schedule, queue, or publish a post from the center studio to watch it land here.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredPosts.map((post) => {
                  const retryable = canRetryPost(post);
                  const failedTargets = (post.platforms ?? []).filter(
                    (target) => target.status === 'failed' && target.errorMessage,
                  );

                  return (
                    <article
                      key={post.id}
                      className="studio-card-inset rounded-xl p-3.5 transition-[box-shadow] duration-150 hover:shadow-[0_0_0_1px_rgba(255,255,255,0.12)]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${statusPillClasses(post.status)}`}
                        >
                          {post.status}
                        </span>
                        <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                          {post.scheduledFor
                            ? formatDateTime(post.scheduledFor)
                            : formatDateTime(post.createdAt)}
                        </span>
                      </div>

                      <p className="mt-2.5 line-clamp-3 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-zinc-200 [text-wrap:pretty]">
                        {post.content && post.content.trim() !== ''
                          ? post.content
                          : '(No text content)'}
                      </p>

                      {/* Target Delivery Chips */}
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {(post.platforms ?? []).map((target) => {
                          const accent = getPlatformAccentClasses(target.platform);
                          return (
                            <span
                              key={`${post.id}-${target.accountId}-${target.platform}`}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#141418] px-2 py-1 text-[11px] ring-1 ring-white/[0.07]"
                            >
                              <span className={accent.text}>
                                <PlatformIcon platform={target.platform} className="h-3 w-3" />
                              </span>
                              <span className="font-mono text-[10px] text-zinc-300">
                                {accent.shortName}
                              </span>
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  target.status === 'published'
                                    ? 'bg-emerald-400'
                                    : target.status === 'failed'
                                      ? 'bg-rose-400'
                                      : 'bg-sky-400'
                                }`}
                              />
                              {target.platformPostUrl && (
                                <a
                                  href={target.platformPostUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center text-zinc-400 hover:text-zinc-100"
                                  title="Open published post"
                                >
                                  <ArrowUpRight className="h-3 w-3" />
                                </a>
                              )}
                            </span>
                          );
                        })}
                      </div>

                      {failedTargets.length > 0 && (
                        <div className="mt-2.5 rounded-lg bg-rose-500/10 px-2.5 py-2 font-mono text-[11px] leading-relaxed text-rose-200 ring-1 ring-rose-500/25">
                          <span className="font-semibold uppercase">
                            {failedTargets[0]!.platform}:
                          </span>{' '}
                          {failedTargets[0]!.errorMessage}
                        </div>
                      )}

                      {retryable && (
                        <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5">
                          <span className="font-mono text-[10px] text-zinc-500">
                            Idempotent target retry
                          </span>
                          <button
                            type="button"
                            disabled={retryingPostId === post.id}
                            onClick={() => void handleRetry(post.id)}
                            className="studio-press inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-950 hover:bg-white disabled:opacity-50"
                          >
                            <RotateCcw
                              className={`h-3 w-3 ${retryingPostId === post.id ? 'animate-spin' : ''}`}
                            />
                            <span>
                              {retryingPostId === post.id ? 'Retrying...' : 'Retry Failed'}
                            </span>
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </main>

      <footer className="mx-auto mt-4 flex max-w-[1520px] flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-4 py-4 font-mono text-[11px] text-zinc-500 sm:px-6">
        <span>
          Powered by{' '}
          <a
            href="https://zumpo.io"
            target="_blank"
            rel="noreferrer"
            className="text-zinc-300 underline decoration-zinc-700 underline-offset-4 hover:text-white"
          >
            Zumpo
          </a>{' '}
          /{' '}
          <a
            href="https://docs.zumpo.io"
            target="_blank"
            rel="noreferrer"
            className="text-zinc-300 underline decoration-zinc-700 underline-offset-4 hover:text-white"
          >
            API Reference
          </a>
        </span>
        <span>First 2 connected accounts free permanently. Live X publishing billed separately.</span>
      </footer>
    </div>
  );
}
