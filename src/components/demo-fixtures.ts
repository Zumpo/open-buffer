import type { Schemas } from '@zumpo/sdk';

export interface DemoWorkspaceProfile {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly handleSummary: string;
}

export const DEMO_PROFILES: readonly DemoWorkspaceProfile[] = [
  {
    id: '66a100000000000000000001',
    name: 'Acme Launch Studio',
    role: 'Primary Brand',
    handleSummary: '4 channels connected',
  },
  {
    id: '66a100000000000000000002',
    name: 'Maya Chen (Founder)',
    role: 'Executive Voice',
    handleSummary: '2 channels connected',
  },
];

export const DEMO_DEFAULT_DRAFT =
  'We cut our X API publishing bill by 92.5% by moving external URLs into an automatic first reply.\n\nRoot tweet bills at $0.015 instead of $0.200 -- zero manual threading.\n\nFull breakdown and open-source starter: https://docs.zumpo.io/guides/x-link-tax';

export const DEMO_QUICK_TEMPLATES: ReadonlyArray<{
  readonly label: string;
  readonly tag: string;
  readonly text: string;
}> = [
  {
    label: 'Link-Tax Launch',
    tag: 'Triggers 13.3x guard',
    text: DEMO_DEFAULT_DRAFT,
  },
  {
    label: 'Release Notes',
    tag: 'Multi-channel',
    text: 'Shipped v0.4 of our social publishing API:\n\n- Idempotent scheduling across 17 platforms\n- Automatic X first-reply link threading\n- Per-target retry without duplicating delivered posts\n\nChangelog: https://zumpo.io/changelog',
  },
  {
    label: 'Text-Only Insight',
    tag: '$0.015 baseline',
    text: 'Most teams overestimate how much infrastructure a social scheduler needs. One Next.js App Router app, four API routes, and idempotency keys beat a 12-container stack every single time.',
  },
];

const now = Date.now();
const hour = 60 * 60 * 1000;

export const DEMO_ACCOUNTS: readonly Schemas['AccountDto'][] = [
  {
    id: 'acc_demo_x_brand',
    profileId: '66a100000000000000000001',
    platform: 'twitter',
    platformAccountId: '184920112',
    username: 'acme_cloud',
    displayName: 'Acme Cloud',
    avatarUrl: null,
    status: 'active',
    connectedAt: new Date(now - 24 * 14 * hour).toISOString(),
  },
  {
    id: 'acc_demo_li_brand',
    profileId: '66a100000000000000000001',
    platform: 'linkedin',
    platformAccountId: 'urn:li:org:994021',
    username: 'acme-cloud',
    displayName: 'Acme Cloud Engineering',
    avatarUrl: null,
    status: 'active',
    connectedAt: new Date(now - 24 * 14 * hour).toISOString(),
  },
  {
    id: 'acc_demo_bsky_brand',
    profileId: '66a100000000000000000001',
    platform: 'bluesky',
    platformAccountId: 'did:plc:acmecloud01',
    username: 'acme.bsky.social',
    displayName: 'Acme Cloud',
    avatarUrl: null,
    status: 'active',
    connectedAt: new Date(now - 24 * 9 * hour).toISOString(),
  },
  {
    id: 'acc_demo_ig_brand',
    profileId: '66a100000000000000000001',
    platform: 'instagram',
    platformAccountId: '178414009912',
    username: 'acme.studio',
    displayName: 'Acme Design & Dev',
    avatarUrl: null,
    status: 'active',
    connectedAt: new Date(now - 24 * 6 * hour).toISOString(),
  },
  {
    id: 'acc_demo_x_founder',
    profileId: '66a100000000000000000002',
    platform: 'twitter',
    platformAccountId: '184920999',
    username: 'mayachen_dev',
    displayName: 'Maya Chen',
    avatarUrl: null,
    status: 'active',
    connectedAt: new Date(now - 24 * 20 * hour).toISOString(),
  },
  {
    id: 'acc_demo_li_founder',
    profileId: '66a100000000000000000002',
    platform: 'linkedin',
    platformAccountId: 'urn:li:person:882104',
    username: 'maya-chen-cto',
    displayName: 'Maya Chen',
    avatarUrl: null,
    status: 'active',
    connectedAt: new Date(now - 24 * 20 * hour).toISOString(),
  },
];

export const DEMO_QUEUES: readonly Schemas['QueueDto'][] = [
  {
    id: 'queue_demo_launch',
    profileId: '66a100000000000000000001',
    name: 'Weekday Morning Launch',
    timezone: 'America/New_York',
    slots: [
      { id: 'slot_1', dayOfWeek: 1, time: '09:30' },
      { id: 'slot_2', dayOfWeek: 2, time: '09:30' },
      { id: 'slot_3', dayOfWeek: 4, time: '14:00' },
      { id: 'slot_4', dayOfWeek: 5, time: '10:15' },
    ],
    createdAt: new Date(now - 24 * 30 * hour).toISOString(),
    updatedAt: new Date(now - 24 * 2 * hour).toISOString(),
  },
  {
    id: 'queue_demo_founder',
    profileId: '66a100000000000000000002',
    name: 'Founder Daily Notes',
    timezone: 'America/Los_Angeles',
    slots: [
      { id: 'slot_5', dayOfWeek: 1, time: '08:45' },
      { id: 'slot_6', dayOfWeek: 3, time: '08:45' },
      { id: 'slot_7', dayOfWeek: 5, time: '08:45' },
    ],
    createdAt: new Date(now - 24 * 20 * hour).toISOString(),
    updatedAt: new Date(now - 24 * 1 * hour).toISOString(),
  },
];

