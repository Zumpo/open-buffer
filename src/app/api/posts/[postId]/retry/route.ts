import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import type { Schemas } from '@zumpo/sdk';
import {
  getZumpoClient,
  isZumpoConfigured,
  toErrorResponse,
  verifyWriteAccess,
} from '@/lib/zumpo';

export const dynamic = 'force-dynamic';

const POST_ID_RE = /^[0-9a-f]{24}$/i;

interface RetryRouteContext {
  readonly params: Promise<{ readonly postId: string }>;
}

export async function POST(request: Request, context: RetryRouteContext) {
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

  const { postId } = await context.params;
  if (!POST_ID_RE.test(postId)) {
    return NextResponse.json(
      { error: 'Invalid post ID.', code: 'invalid_post_id' },
      { status: 400 },
    );
  }

  let body: Schemas['RetryPostDto'] | undefined;
  try {
    const text = await request.text();
    if (text.trim() !== '') {
      const parsed = JSON.parse(text) as { targetIds?: unknown };
      if (Array.isArray(parsed.targetIds)) {
        const targetIds = parsed.targetIds.filter(
          (id): id is string => typeof id === 'string' && id.trim() !== '',
        );
        if (targetIds.length > 0) {
          body = { targetIds };
        }
      }
    }
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.', code: 'invalid_json' },
      { status: 400 },
    );
  }

  const incomingIdempotencyKey = request.headers.get('idempotency-key')?.trim();
  const idempotencyKey =
    incomingIdempotencyKey && incomingIdempotencyKey.length > 0
      ? incomingIdempotencyKey
      : randomUUID();

  try {
    const zumpo = getZumpoClient();
    const retried = await zumpo.posts.retryPost<Schemas['PostDetailResponseDto']>({
      path: { postId },
      ...(body ? { body } : {}),
      idempotencyKey,
    });

    return NextResponse.json({
      post: retried.post,
      targets: retried.targets,
      message: retried.message ?? 'Post queued for retry.',
      idempotencyKey,
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
