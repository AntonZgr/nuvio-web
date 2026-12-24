# Cloudflare

Nuvio Web can run on Cloudflare Workers instead of Docker, with no server of
your own, behind
[Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/policies/access/).
It is the same app, built for a second target: the Docker image is unchanged.

## How it runs

```text
browser ──► Workers Static Assets        client bundle and /static, served
             │                           without running any code
             └─► Worker ──► Access check (Cf-Access-Jwt-Assertion)
                        └─► NuvioInstance Durable Object
                             ├─ the SvelteKit server
                             ├─ SQLite (sessions, library, progress, history, admin)
                             └─ alarm → Nuvio sync
```

The app is a stateful server: a SQLite database, in-memory pub/sub behind the
live updates and watch parties, and a background sync with Nuvio. A stateless
Worker can't hold that, so the whole server runs inside **one** SQLite-backed
[Durable Object](https://developers.cloudflare.com/durable-objects/), which
plays the part of the single Bun process:

- Its SQLite API is synchronous like `bun:sqlite`, so the stores are unchanged:
  `cloudflare/runtime/sqlite.ts` stands in for `bun:sqlite` in this build.
- Live updates (`/api/events`), watch parties and the caches keep working in
  memory, because every request reaches the same object.
- The Nuvio sync runs from the object's alarm, every 5 minutes while anyone was
  active in the last 30 minutes or an outbox entry is still due.

A Bun-only module `x.ts` has a sibling `x.cloudflare.ts` that the Cloudflare
build uses instead (`cloudflare/vite.ts`):

| Module                       | On Bun                               | On Cloudflare                                           |
| ---------------------------- | ------------------------------------ | ------------------------------------------------------- |
| `services/database-file.ts`  | `nuvio.sqlite` in the data directory | the Durable Object's SQLite                             |
| `services/session-secret.ts` | `data/session-secret`                | `NUVIO_SESSION_SECRET`, else generated once into SQLite |
| `services/smtp-transport.ts` | nodemailer                           | a small SMTP client over `cloudflare:sockets`           |
| `services/background.ts`     | the sync's own timer                 | the Durable Object's alarm                              |
| `server/net.ts`              | DNS-pinned sockets                   | `fetch` (a Worker can't reach private addresses anyway) |
| `backend/passwords.ts`       | `Bun.password` (argon2id)            | PBKDF2-SHA256, 100 000 iterations, via WebCrypto        |
| `backend/pin-hash.ts`        | scrypt, N = 16384                    | scrypt, N = 1024 (profile PINs, to fit 10 ms of CPU)    |

## Deploy

You need a Cloudflare account, a domain on it, and Bun.

1. **Build and deploy** from a clone of this repository:

   ```bash
   bun install
   bunx wrangler login
   bun run deploy:cloudflare
   ```

   The first deploy creates the Worker and its Durable Object. `workers_dev` and
   preview URLs are off in `wrangler.jsonc`, so it has no public address yet.

2. **Give it your domain.** Dashboard → Workers & Pages → `nuvio-web` → Settings
   → Domains & Routes → Add → Custom domain, for example `nuvio.example.com`.
   (Or set `routes` in `wrangler.jsonc`.)

3. **Put Access in front.** Zero Trust → Access → Applications → Add an
   application → Self-hosted, with the same hostname, and a policy that allows
   you (for example your email address). Then copy the application's
   **Application Audience (AUD) Tag** from its overview.

4. **Tell the Worker about Access.** In `wrangler.jsonc` set:

   ```jsonc
   "ACCESS_TEAM_DOMAIN": "yourteam.cloudflareaccess.com",
   "ACCESS_AUD": "<the AUD tag>",
   ```

   (The team domain is the `….cloudflareaccess.com` name shown in the Zero Trust
   settings.)

5. **Set the session secret**, then deploy again:

   ```bash
   openssl rand -hex 32 | bunx wrangler secret put NUVIO_SESSION_SECRET
   bun run deploy:cloudflare
   ```

   Optional: `NUVIO_ADMIN_EMAILS` in `wrangler.jsonc` for the admin page.

Open `https://nuvio.example.com`: Access asks who you are, then Nuvio Web asks
you to sign in to Nuvio as usual (the app needs your Nuvio account for the sync;
Access only decides who may reach the app).

### Deploying from GitHub

`.github/workflows/cloudflare.yml` deploys on demand (Actions → Deploy to
Cloudflare → Run workflow). It needs two repository secrets:
`CLOUDFLARE_API_TOKEN` (a token from the "Edit Cloudflare Workers" template) and
`CLOUDFLARE_ACCOUNT_ID`.

## Access

The Worker checks the `Cf-Access-Jwt-Assertion` header Access adds (signature
against your team's keys, audience, issuer, expiry) on every request that runs
code. A request that did not come through Access is refused with 403, so a
forgotten `*.workers.dev` URL or a second route can't bypass it. Without
`ACCESS_TEAM_DOMAIN` and `ACCESS_AUD` it refuses everything.

Static files (the JavaScript bundle, icons) are served by Workers Static Assets
before the Worker runs. On your domain Access covers them too; they hold no
data.

**Watch-party guests** have no Access login. To let them in, add a second Access
policy with the action **Bypass** on the paths `/party/`, `/api/party/` and
`/_app/remote/`, and set the same prefixes in `ACCESS_PUBLIC_PATHS`. Remote
functions under `/_app/remote/` still need an app session, except the party
ones.

`ACCESS_DISABLED=true` turns the check off, for `wrangler dev` or a deliberately
public instance.

## Configuration

| Variable                                                                                                                                       | Where  | What                                                                                    |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | ------ | --------------------------------------------------------------------------------------- |
| `ACCESS_TEAM_DOMAIN`                                                                                                                           | `vars` | `yourteam.cloudflareaccess.com`                                                         |
| `ACCESS_AUD`                                                                                                                                   | `vars` | The Access application's AUD tag                                                        |
| `ACCESS_PUBLIC_PATHS`                                                                                                                          | `vars` | Comma-separated path prefixes allowed without Access                                    |
| `ACCESS_DISABLED`                                                                                                                              | `vars` | `true` to skip the Access check                                                         |
| `NUVIO_SESSION_SECRET`                                                                                                                         | secret | 32+ characters; generated and stored once if unset                                      |
| `NUVIO_ADMIN_EMAILS`                                                                                                                           | `vars` | As on Docker ([Configuration](configuration))                                           |
| `NUVIO_LOG_LEVEL`, `NUVIO_LOG_FORMAT`, `NUVIO_ALLOW_CUSTOM_BACKENDS`, `NUVIO_DEFAULT_BACKEND`, `NUVIO_DEFAULT_BACKEND_KEY`, `NUVIO_SENTRY_DSN` | `vars` | As on Docker (the default-backend seed runs once, when the Durable Object first starts) |

`NUVIO_DATA_DIR`, `NUVIO_DOWNLOADS_DIR` and `NUVIO_REDIS_URL` don't apply: the
data lives in the Durable Object, server downloads are a desktop-app feature,
and the cache lives in the object's memory.

## Limits and differences

- **Workers Free or Paid.** It runs on the Free plan, with its limits: 100 000
  requests a day, and 10 ms of CPU per request. Most requests use a few ms;
  rendering a large page or signing in to the **built-in backend** (PBKDF2) can
  take more, and Cloudflare then answers with error 1102. If you see that, the
  Workers Paid plan ($5/month) lifts the limit to 30 s; nothing else changes.
- **Durable Object time.** A visible tab holds `/api/events` open, which keeps
  the object running. A tab hidden for 30 seconds (in the background, or behind
  a stream playing in VLC) closes it and catches up when shown again, so only
  tabs someone is looking at count. One visible tab around the clock would be
  roughly 10 800 of the 13 000 GB-s the Free plan includes per day.
- **One location.** The object lives in one Cloudflare location, chosen near the
  first request. Fine for a personal instance.
- **Mail.** Cloudflare blocks outbound port 25: use port 465 (TLS) or 587
  (STARTTLS) on the admin page's SMTP settings.
- **Built-in backend passwords** are PBKDF2 here, argon2id on Docker. Accounts
  moved from a Docker instance reset their password once.
- **Profile PINs** are hashed with scrypt at N = 1024 here instead of the
  default 16384, which alone would use several times the Free plan's 10 ms of
  CPU on every unlock. A PIN has 10 000 values either way; the lockout after
  five wrong tries is what protects it.
- **Server downloads** (`NUVIO_DOWNLOADS_DIR`) are the desktop app's and don't
  exist here; downloads in the browser work as usual.
- **Server-side transcoding** (the ffmpeg fallback for streams the browser can't
  play) needs ffmpeg processes, which a Worker can't start: the admin switch
  stays disabled ("ffmpeg not found") and the player keeps its in-browser paths.
  It would not fit the Free plan anyway (one long CPU-heavy stream per
  playback).
- **Person pages and people search** look a name up on TMDB / Wikidata and the
  installed addons. The lookups are cached and bounded (a few subrequests per
  page), well under the 50-per-request limit.

## Local development

```bash
bun run dev:cloudflare     # builds, then wrangler dev with Access off
bun run check:cloudflare   # types of the Worker and the *.cloudflare.ts swaps
bun run test:unit:cloudflare  # the unit suite, its database on the Durable Object stand-in
```

`test:unit:cloudflare` runs every database test through
`cloudflare/runtime/sqlite.ts` on a stand-in for the Durable Object's storage
that refuses what a Durable Object refuses (`BEGIN`/`COMMIT`,
`PRAGMA journal_mode`) and enforces foreign keys like one.
