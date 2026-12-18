import { NextResponse } from 'next/server';
import type { Schemas } from '@zumpo/sdk';
import { isPostablePlatform } from '@/lib/link-tax';
import {
  getDefaultProfileId,
  getZumpoClient,
  isPasscodeProtected,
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
        accounts: [],
        defaultProfileId: getDefaultProfileId() ?? null,
        passcodeProtected: isPasscodeProtected(),
      },
      { status: 503 },
    );
  }

  try {
    const url = new URL(request.url);
    const profileId =
      sanitizeProfileIdParam(url.searchParams.get('profileId')) ?? getDefaultProfileId();

    const zumpo = getZumpoClient();
    const response = await zumpo.accounts.listAccounts<Schemas['AccountListDto']>({
      query: {
        ...(profileId ? { profileId } : {}),
        limit: 100,
      },
    });

    const accounts = response.data.filter(
      (account) => isPostablePlatform(account.platform) && account.status !== 'disconnected',
    );

    return NextResponse.json({
      accounts,
      defaultProfileId: profileId ?? null,
      passcodeProtected: isPasscodeProtected(),
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
