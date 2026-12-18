import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: 'open-buffer - Lightweight Self-Hosted Social Scheduler',
  description:
    'Lightweight self-hosted Buffer and Typefully alternative built on Next.js App Router and @zumpo/sdk, featuring X 13.3x link-tax protection.',
};

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
