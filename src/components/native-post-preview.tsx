'use client';

import {
  Bookmark,
  Globe,
  Heart,
  Link2,
  MessageCircle,
  Repeat2,
  Send,
  Share2,
  ThumbsUp,
} from 'lucide-react';
import {
  TWITTER_LINK_POST_COST_USD,
  TWITTER_TEXT_POST_COST_USD,
  extractHttpLinks,
  previewAutoThreadSplit,
} from '@/lib/link-tax';
import { PlatformIcon } from './platform-icons';

export type PreviewChannel = 'twitter' | 'linkedin' | 'bluesky' | 'instagram';

interface NativePostPreviewProps {
  readonly channel: PreviewChannel;
  readonly onSelectChannel: (channel: PreviewChannel) => void;
  readonly content: string;
  readonly autoThreadLinks: boolean;
  readonly accountName: string;
  readonly accountHandle: string;
  readonly scheduledSummary: string;
  readonly selectedPlatforms: readonly string[];
}

const PREVIEW_TABS: ReadonlyArray<{
  readonly id: PreviewChannel;
  readonly label: string;
}> = [
  { id: 'twitter', label: 'X' },
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'bluesky', label: 'Bluesky' },
  { id: 'instagram', label: 'Instagram' },
];

function renderRichText(text: string, linkClass: string) {
  if (!text.trim()) {
    return (
      <span className="italic text-zinc-500">
        Start typing in the composer to see a live native preview...
      </span>
    );
  }
  const parts = text.split(/(https?:\/\/[^\s<>()]+)/giu);
  return parts.map((part, index) => {
    if (/^https?:\/\//i.test(part)) {
      return (
        <span key={`${index}-${part}`} className={linkClass}>
          {part}
        </span>
      );
    }
    return <span key={index}>{part}</span>;
  });
}

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'AC';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return `${words[0]![0] ?? ''}${words[1]![0] ?? ''}`.toUpperCase();
}