export const DEMO_INITIAL_POSTS: readonly Schemas['PostDetailDto'][] = [
  {
    _id: '66b200000000000000000101',
    id: '66b200000000000000000101',
    profileId: '66a100000000000000000001',
    status: 'scheduled',
    content:
      'Q4 benchmark report is live: how first-party CAPI deduplication recovers 28% of attributed revenue lost to Safari ITP. Full dataset in the reply below.',
    scheduledFor: new Date(now + 3 * hour).toISOString(),
    timezone: 'America/New_York',
    exactTiming: true,
    scheduleAdjusted: false,
    scheduleKind: 'absolute',
    queueId: null,
    queueSlot: null,
    approvalStatus: null,
    approvalNote: null,
    approvalReviewedAt: null,
    internalNotes: null,
    createdAt: new Date(now - 2 * hour).toISOString(),
    updatedAt: new Date(now - 2 * hour).toISOString(),
    platforms: [
      {
        accountId: 'acc_demo_x_brand',
        platform: 'twitter',
        status: 'scheduled',
        scheduledFor: new Date(now + 3 * hour).toISOString(),
      },
      {
        accountId: 'acc_demo_li_brand',
        platform: 'linkedin',
        status: 'scheduled',
        scheduledFor: new Date(now + 3 * hour).toISOString(),
      },
      {
        accountId: 'acc_demo_bsky_brand',
        platform: 'bluesky',
        status: 'scheduled',
        scheduledFor: new Date(now + 3 * hour).toISOString(),
      },
    ],
  },
  {
    _id: '66b200000000000000000102',
    id: '66b200000000000000000102',
    profileId: '66a100000000000000000001',
    status: 'partial',
    content:
      'New Next.js App Router webhook starter: route Instagram comment keywords straight into Private DMs and HubSpot leads with zero polling.',
    scheduledFor: null,
    timezone: 'America/New_York',
    exactTiming: false,
    scheduleAdjusted: false,
    scheduleKind: null,
    queueId: null,
    queueSlot: null,
    approvalStatus: null,
    approvalNote: null,
    approvalReviewedAt: null,
    internalNotes: null,
    createdAt: new Date(now - 5 * hour).toISOString(),
    updatedAt: new Date(now - 5 * hour).toISOString(),
    platforms: [
      {
        accountId: 'acc_demo_x_brand',
        platform: 'twitter',
        status: 'published',
        publishedAt: new Date(now - 5 * hour).toISOString(),
        platformPostUrl: 'https://x.com/acme_cloud/status/1901482041102',
      },
      {
        accountId: 'acc_demo_ig_brand',
        platform: 'instagram',
        status: 'failed',
        errorCategory: 'platform_rate_limit',
        errorSource: 'platform',
        errorMessage: 'Upstream Meta Graph publishing window returned HTTP 429 (safe to retry).',
      },
    ],
  },
  {
    _id: '66b200000000000000000103',
    id: '66b200000000000000000103',
    profileId: '66a100000000000000000001',
    status: 'published',
    content:
      'Why we replaced three separate social scheduling tools with a single open-source Next.js studio backed by idempotent API keys.',
    scheduledFor: null,
    timezone: 'America/New_York',
    exactTiming: false,
    scheduleAdjusted: false,
    scheduleKind: null,
    queueId: null,
    queueSlot: null,
    approvalStatus: null,
    approvalNote: null,
    approvalReviewedAt: null,
    internalNotes: null,
    createdAt: new Date(now - 26 * hour).toISOString(),
    updatedAt: new Date(now - 26 * hour).toISOString(),
    platforms: [
      {
        accountId: 'acc_demo_x_brand',
        platform: 'twitter',
        status: 'published',
        publishedAt: new Date(now - 26 * hour).toISOString(),
        platformPostUrl: 'https://x.com/acme_cloud/status/1901129482100',
      },
      {
        accountId: 'acc_demo_li_brand',
        platform: 'linkedin',
        status: 'published',
        publishedAt: new Date(now - 26 * hour).toISOString(),
        platformPostUrl: 'https://linkedin.com/feed/update/urn:li:share:7294102819',
      },
      {
        accountId: 'acc_demo_bsky_brand',
        platform: 'bluesky',
        status: 'published',
        publishedAt: new Date(now - 26 * hour).toISOString(),
        platformPostUrl: 'https://bsky.app/profile/acme.bsky.social/post/3lkr92m',
      },
    ],
  },
  {
    _id: '66b200000000000000000104',
    id: '66b200000000000000000104',
    profileId: '66a100000000000000000002',
    status: 'scheduled',
    content:
      'Engineering leadership note: every queue system eventually needs idempotency keys on retries. Put them in the UI so operators can trust double-clicks.',
    scheduledFor: new Date(now + 18 * hour).toISOString(),
    timezone: 'America/Los_Angeles',
    exactTiming: true,
    scheduleAdjusted: false,
    scheduleKind: 'absolute',
    queueId: null,
    queueSlot: null,
    approvalStatus: null,
    approvalNote: null,
    approvalReviewedAt: null,
    internalNotes: null,
    createdAt: new Date(now - 1 * hour).toISOString(),
    updatedAt: new Date(now - 1 * hour).toISOString(),
    platforms: [
      {
        accountId: 'acc_demo_x_founder',
        platform: 'twitter',
        status: 'scheduled',
        scheduledFor: new Date(now + 18 * hour).toISOString(),
      },
      {
        accountId: 'acc_demo_li_founder',
        platform: 'linkedin',
        status: 'scheduled',
        scheduledFor: new Date(now + 18 * hour).toISOString(),
      },
    ],
  },
];
