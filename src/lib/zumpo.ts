import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { ZumpoApiError, ZumpoClient, ZumpoConnectionError } from '@zumpo/sdk';

const PROFILE_ID_RE = /^[0-9a-f]{24}$/i;

export function isZumpoConfigured(): boolean {
  const apiKey = process.env.ZUMPO_API_KEY?.trim() ?? '';
  return apiKey.length > 0 && apiKey !== 'sk_replace_me';
}

export function getDefaultProfileId(): string | undefined {
  const raw = process.env.ZUMPO_PROFILE_ID?.trim() ?? '';
  if (raw === '' || !PROFILE_ID_RE.test(raw)) return undefined;
  return raw;
}

export function isPasscodeProtected(): boolean {
  return (process.env.OPEN_BUFFER_PASSCODE?.trim() ?? '').length > 0;
}

export function getZumpoClient(): ZumpoClient {
  const apiKey = process.env.ZUMPO_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'ZUMPO_API_KEY is not configured. Set it in .env.local or your deployment environment.',
    );
  }
  const baseUrl = process.env.ZUMPO_BASE_URL?.trim() || undefined;
  return new ZumpoClient({
    apiKey,
    ...(baseUrl ? { baseUrl } : {}),
  });
}

function constantTimeMatches(expected: string, candidate: string): boolean {
  const expectedDigest = createHash('sha256').update(expected).digest();
  const candidateDigest = createHash('sha256').update(candidate).digest();
  return timingSafeEqual(expectedDigest, candidateDigest);
}

function extractPasscodeFromRequest(request: Request): string | null {
  const headerValue = request.headers.get('x-open-buffer-passcode')?.trim();
  if (headerValue) return headerValue;

  const authHeader = request.headers.get('authorization')?.trim();
  if (!authHeader) return null;

  if (authHeader.toLowerCase().startsWith('basic ')) {
    const encoded = authHeader.slice(6).trim();
    try {
      const decoded = Buffer.from(encoded, 'base64').toString('utf8');
      const separatorIndex = decoded.indexOf(':');
      if (separatorIndex === -1) return decoded || null;
      return decoded.slice(separatorIndex + 1) || null;
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Optional write-route guard controlled by OPEN_BUFFER_PASSCODE.
 *
 * When OPEN_BUFFER_PASSCODE is set, callers must provide either:
 *   - `x-open-buffer-passcode: <passcode>` header, or
 *   - HTTP Basic Auth (`Authorization: Basic base64("user:<passcode>")`)
 *
 * Returns a 401 NextResponse when rejected, or null when authorized.
 */
export function verifyWriteAccess(request: Request): NextResponse | null {
  const expected = process.env.OPEN_BUFFER_PASSCODE?.trim();
  if (!expected) return null;

  const candidate = extractPasscodeFromRequest(request);
  if (!candidate || !constantTimeMatches(expected, candidate)) {
    return NextResponse.json(
      {
        error: 'Passcode required for write operations.',
        code: 'passcode_required',
      },
      {
        status: 401,
        headers: { 'WWW-Authenticate': 'Basic realm="open-buffer"' },
      },
    );
  }

  return null;
}

export function sanitizeProfileIdParam(value: string | null): string | undefined {
  const trimmed = value?.trim() ?? '';
  if (trimmed === '' || !PROFILE_ID_RE.test(trimmed)) return undefined;
  return trimmed;
}

export function toErrorResponse(error: unknown): NextResponse {
  if (error instanceof ZumpoApiError) {
    return NextResponse.json(
      {
        error: error.message,
        code: error.code,
        param: error.param,
        platform: error.platform,
        requestId: error.requestId,
      },
      { status: error.status },
    );
  }

  if (error instanceof ZumpoConnectionError) {
    return NextResponse.json(
      {
        error: error.message,
        code: 'zumpo_connection_error',
      },
      { status: 502 },
    );
  }

  const message =
    error instanceof Error ? error.message : 'Unexpected server error while calling Zumpo.';
  return NextResponse.json(
    {
      error: message,
      code: 'internal_error',
    },
    { status: 500 },
  );
}
