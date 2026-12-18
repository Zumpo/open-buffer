import { NextResponse } from 'next/server';
import type { Schemas } from '@zumpo/sdk';
import {
  getDefaultProfileId,
  getZumpoClient,
  isZumpoConfigured,
  sanitizeProfileIdParam,
  toErrorResponse,
} from '@/lib/zumpo';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!isZumpoConfigured()) {
    return NextResponse.json(
      {
        error: 'ZUMPO_API_KEY is not configured.',
        code: 'not_configured',
        queues: [],
      },
      { status: 503 },
    );
  }

  try {
    const url = new URL(request.url);
    const profileId =
      sanitizeProfileIdParam(url.searchParams.get('profileId')) ?? getDefaultProfileId();

    const zumpo = getZumpoClient();
    const response = await zumpo.queues.listQueues<Schemas['QueueListDto']>({
      query: {
        ...(profileId ? { profileId } : {}),
        limit: 100,
      },
    });

    return NextResponse.json({
      queues: response.data,
      hasMore: response.hasMore,
      nextCursor: response.nextCursor,
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
