import type { Schemas } from '@zumpo/sdk';

/**
 * Verified X (Twitter) API link-tax constants.
 *
 * Official X API pricing bills link posts at $0.200 vs $0.015 for text-only
 * posts (13.3x higher cost). Enabling `options.autoThreadLinks: true` moves
 * detected URLs into an automatic first reply so the root tweet bills at the
 * $0.015 text-only tier (92.5% root-post cost reduction).
 */
export const TWITTER_LINK_POST_COST_USD = '$0.200';
export const TWITTER_TEXT_POST_COST_USD = '$0.015';
export const TWITTER_LINK_TAX_MULTIPLIER = '13.3x';
export const TWITTER_LINK_TAX_SAVINGS_PERCENT = '92.5%';
export const TWITTER_TCO_URL_LENGTH = 23;

export type PostablePlatform = Schemas['PostResponsePlatformDto']['platform'];

export const POSTABLE_PLATFORMS: readonly PostablePlatform[] = [
  'twitter',
  'linkedin',
  'instagram',
  'threads',
  'bluesky',
  'facebook',
  'mastodon',
  'youtube',
  'tiktok',
  'pinterest',
  'reddit',
  'telegram',
  'discord',
  'slack',
  'google_business',
  'snapchat',
  'whatsapp',
];

const POSTABLE_PLATFORM_SET: ReadonlySet<string> = new Set(POSTABLE_PLATFORMS);

export function isPostablePlatform(value: string): value is PostablePlatform {
  return POSTABLE_PLATFORM_SET.has(value);
}

export const PLATFORM_DISPLAY_NAMES: Readonly<Record<PostablePlatform, string>> = {
  twitter: 'X (Twitter)',
  linkedin: 'LinkedIn',
  instagram: 'Instagram',
  threads: 'Threads',
  bluesky: 'Bluesky',
  facebook: 'Facebook',
  mastodon: 'Mastodon',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  pinterest: 'Pinterest',
  reddit: 'Reddit',
  telegram: 'Telegram',
  discord: 'Discord',
  slack: 'Slack',
  google_business: 'Google Business',
  snapchat: 'Snapchat',
  whatsapp: 'WhatsApp',
};

export const PLATFORM_CHAR_LIMITS: Readonly<Record<PostablePlatform, number>> = {
  twitter: 280,
  bluesky: 300,
  threads: 500,
  mastodon: 500,
  pinterest: 500,
  snapchat: 250,
  google_business: 1500,
  discord: 2000,
  instagram: 2200,
  tiktok: 2200,
  linkedin: 3000,
  slack: 4000,
  telegram: 4096,
  whatsapp: 4096,
  youtube: 5000,
  facebook: 5000,
  reddit: 10000,
};

const HTTP_LINK_RE = /https?:\/\/[^\s<>()]+/giu;
const TRAILING_LINK_PUNCTUATION_RE = /[.,!?;:)\]]+$/u;

function isValidHttpUrl(candidate: string): boolean {
  try {
    const parsed = new URL(candidate);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
}

export function extractHttpLinks(text: string): string[] {
  if (typeof text !== 'string' || text.trim() === '') return [];
  const urls: string[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(HTTP_LINK_RE)) {
    const cleaned = match[0].replace(TRAILING_LINK_PUNCTUATION_RE, '');
    if (!isValidHttpUrl(cleaned) || seen.has(cleaned)) continue;
    seen.add(cleaned);
    urls.push(cleaned);
  }
  return urls;
}

export function textContainsHttpLink(text: string): boolean {
  return extractHttpLinks(text).length > 0;
}

export interface AutoThreadLinkSplit {
  readonly mainText: string;
  readonly replyText: string;
  readonly links: readonly string[];
}

/**
 * Mirrors Zumpo's Twitter adapter `splitAutoThreadLinks` behavior so the
 * composer can show an exact preview of the root tweet and automatic reply.
 * Returns null if there are no valid URLs or if stripping URLs leaves no body.
 */
export function previewAutoThreadSplit(text: string): AutoThreadLinkSplit | null {
  if (typeof text !== 'string' || text.length === 0) return null;

  const links: string[] = [];
  const seen = new Set<string>();
  const spans: Array<{ readonly start: number; readonly end: number }> = [];

  for (const match of text.matchAll(HTTP_LINK_RE)) {
    const raw = match[0];
    const start = match.index;
    if (start === undefined) continue;
    const cleaned = raw.replace(TRAILING_LINK_PUNCTUATION_RE, '');
    if (!isValidHttpUrl(cleaned)) continue;
    spans.push({ start, end: start + raw.length });
    if (!seen.has(cleaned)) {
      seen.add(cleaned);
      links.push(cleaned);
    }
  }

  if (links.length === 0) return null;

  let stripped = '';
  let cursor = 0;
  for (const span of spans) {
    stripped += text.slice(cursor, span.start);
    cursor = span.end;
  }
  stripped += text.slice(cursor);

  const mainText = stripped
    .replace(/\r\n?/gu, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/gu, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim();

  if (mainText.length === 0) return null;

  return {
    mainText,
    replyText: links.join('\n'),
    links,
  };
}

export interface PlatformCharBudget {
  readonly platform: PostablePlatform;
  readonly label: string;
  readonly used: number;
  readonly limit: number;
  readonly remaining: number;
  readonly overLimit: boolean;
}

function measureTwitterLength(text: string): number {
  let effective = text;
  for (const match of text.matchAll(HTTP_LINK_RE)) {
    const raw = match[0];
    const cleaned = raw.replace(TRAILING_LINK_PUNCTUATION_RE, '');
    if (!isValidHttpUrl(cleaned)) continue;
    effective = effective.replace(cleaned, 'x'.repeat(TWITTER_TCO_URL_LENGTH));
  }
  return [...effective].length;
}

export function getPlatformCharBudget(
  platform: PostablePlatform,
  text: string,
  options?: { readonly autoThreadLinks?: boolean },
): PlatformCharBudget {
  const limit = PLATFORM_CHAR_LIMITS[platform];
  let used: number;

  if (platform === 'twitter') {
    const split = options?.autoThreadLinks ? previewAutoThreadSplit(text) : null;
    used = split ? [...split.mainText].length : measureTwitterLength(text);
  } else {
    used = [...text].length;
  }

  return {
    platform,
    label: PLATFORM_DISPLAY_NAMES[platform],
    used,
    limit,
    remaining: limit - used,
    overLimit: used > limit,
  };
}

/**
 * Converts a local `YYYY-MM-DDTHH:mm` wall-clock string and IANA timezone into
 * an ISO-8601 UTC string (`...Z`) accepted by Zumpo's `scheduledFor` field.
 */
export function zonedWallTimeToIso(wallTime: string, timeZone: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(wallTime.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59
  ) {
    return null;
  }

  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
  } catch {
    return null;
  }

  const desiredUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let candidateMs = desiredUtcMs;

  for (let i = 0; i < 3; i += 1) {
    const parts = formatter.formatToParts(new Date(candidateMs));
    const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    const observedMs = Date.UTC(
      Number(lookup.year),
      Number(lookup.month) - 1,
      Number(lookup.day),
      Number(lookup.hour),
      Number(lookup.minute),
      Number(lookup.second),
      0,
    );
    const delta = desiredUtcMs - observedMs;
    if (delta === 0) break;
    candidateMs += delta;
  }

  const resolved = new Date(candidateMs);
  if (Number.isNaN(resolved.getTime())) return null;
  return resolved.toISOString();
}