export function NativePostPreview({
  channel,
  onSelectChannel,
  content,
  autoThreadLinks,
  accountName,
  accountHandle,
  scheduledSummary,
  selectedPlatforms,
}: NativePostPreviewProps) {
  const links = extractHttpLinks(content);
  const split = autoThreadLinks ? previewAutoThreadSplit(content) : null;
  const initials = getInitials(accountName);
  const cleanHandle = accountHandle.replace(/^@/, '');
  const primaryLink = links[0] ?? null;

  return (
    <div className="studio-card rounded-2xl p-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold tracking-[0.08em] text-zinc-400 uppercase">
            Live Native Preview
          </span>
          <span className="rounded-full bg-zinc-800/90 px-2 py-0.5 font-mono text-[10px] text-zinc-400 tabular-nums">
            {scheduledSummary}
          </span>
        </div>

        <div
          className="inline-flex items-center gap-1 rounded-[10px] bg-[#0b0b0e] p-1 ring-1 ring-white/[0.06]"
          role="tablist"
          aria-label="Preview platform"
        >
          {PREVIEW_TABS.map((tab) => {
            const active = channel === tab.id;
            const targeted = selectedPlatforms.includes(tab.id);
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectChannel(tab.id)}
                className={`studio-press inline-flex items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-xs font-medium ${
                  active
                    ? 'bg-zinc-100 text-zinc-950 shadow-sm'
                    : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200'
                }`}
              >
                <PlatformIcon platform={tab.id} className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {targeted && !active && (
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-emerald-400"
                    title="Selected as target"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* X (Twitter) Preview */}
      {channel === 'twitter' && (
        <div className="studio-card-inset rounded-[10px] p-4">
          <div className="flex gap-3">
            <div className="flex flex-col items-center">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-100 font-mono text-xs font-bold text-zinc-950 ring-1 ring-white/15">
                {initials}
              </div>
              {split && (
                <div className="my-1.5 w-[2px] flex-1 rounded-full bg-gradient-to-b from-emerald-500/70 to-zinc-700" />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-sm">
                  <span className="font-semibold text-zinc-100">{accountName}</span>
                  <span className="font-mono text-xs text-zinc-500">@{cleanHandle}</span>
                  <span className="text-zinc-600">/</span>
                  <span className="font-mono text-[11px] text-zinc-500">now</span>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-medium tabular-nums ${
                    links.length > 0 && !split
                      ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30'
                      : 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                  }`}
                >
                  {links.length > 0 && !split
                    ? `${TWITTER_LINK_POST_COST_USD} link tier`
                    : `${TWITTER_TEXT_POST_COST_USD} text tier`}
                </span>
              </div>

              <div className="mt-1.5 whitespace-pre-wrap break-words text-[13.5px] leading-[1.55] text-zinc-100 [text-wrap:pretty]">
                {renderRichText(
                  split ? split.mainText : content,
                  'text-sky-400 underline decoration-sky-400/40 underline-offset-2',
                )}
              </div>

              <div className="mt-3 flex items-center gap-6 text-zinc-500">
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
                  <MessageCircle className="h-3.5 w-3.5" />
                  {split ? '1' : '0'}
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
                  <Repeat2 className="h-3.5 w-3.5" />0
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
                  <Heart className="h-3.5 w-3.5" />0
                </span>
                <Bookmark className="h-3.5 w-3.5" />
              </div>
            </div>
          </div>

          {split && (
            <div className="mt-2.5 flex gap-3 pt-1">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-800 font-mono text-xs font-bold text-zinc-200 ring-1 ring-emerald-500/35">
                {initials}
              </div>
              <div className="min-w-0 flex-1 rounded-lg bg-emerald-950/25 p-2.5 ring-1 ring-emerald-500/20">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-emerald-300">
                    Auto-Reply (Tweet 2) -- Link Moved
                  </span>
                  <span className="font-mono text-[10px] text-zinc-400">@{cleanHandle}</span>
                </div>
                <div className="mt-1 whitespace-pre-wrap break-all font-mono text-xs text-sky-400">
                  {split.replyText}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* LinkedIn Preview */}
      {channel === 'linkedin' && (
        <div className="studio-card-inset rounded-[10px] p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#0a66c2]/20 font-mono text-xs font-bold text-sky-300 ring-1 ring-[#0a66c2]/40">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-semibold text-zinc-100">{accountName}</span>
                <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                  1st
                </span>
              </div>
              <p className="text-xs text-zinc-400">Developer Infrastructure &amp; Social API</p>
              <div className="mt-0.5 flex items-center gap-1 font-mono text-[11px] text-zinc-500">
                <span>{scheduledSummary}</span>
                <span>/</span>
                <Globe className="h-3 w-3" />
              </div>
            </div>
          </div>

          <div className="mt-3 whitespace-pre-wrap break-words text-[13.5px] leading-[1.6] text-zinc-200 [text-wrap:pretty]">
            {renderRichText(
              content,
              'font-medium text-[#60a5fa] underline decoration-[#60a5fa]/40 underline-offset-2',
            )}
          </div>

          {primaryLink && (
            <div className="mt-3 flex items-center gap-2.5 rounded-lg bg-zinc-900/90 px-3 py-2 ring-1 ring-white/[0.07]">
              <Link2 className="h-4 w-4 shrink-0 text-[#60a5fa]" />
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-zinc-200">
                  {primaryLink.replace(/^https?:\/\//, '')}
                </p>
                <p className="font-mono text-[10px] text-zinc-500">Rich link card preview</p>
              </div>
            </div>
          )}

          <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-xs text-zinc-500">
            <span className="inline-flex items-center gap-1.5">
              <ThumbsUp className="h-3.5 w-3.5" /> Like
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MessageCircle className="h-3.5 w-3.5" /> Comment
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Repeat2 className="h-3.5 w-3.5" /> Repost
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Send className="h-3.5 w-3.5" /> Send
            </span>
          </div>
        </div>
      )}

      {/* Bluesky Preview */}
      {channel === 'bluesky' && (
        <div className="studio-card-inset rounded-[10px] p-4">
          <div className="flex gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-500/20 font-mono text-xs font-bold text-sky-300 ring-1 ring-sky-400/30">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 text-sm">
                <span className="font-semibold text-zinc-100">{accountName}</span>
                <span className="font-mono text-xs text-zinc-500">
                  @{cleanHandle.includes('.') ? cleanHandle : `${cleanHandle}.bsky.social`}
                </span>
              </div>
              <div className="mt-1.5 whitespace-pre-wrap break-words text-[13.5px] leading-[1.55] text-zinc-100 [text-wrap:pretty]">
                {renderRichText(content, 'text-sky-400')}
              </div>

              {primaryLink && (
                <div className="mt-2.5 rounded-lg bg-zinc-900/90 p-2.5 ring-1 ring-white/[0.07]">
                  <p className="font-mono text-[10px] text-sky-400 uppercase">External Facet</p>
                  <p className="mt-0.5 truncate text-xs text-zinc-300">{primaryLink}</p>
                </div>
              )}

              <div className="mt-3 flex items-center gap-6 text-zinc-500">
                <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                  <MessageCircle className="h-3.5 w-3.5" /> 0
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                  <Repeat2 className="h-3.5 w-3.5" /> 0
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                  <Heart className="h-3.5 w-3.5" /> 0
                </span>
                <Share2 className="h-3.5 w-3.5" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Instagram Preview */}
      {channel === 'instagram' && (
        <div className="studio-card-inset rounded-[10px] p-3.5">
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-tr from-amber-500 via-rose-500 to-pink-500 p-[1.5px]">
                <div className="flex h-full w-full items-center justify-center rounded-full bg-zinc-950 font-mono text-[10px] font-bold text-zinc-100">
                  {initials}
                </div>
              </div>
              <span className="text-xs font-semibold text-zinc-100">{cleanHandle}</span>
            </div>
            <span className="font-mono text-[10px] text-zinc-500">Feed Caption</span>
          </div>

          <div className="relative mb-3 flex min-h-[120px] flex-col justify-between overflow-hidden rounded-lg bg-gradient-to-br from-zinc-900 via-zinc-900 to-zinc-800 p-4 ring-1 ring-white/[0.08]">
            <span className="font-mono text-[10px] tracking-[0.12em] text-zinc-400 uppercase">
              Visual Card Canvas
            </span>
            <p className="mt-2 line-clamp-3 text-sm font-medium leading-snug text-zinc-100 [text-wrap:balance]">
              {content.trim()
                ? content.split('\n')[0]
                : 'Attach media or carousel frames in Zumpo to publish to Instagram Feed.'}
            </p>
            <div className="mt-3 flex items-center justify-between font-mono text-[10px] text-zinc-500">
              <span>@{cleanHandle}</span>
              <span>1080 x 1350</span>
            </div>
          </div>

          <div className="mb-2 flex items-center justify-between text-zinc-300">
            <div className="flex items-center gap-3.5">
              <Heart className="h-4 w-4" />
              <MessageCircle className="h-4 w-4" />
              <Send className="h-4 w-4" />
            </div>
            <Bookmark className="h-4 w-4" />
          </div>

          <div className="whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-300">
            <span className="mr-1.5 font-semibold text-zinc-100">{cleanHandle}</span>
            {renderRichText(content, 'text-sky-400')}
          </div>
        </div>
      )}
    </div>
  );
}
