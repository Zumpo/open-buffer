import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import type { Schemas } from '@zumpo/sdk';
import { isPostablePlatform, type PostablePlatform } from '@/lib/link-tax';
import {
  getDefaultProfileId,
  getZumpoClient,
  isZumpoConfigured,
  sanitizeProfileIdParam,
  toErrorResponse,
  verifyWriteAccess,
} from '@/lib/zumpo';

export const dynamic = 'force-dynamic';

const ALLOWED_POST_STATUSES = new Set<Schemas['PostDetailDto']['status']>([
  'draft',
  'pending_approval',
  'scheduled',
  'queued',
  'publishing',
  'published',
  'partial',
  'failed',
  'cancelled',
]);

type PublishMode = 'schedule' | 'now' | 'queue' | 'draft';

interface IncomingTarget {
  readonly accountId: string;
  readonly platform: PostablePlatform;
  readonly profileId: string;
}

interface IncomingCreatePostBody {
  readonly content?: unknown;
  readonly mode?: unknown;
  readonly targets?: unknown;
  readonly scheduledFor?: unknown;
  readonly timezone?: unknown;
  readonly queueId?: unknown;
  readonly autoThreadLinks?: unknown;
}

function isPostDetail(
  item: Schemas['PostDetailDto'] | Schemas['ExternalPostListItemDto'],
): item is Schemas['PostDetailDto'] {
  return 'status' in item && 'profileId' in item;
}

function parseTargets(raw: unknown): IncomingTarget[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const parsed: IncomingTarget[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) return null;
    const record = item as Record<string, unknown>;
    if (
      typeof record.accountId !== 'string' ||
      record.accountId.trim() === '' ||
      typeof record.platform !== 'string' ||
      !isPostablePlatform(record.platform) ||
      typeof record.profileId !== 'string' ||
      record.profileId.trim() === ''
    ) {
      return null;
    }
    parsed.push({
      accountId: record.accountId.trim(),
      platform: record.platform,
      profileId: record.profileId.trim(),
    });
  }
  return parsed;
}

function buildPlatformEntry(
  target: IncomingTarget,
  autoThreadLinks: boolean,
): Schemas['CreatePostPlatformDto'] {
  if (target.platform === 'pinterest') {
    return {
      platform: 'pinterest',
      accountId: target.accountId,
    };
  }

  return {
    platform: target.platform,
    accountId: target.accountId,
    ...(target.platform === 'twitter' && autoThreadLinks
      ? { options: { autoThreadLinks: true } }
      : {}),
  };
}

export async function GET(request: Request) {
  if (!isZumpoConfigured()) {
    return NextResponse.json(
      {
        error: 'ZUMPO_API_KEY is not configured.',
        code: 'not_configured',
        posts: [],
      },
      { status: 503 },
    );
  }

  try {
    const url = new URL(request.url);
    const profileId =
      sanitizeProfileIdParam(url.searchParams.get('profileId')) ?? getDefaultProfileId();
    const rawStatus = url.searchParams.get('status')?.trim() ?? '';
    const status = ALLOWED_POST_STATUSES.has(rawStatus as Schemas['PostDetailDto']['status'])
      ? rawStatus
      : undefined;

    const zumpo = getZumpoClient();
    const response = await zumpo.posts.listPosts<Schemas['PostListDto']>({
      query: {
        ...(profileId ? { profileId } : {}),
        ...(status ? { status } : {}),
        limit: 30,
        sort: '-created_at',
      },
    });

    const posts = response.data.filter(isPostDetail);

    return NextResponse.json({
      posts,
      hasMore: response.hasMore,
      nextCursor: response.nextCursor,
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}

export async function POST(request: Request) {
  const denied = verifyWriteAccess(request);
  if (denied) return denied;

  if (!isZumpoConfigured()) {
    return NextResponse.json(
      {
        error: 'ZUMPO_API_KEY is not configured.',
        code: 'not_configured',
      },
      { status: 503 },
    );
  }

  let rawBody: IncomingCreatePostBody;
  try {
    rawBody = (await request.json()) as IncomingCreatePostBody;
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.', code: 'invalid_json' },
      { status: 400 },
    );
  }

  const content = typeof rawBody.content === 'string' ? rawBody.content.trim() : '';
  if (content === '') {
    return NextResponse.json(
      { error: 'Post content is required.', code: 'content_required' },
      { status: 400 },
    );
  }

  const targets = parseTargets(rawBody.targets);
  if (!targets) {
    return NextResponse.json(
      { error: 'Select at least one connected social account.', code: 'targets_required' },
      { status: 400 },
    );
  }

  const profileIds = new Set(targets.map((target) => target.profileId));
  if (profileIds.size !== 1) {
    return NextResponse.json(
      {
        error: 'All selected accounts in a single post must belong to the same Zumpo profile.',
        code: 'accounts_must_share_profile',
      },
      { status: 400 },
    );
  }
  const sharedProfileId = [...profileIds][0]!;

  const mode = rawBody.mode;
  if (mode !== 'schedule' && mode !== 'now' && mode !== 'queue' && mode !== 'draft') {
    return NextResponse.json(
      { error: 'Mode must be schedule, now, queue, or draft.', code: 'invalid_mode' },
      { status: 400 },
    );
  }

  const autoThreadLinks = rawBody.autoThreadLinks === true;
  const platforms: Schemas['CreatePostPlatformDto'][] = targets.map((target) =>
    buildPlatformEntry(target, autoThreadLinks),
  );

  const createBody: Schemas['CreatePostDto'] = {
    content,
    platforms,
  };

  const publishMode: PublishMode = mode;
  if (publishMode === 'now') {
    createBody.publishNow = true;
  } else if (publishMode === 'draft') {
    createBody.isDraft = true;
  } else if (publishMode === 'queue') {
    createBody.queuedFromProfile = sharedProfileId;
    if (typeof rawBody.queueId === 'string' && rawBody.queueId.trim() !== '') {
      createBody.queueId = rawBody.queueId.trim();
    }
  } else {
    const scheduledFor =
      typeof rawBody.scheduledFor === 'string' ? rawBody.scheduledFor.trim() : '';
    if (scheduledFor === '') {
      return NextResponse.json(
        { error: 'scheduledFor (ISO-8601 timestamp) is required for schedule mode.', code: 'scheduled_for_required' },
        { status: 400 },
      );
    }
    createBody.scheduledFor = scheduledFor;
    const timezone = typeof rawBody.timezone === 'string' ? rawBody.timezone.trim() : '';
    if (timezone !== '') {
      createBody.timezone = timezone;
    }
  }

  const incomingIdempotencyKey = request.headers.get('idempotency-key')?.trim();
  const idempotencyKey =
    incomingIdempotencyKey && incomingIdempotencyKey.length > 0
      ? incomingIdempotencyKey
      : randomUUID();

  try {
    const zumpo = getZumpoClient();
    const created = await zumpo.posts.createPost<Schemas['CreatePostResponseDto']>({
      body: createBody,
      idempotencyKey,
    });

    return NextResponse.json(
      {
        existingPost: created.existingPost,
        message: created.message,
        post: created.post,
        targets: created.targets,
        idempotencyKey,
      },
      { status: created.existingPost ? 200 : 201 },
    );
  } catch (error) {
    return toErrorResponse(error);
  }
}
