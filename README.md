# open-buffer

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FZumpo%2Fopen-buffer&env=ZUMPO_API_KEY,ZUMPO_PROFILE_ID)

Lightweight, MIT-licensed self-hosted **Buffer and Typefully alternative** built with Next.js 15 App Router and [`@zumpo/sdk`](https://docs.zumpo.io) - with built-in **X (Twitter) 13.3x Link-Tax Protection**.

No Docker Compose stack. No self-hosted Postgres, Redis, or cron worker containers to babysit. Deploy to Vercel in one click and keep your publishing workbench under your own domain.

## Why open-buffer?

| Capability | open-buffer (`@zumpo/sdk`) | Buffer / Typefully | Heavy Docker Self-Hosted Schedulers |
| --- | --- | --- | --- |
| Hosting footprint | Single Next.js app (Vercel / Node 22) | Closed SaaS | Postgres + Redis + queue workers + reverse proxy |
| 1-click deploy | Yes (Vercel button above) | N/A | Requires VPS + Docker Compose |
| X 13.3x Link-Tax Guard | Built-in live detector + 1-click `autoThreadLinks` | Manual thread splitting | Manual or unsupported |
| Multi-platform scheduling | X, LinkedIn, Instagram, Threads, Bluesky, Facebook, Mastodon, YouTube, TikTok & more | Per-channel pricing tiers | Varies; you maintain every OAuth app |
| Recurring queues & drafts | Native via Zumpo Queues & Drafts | Paid plans | Self-managed cron workers |
| Duplicate-post protection | Built-in `Idempotency-Key` per composition | Internal only | Varies |
| Write-route protection | Optional `OPEN_BUFFER_PASSCODE` guard | Account login | Full auth stack required |
| License | MIT | Proprietary | AGPL / source-available |

## Built-In X (Twitter) 13.3x Link-Tax Protection

Official X API pricing bills link posts at **$0.200** per post compared to **$0.015** for text-only posts - a **13.3x** link tax.

When you select an X (`twitter`) account and paste any `http://` or `https://` URL into the composer, `open-buffer`:

1. Detects the URL in real time and warns you about the **$0.200 vs $0.015 (13.3x)** cost difference.
2. Offers a 1-click toggle that sets `options: { autoThreadLinks: true }` on the X target.
3. Shows a live preview of the **Root Tweet** (text-only, **$0.015** tier - **92.5%** root-post savings) and the **Automatic First Reply** carrying your clickable links.

## Features

- **Connected Accounts Picker:** Fetches active connected social accounts via `accounts.listAccounts` and enforces Zumpo's single-profile-per-post rule before submission.
- **Live Character Budgets:** Per-platform character counters (including X's 23-character `t.co` URL weighting and post-split length when `autoThreadLinks` is enabled).
- **4 Publishing Modes:**
  - **Schedule:** Wall-clock date/time + IANA timezone converted to ISO-8601 (`scheduledFor` + `timezone`).
  - **Publish Now:** Immediate publishing (`publishNow: true`).
  - **Add to Queue:** Picks from recurring queues loaded via `queues.listQueues` (`queuedFromProfile` + `queueId`).
  - **Save Draft:** Stores drafts cleanly (`isDraft: true`).
- **Idempotent Writes:** Every composition carries an `Idempotency-Key` header passed through `@zumpo/sdk` to prevent accidental double-posts on retries.
- **Timeline & Retry:** Lists upcoming and recent posts via `posts.listPosts` with status filters, per-platform delivery badges, published post links, error details, and 1-click retry via `posts.retryPost`.
- **Self-Hoster Passcode Guard:** Set `OPEN_BUFFER_PASSCODE` to require a passcode (`x-open-buffer-passcode` header or HTTP Basic Auth) on all write routes (`POST /api/posts`, `POST /api/posts/[postId]/retry`).

Moving a publishing queue from Zernio? Follow the [migration checklist](https://zumpo.io/guides/migrate-from-zernio) before you enable the new scheduler. For an existing slot-based client, [list schedules](https://docs.zumpo.io/reference/listQueueSlots) for the profile first. If the schedule is missing, [create it](https://docs.zumpo.io/reference/createQueueSlot). Otherwise, [update the intended queue](https://docs.zumpo.io/reference/updateQueueSlot) and read it back. New integrations should start with the queues API.

## Quick Start

### 1. Clone and install

```bash
git clone https://github.com/Zumpo/open-buffer.git
cd open-buffer
npm install
cp .env.example .env.local
```

### 2. Configure environment variables

Edit `.env.local` (or enter them in Vercel during 1-click deploy):

| Variable | Required | Description |
| --- | --- | --- |
| `ZUMPO_API_KEY` | Yes | Your Zumpo API key (`sk_...`) from [zumpo.io](https://zumpo.io) |
| `ZUMPO_PROFILE_ID` | No | Optional 24-character profile ID to scope accounts, queues, and posts |
| `OPEN_BUFFER_PASSCODE` | No | Optional passcode protecting write API routes on public deployments |
| `ZUMPO_BASE_URL` | No | Optional custom API base URL (defaults to `https://api.zumpo.io/v1`) |

### 3. Run locally

```bash
npm run dev
```

Open `http://localhost:3000`.

## Protecting a Public Deployment

If you deploy `open-buffer` to Vercel or any public URL, set `OPEN_BUFFER_PASSCODE` in your project environment variables. Write routes (`POST /api/posts` and `POST /api/posts/[postId]/retry`) will reject requests without a matching passcode using constant-time verification, and the UI automatically displays a Passcode input in the header (stored only in `sessionStorage` for your browser tab).

## Pricing & Zumpo API

`open-buffer` is 100% free and open-source under the MIT license. It connects to your [Zumpo](https://zumpo.io) workspace via [`@zumpo/sdk`](https://docs.zumpo.io):

- **First 2 connected accounts are free permanently** on Zumpo.
- **Live X (Twitter) publishing is billed separately** based on X API usage (which is why the built-in `autoThreadLinks` guard matters).

Read the full API documentation at [docs.zumpo.io](https://docs.zumpo.io).

## Project Structure

```text
src/
|-- lib/
|   |-- link-tax.ts                      # X 13.3x link-tax detector, auto-thread split preview, char budgets
|   `-- zumpo.ts                         # @zumpo/sdk client factory, passcode guard, typed error responses
|-- components/
|   `-- scheduler-workbench.tsx          # Interactive composer, X link-tax guard, timeline & retry UI
`-- app/
    |-- globals.css                      # Zero-dependency dark UI stylesheet
    |-- layout.tsx                       # Next.js App Router root layout
    |-- page.tsx                         # Server entry wiring env readiness into the workbench
    `-- api/
        |-- accounts/route.ts            # GET /api/accounts -> accounts.listAccounts
        |-- queues/route.ts              # GET /api/queues   -> queues.listQueues
        `-- posts/
            |-- route.ts                 # GET /api/posts    -> posts.listPosts
            |                            # POST /api/posts   -> posts.createPost (+ Idempotency-Key)
            `-- [postId]/retry/route.ts  # POST /api/posts/[postId]/retry -> posts.retryPost
```

## License

MIT - Copyright (c) 2026 Zumpo. See [LICENSE](./LICENSE).
