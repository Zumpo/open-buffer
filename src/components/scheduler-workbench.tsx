'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Schemas } from '@zumpo/sdk';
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

type PublishMode = 'schedule' | 'now' | 'queue' | 'draft';
type StatusFilter = 'all' | 'scheduled' | 'queued' | 'published' | 'draft' | 'failed';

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

export function SchedulerWorkbench({
  configured,
  passcodeProtected,
  defaultProfileId,
}: SchedulerWorkbenchProps) {
  const [accounts, setAccounts] = useState<Schemas['AccountDto'][]>([]);
  const [queues, setQueues] = useState<Schemas['QueueDto'][]>([]);
  const [posts, setPosts] = useState<Schemas['PostDetailDto'][]>([]);

  const [loadingData, setLoadingData] = useState<boolean>(configured);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedAccountIds, setSelectedAccountIds] = useState<string[]>([]);
  const [content, setContent] = useState<string>('');
  const [mode, setMode] = useState<PublishMode>('schedule');
  const [scheduledLocal, setScheduledLocal] = useState<string>(() => defaultScheduleLocal());
  const [timezone, setTimezone] = useState<string>('UTC');
  const [selectedQueueId, setSelectedQueueId] = useState<string>('');
  const [autoThreadLinks, setAutoThreadLinks] = useState<boolean>(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => createClientIdempotencyKey());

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
    [defaultProfileId],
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
        throw new Error(accountsJson.error ?? `Failed to load accounts (HTTP ${accountsRes.status}).`);
      }

      const queuesJson = (await queuesRes.json()) as {
        queues?: Schemas['QueueDto'][];
        error?: string;
      };
      if (!queuesRes.ok) {
        throw new Error(queuesJson.error ?? `Failed to load queues (HTTP ${queuesRes.status}).`);
      }

      const loadedAccounts = accountsJson.accounts ?? [];
      const loadedQueues = queuesJson.queues ?? [];
      setAccounts(loadedAccounts);
      setQueues(loadedQueues);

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

  const selectedAccounts = useMemo(
    () => accounts.filter((account) => selectedAccountIds.includes(account.id)),
    [accounts, selectedAccountIds],
  );

  const lockedProfileId = selectedAccounts[0]?.profileId ?? null;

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
      if (lockedProfileId && account.profileId !== lockedProfileId) {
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

  if (!configured) {
    return (
      <main className="ob-shell">
        <div className="ob-setup-card">
          <div className="ob-brand" style={{ marginBottom: 16 }}>
            <span className="ob-logo">ob</span>
            <div>
              <h1 className="ob-title">open-buffer</h1>
              <p className="ob-subtitle">
                Lightweight self-hosted Buffer and Typefully alternative powered by @zumpo/sdk
              </p>
            </div>
          </div>

          <p className="ob-muted">
            Add your Zumpo API key to start scheduling posts across X, LinkedIn, Instagram,
            Threads, Bluesky, and more without running a heavy Docker stack.
          </p>

          <div className="ob-setup-list">
            <div className="ob-setup-item">
              <code>ZUMPO_API_KEY</code>
              <div className="ob-muted" style={{ marginTop: 4 }}>
                Required. Create an API key at{' '}
                <a href="https://zumpo.io" target="_blank" rel="noreferrer">
                  zumpo.io
                </a>{' '}
                (first 2 connected accounts are free permanently; live X publishing is billed
                separately).
              </div>
            </div>
            <div className="ob-setup-item">
              <code>ZUMPO_PROFILE_ID</code>
              <div className="ob-muted" style={{ marginTop: 4 }}>
                Optional. Scope accounts, queues, and timeline posts to one Zumpo profile.
              </div>
            </div>
            <div className="ob-setup-item">
              <code>OPEN_BUFFER_PASSCODE</code>
              <div className="ob-muted" style={{ marginTop: 4 }}>
                Optional. Protects write routes (<code>POST /api/posts</code> and retry) on public
                Vercel deployments.
              </div>
            </div>
          </div>

          <p className="ob-muted">
            See the API reference at{' '}
            <a href="https://docs.zumpo.io" target="_blank" rel="noreferrer">
              docs.zumpo.io
            </a>
            .
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="ob-shell">
      <header className="ob-header">
        <div className="ob-brand">
          <span className="ob-logo">ob</span>
          <div>
            <h1 className="ob-title">open-buffer</h1>
            <p className="ob-subtitle">
              Self-hosted social scheduler on <code>@zumpo/sdk</code> with X{' '}
              {TWITTER_LINK_TAX_MULTIPLIER} link-tax guard
            </p>
          </div>
        </div>

        <div className="ob-header-actions">
          {passcodeProtected && (
            <label className="ob-passcode-bar">
              <span className="ob-muted" style={{ fontSize: 12 }}>
                Passcode
              </span>
              <input
                type="password"
                className="ob-passcode-input"
                placeholder="Write passcode"
                value={passcode}
                onChange={(event) => handlePasscodeChange(event.target.value)}
                autoComplete="current-password"
              />
            </label>
          )}

          <button
            type="button"
            className="ob-btn"
            onClick={() => void refreshAll()}
            disabled={loadingData}
          >
            {loadingData ? 'Syncing...' : 'Refresh'}
          </button>
        </div>
      </header>

      {loadError && (
        <div className="ob-banner" data-tone="error" style={{ marginBottom: 20 }}>
          {loadError}
        </div>
      )}

      <div className="ob-grid">
        <section className="ob-card">
          <div className="ob-section-head">
            <h2 className="ob-section-title">1. Connected Accounts</h2>
            <span className="ob-muted ob-mono">
              {selectedAccounts.length} / {accounts.length} selected
            </span>
          </div>

          {accounts.length === 0 ? (
            <p className="ob-muted">
              {loadingData
                ? 'Loading connected social accounts...'
                : 'No active social accounts found for this API key. Connect an account in your Zumpo dashboard.'}
            </p>
          ) : (
            <>
              <div className="ob-accounts-grid">
                {accounts.map((account) => {
                  const selected = selectedAccountIds.includes(account.id);
                  const disabled =
                    account.status !== 'active' ||
                    (lockedProfileId !== null && account.profileId !== lockedProfileId);
                  return (
                    <button
                      key={account.id}
                      type="button"
                      className="ob-account-pill"
                      data-selected={selected}
                      disabled={disabled}
                      onClick={() => toggleAccount(account)}
                      title={
                        account.status !== 'active'
                          ? `Account status: ${account.status}`
                          : disabled
                            ? 'All targets in a post must belong to the same Zumpo profile'
                            : `${platformLabel(account.platform)} - @${account.username}`
                      }
                    >
                      <span className="ob-platform-tag">{account.platform}</span>
                      <span>@{account.username}</span>
                    </button>
                  );
                })}
              </div>
              {lockedProfileId &&
                accounts.some((account) => account.profileId !== lockedProfileId) && (
                  <p className="ob-muted" style={{ marginTop: 8, fontSize: 12 }}>
                    Accounts from other profiles are disabled while profile{' '}
                    <code>{lockedProfileId.slice(-6)}</code> is selected.
                  </p>
                )}
            </>
          )}

          <div className="ob-section-head" style={{ marginTop: 22 }}>
            <h2 className="ob-section-title">2. Compose</h2>
            <span className="ob-muted ob-mono">{[...content].length} chars</span>
          </div>

          <textarea
            className="ob-textarea"
            placeholder="Write once, schedule everywhere. Paste an https:// link with X selected to trigger the 13.3x link-tax guard..."
            value={content}
            onChange={(event) => setContent(event.target.value)}
          />

          {charBudgets.length > 0 && (
            <div className="ob-budget-row">
              {charBudgets.map((budget) => (
                <span
                  key={budget.platform}
                  className="ob-budget-chip"
                  data-over={budget.overLimit}
                >
                  {budget.label}: {budget.used} / {budget.limit}
                </span>
              ))}
            </div>
          )}

          {showLinkTaxGuard && (
            <div className="ob-link-tax-box" data-enabled={autoThreadLinks}>
              <div className="ob-link-tax-top">
                <div>
                  <p className="ob-link-tax-title">
                    {autoThreadLinks
                      ? `X Link-Tax Guard Active: ${TWITTER_TEXT_POST_COST_USD} root post (saving ${TWITTER_LINK_TAX_SAVINGS_PERCENT})`
                      : `X ${TWITTER_LINK_TAX_MULTIPLIER} Link-Tax Warning (${TWITTER_LINK_POST_COST_USD} vs ${TWITTER_TEXT_POST_COST_USD})`}
                  </p>
                  <p className="ob-link-tax-copy">
                    {autoThreadLinks ? (
                      <>
                        <code>options.autoThreadLinks: true</code> is enabled. Links move into an
                        automatic first reply so the root post bills at{' '}
                        <strong className="ob-mono">{TWITTER_TEXT_POST_COST_USD}</strong> instead of{' '}
                        <strong className="ob-mono">{TWITTER_LINK_POST_COST_USD}</strong>.
                      </>
                    ) : (
                      <>
                        External URLs in an X root post trigger the{' '}
                        <strong className="ob-mono">{TWITTER_LINK_POST_COST_USD}</strong> link-post
                        rate ({TWITTER_LINK_TAX_MULTIPLIER} higher than{' '}
                        <strong className="ob-mono">{TWITTER_TEXT_POST_COST_USD}</strong> text-only).
                        Enable <code>autoThreadLinks</code> to save{' '}
                        <strong className="ob-mono">{TWITTER_LINK_TAX_SAVINGS_PERCENT}</strong>.
                      </>
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  className={autoThreadLinks ? 'ob-btn' : 'ob-btn ob-btn-amber'}
                  onClick={() => setAutoThreadLinks((prev) => !prev)}
                >
                  {autoThreadLinks
                    ? 'Disable autoThreadLinks'
                    : `Auto-Thread Links (Save ${TWITTER_LINK_TAX_SAVINGS_PERCENT})`}
                </button>
              </div>

              {autoThreadLinks && linkSplitPreview && (
                <div className="ob-split-preview">
                  <div className="ob-split-card">
                    <span className="ob-split-label">
                      Root Tweet ({TWITTER_TEXT_POST_COST_USD} text-only tier)
                    </span>
                    {linkSplitPreview.mainText}
                  </div>
                  <div className="ob-split-card">
                    <span className="ob-split-label">Automatic First Reply</span>
                    {linkSplitPreview.replyText}
                  </div>
                </div>
              )}

              {autoThreadLinks && !linkSplitPreview && (
                <p className="ob-muted" style={{ marginTop: 10 }}>
                  Add commentary around your URL so the root tweet is not empty after moving the
                  link into the first reply.
                </p>
              )}
            </div>
          )}

          <div className="ob-tabs" role="tablist" aria-label="Publish mode">
            {(
              [
                ['schedule', 'Schedule'],
                ['now', 'Publish Now'],
                ['queue', 'Add to Queue'],
                ['draft', 'Save Draft'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={mode === value}
                className="ob-tab"
                data-active={mode === value}
                onClick={() => setMode(value)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="ob-mode-panel">
            {mode === 'schedule' && (
              <div className="ob-field-row">
                <div>
                  <label className="ob-label" htmlFor="ob-schedule-time">
                    Date and time
                  </label>
                  <input
                    id="ob-schedule-time"
                    type="datetime-local"
                    className="ob-input"
                    value={scheduledLocal}
                    onChange={(event) => setScheduledLocal(event.target.value)}
                  />
                </div>
                <div>
                  <label className="ob-label" htmlFor="ob-schedule-tz">
                    IANA timezone
                  </label>
                  <select
                    id="ob-schedule-tz"
                    className="ob-select"
                    value={timezone}
                    onChange={(event) => setTimezone(event.target.value)}
                  >
                    {timezoneChoices.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {mode === 'now' && (
              <p className="ob-muted" style={{ margin: 0 }}>
                Publishes immediately to {selectedAccounts.length} selected account
                {selectedAccounts.length === 1 ? '' : 's'} using <code>publishNow: true</code>.
              </p>
            )}

            {mode === 'queue' && (
              <div>
                <label className="ob-label" htmlFor="ob-queue-select">
                  Recurring queue
                </label>
                {matchingQueues.length === 0 ? (
                  <p className="ob-muted" style={{ margin: 0 }}>
                    No recurring queues found for this profile. Create one in Zumpo or switch to
                    Schedule mode.
                  </p>
                ) : (
                  <select
                    id="ob-queue-select"
                    className="ob-select"
                    value={selectedQueueId}
                    onChange={(event) => setSelectedQueueId(event.target.value)}
                  >
                    {matchingQueues.map((queue) => (
                      <option key={queue.id} value={queue.id}>
                        {queue.name} ({queue.slots.length} slots, {queue.timezone})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {mode === 'draft' && (
              <p className="ob-muted" style={{ margin: 0 }}>
                Saves a draft in Zumpo using <code>isDraft: true</code> without scheduling delivery.
              </p>
            )}
          </div>

          <div className="ob-footer-bar">
            <div className="ob-idempotency">
              <span>Idempotency-Key: {idempotencyKey.slice(0, 13)}...</span>
              <button
                type="button"
                className="ob-btn ob-btn-ghost"
                onClick={() => setIdempotencyKey(createClientIdempotencyKey())}
                title="Generate a fresh Idempotency-Key"
              >
                New key
              </button>
            </div>

            <button
              type="button"
              className="ob-btn ob-btn-primary"
              disabled={
                submitting ||
                selectedAccounts.length === 0 ||
                content.trim() === '' ||
                hasOverBudgetPlatform ||
                (mode === 'queue' && matchingQueues.length === 0)
              }
              onClick={() => void handleSubmit()}
            >
              {submitting ? 'Submitting...' : submitLabel[mode]}
            </button>
          </div>

          {feedback && (
            <div className="ob-banner" data-tone={feedback.tone}>
              {feedback.text}
            </div>
          )}
        </section>

        <section className="ob-card">
          <div className="ob-section-head">
            <h2 className="ob-section-title">Upcoming &amp; Recent Posts</h2>
            <span className="ob-muted ob-mono">{posts.length} shown</span>
          </div>

          <div className="ob-filter-row" role="tablist" aria-label="Filter posts by status">
            {STATUS_FILTERS.map((item) => (
              <button
                key={item.value}
                type="button"
                className="ob-filter-pill"
                data-active={statusFilter === item.value}
                onClick={() => {
                  setStatusFilter(item.value);
                  void fetchPosts(item.value).catch((error) => {
                    setLoadError(
                      error instanceof Error ? error.message : 'Failed to filter posts.',
                    );
                  });
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          {posts.length === 0 ? (
            <p className="ob-muted">
              {loadingData
                ? 'Loading posts...'
                : 'No posts match this filter yet. Schedule or queue your first post on the left.'}
            </p>
          ) : (
            <div className="ob-timeline">
              {posts.map((post) => {
                const retryable = canRetryPost(post);
                const failedTargets = (post.platforms ?? []).filter(
                  (target) => target.status === 'failed' && target.errorMessage,
                );
                return (
                  <article key={post.id} className="ob-post-card">
                    <div className="ob-post-meta">
                      <span className="ob-badge" data-status={post.status}>
                        {post.status}
                      </span>
                      <span className="ob-muted ob-mono" style={{ fontSize: 12 }}>
                        {post.scheduledFor
                          ? `Scheduled ${formatDateTime(post.scheduledFor)}`
                          : `Created ${formatDateTime(post.createdAt)}`}
                      </span>
                    </div>

                    <p className="ob-post-content">
                      {post.content && post.content.trim() !== ''
                        ? post.content
                        : '(No text content)'}
                    </p>

                    <div className="ob-targets-row">
                      {(post.platforms ?? []).map((target) => (
                        <span
                          key={`${post.id}-${target.accountId}-${target.platform}`}
                          className="ob-target-chip"
                        >
                          <span className="ob-platform-tag">{target.platform}</span>
                          <span className="ob-badge" data-status={target.status}>
                            {target.status}
                          </span>
                          {target.platformPostUrl && (
                            <a
                              href={target.platformPostUrl}
                              target="_blank"
                              rel="noreferrer"
                              style={{ fontSize: 12 }}
                            >
                              View
                            </a>
                          )}
                        </span>
                      ))}
                    </div>

                    {failedTargets.length > 0 && (
                      <div className="ob-target-error">
                        {failedTargets[0]!.platform}: {failedTargets[0]!.errorMessage}
                      </div>
                    )}

                    {retryable && (
                      <div style={{ marginTop: 10 }}>
                        <button
                          type="button"
                          className="ob-btn"
                          disabled={retryingPostId === post.id}
                          onClick={() => void handleRetry(post.id)}
                        >
                          {retryingPostId === post.id ? 'Retrying...' : 'Retry failed targets'}
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <footer className="ob-footer-note">
        <span>
          Powered by{' '}
          <a href="https://zumpo.io" target="_blank" rel="noreferrer">
            Zumpo
          </a>{' '}
          &middot;{' '}
          <a href="https://docs.zumpo.io" target="_blank" rel="noreferrer">
            API Docs
          </a>
        </span>
        <span>
          First 2 connected accounts free permanently. Live X publishing billed separately.
        </span>
      </footer>
    </main>
  );
}
