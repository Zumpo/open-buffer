'use client';

interface PlatformIconProps {
  readonly platform: string;
  readonly className?: string;
}

export function PlatformIcon({ platform, className = 'h-4 w-4' }: PlatformIconProps) {
  switch (platform) {
    case 'twitter':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
    case 'linkedin':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
        </svg>
      );
    case 'bluesky':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
          <path d="M5.202 2.857C7.954 4.922 10.913 9.11 12 11.358c1.087-2.247 4.046-6.436 6.798-8.501C20.783 1.366 24 .213 24 3.883c0 .732-.42 6.156-.667 7.037-.856 3.061-3.978 3.842-6.755 3.37 4.854.826 6.089 3.562 3.422 6.299-5.065 5.196-7.28-1.304-7.847-2.97-.104-.305-.152-.448-.153-.327 0-.121-.05.022-.153.327-.568 1.666-2.782 8.166-7.847 2.97-2.667-2.737-1.432-5.473 3.422-6.3-2.777.473-5.899-.308-6.755-3.369C.42 10.04 0 4.615 0 3.883c0-3.67 3.217-2.517 5.202-1.026" />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true" className={className}>
          <rect x="2.75" y="2.75" width="18.5" height="18.5" rx="5" />
          <circle cx="12" cy="12" r="4.25" />
          <circle cx="17.5" cy="6.5" r="1.1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'threads':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true" className={className}>
          <path d="M19 12a7 7 0 1 1-2.5-5.35" strokeLinecap="round" />
          <path d="M15.5 12c0 2.5-1.5 4-3.5 4s-3.5-1.2-3.5-3 1.5-3 3.5-3c1.8 0 3.2.8 3.5 2v1.5c0 1.4 1 2.2 2 2.2 1.2 0 2-1.2 2-3.7" strokeLinecap="round" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true" className={className}>
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8M3.6 15h16.8M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18" />
        </svg>
      );
  }
}

export function getPlatformAccentClasses(platform: string): {
  readonly badge: string;
  readonly ring: string;
  readonly text: string;
  readonly shortName: string;
} {
  switch (platform) {
    case 'twitter':
      return {
        badge: 'bg-zinc-100 text-zinc-950',
        ring: 'ring-zinc-400/30',
        text: 'text-zinc-100',
        shortName: 'X',
      };
    case 'linkedin':
      return {
        badge: 'bg-[#0a66c2]/20 text-[#60a5fa]',
        ring: 'ring-[#0a66c2]/30',
        text: 'text-[#60a5fa]',
        shortName: 'LI',
      };
    case 'bluesky':
      return {
        badge: 'bg-sky-500/15 text-sky-400',
        ring: 'ring-sky-500/30',
        text: 'text-sky-400',
        shortName: 'BSKY',
      };
    case 'instagram':
      return {
        badge: 'bg-rose-500/15 text-rose-400',
        ring: 'ring-rose-500/30',
        text: 'text-rose-400',
        shortName: 'IG',
      };
    case 'threads':
      return {
        badge: 'bg-zinc-500/20 text-zinc-200',
        ring: 'ring-zinc-500/30',
        text: 'text-zinc-200',
        shortName: 'TH',
      };
    default:
      return {
        badge: 'bg-zinc-800 text-zinc-300',
        ring: 'ring-zinc-700',
        text: 'text-zinc-300',
        shortName: platform.slice(0, 3).toUpperCase(),
      };
  }
}
