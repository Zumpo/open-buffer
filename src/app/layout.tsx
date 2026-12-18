import type { Metadata } from 'next';
import { Geist, JetBrains_Mono } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const geist = Geist({
  subsets: ['latin'],
  variable: '--font-geist',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'open-buffer -- Self-Hosted Social Publishing Studio',
  description:
    'Lightweight self-hosted Buffer and Typefully alternative built on Next.js App Router and @zumpo/sdk, featuring X 13.3x link-tax protection.',
};

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en" className={`${geist.variable} ${jetbrainsMono.variable} dark`}>
      <body className="min-h-screen bg-[#09090b] font-sans text-zinc-100 antialiased selection:bg-zinc-100 selection:text-zinc-950">
        {children}
      </body>
    </html>
  );
}
