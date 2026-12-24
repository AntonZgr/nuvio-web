# Configuration

There is no configuration file. The container is configured entirely through
environment variables, and for a normal install the only ones that matter say
how it sits behind your reverse proxy.

## Origin

SvelteKit checks every write (any non-`GET` request) against the app's own
origin and rejects a mismatch with
`403 Cross-site remote requests are forbidden`. The published image takes that
origin from the request: the host from the `Host` header, and the scheme the
browser's own `Origin` header names when it is for that same host (a patch on
the adapter, in `patches/`), else `https://`. So the same image works on any
URL, `http://localhost:3000` and a LAN address included, with nothing to
configure.

When a reverse proxy rewrites the scheme, host or port, name the headers that
carry the public ones:

```bash
docker run -p 3000:3000 \
  -e PROTOCOL_HEADER=x-forwarded-proto \
  -e HOST_HEADER=x-forwarded-host \
  zedensix/nuvio-web:latest
```

| Variable          | Default                | When you need it                        |
| ----------------- | ---------------------- | --------------------------------------- |
| `PROTOCOL_HEADER` | assumes `https`        | Behind a reverse proxy                  |
| `HOST_HEADER`     | the `Host` header      | Behind a proxy that rewrites the host   |
| `PORT_HEADER`     | the `Host` header port | Behind a proxy that rewrites the port   |
| `ADDRESS_HEADER`  | the socket address     | To see the client's IP, not the proxy's |
| `PORT`            | `3000`                 | To listen on another port               |

Sign-in and sign-up are throttled per client address (10 attempts per 15
minutes) and per email (5). Behind a proxy without `ADDRESS_HEADER` (for example
`x-forwarded-for`), every visitor shares the proxy's address and so one budget:
set it (with `XFF_DEPTH` when more than one proxy appends to `x-forwarded-for`).

Only trust these headers when every request reaches the server through a proxy
you control. The full list is in the
[adapter's docs](https://svelte.dev/docs/kit/adapter-bun#Environment-variables).

A request from another site carries that site's `Origin`, which never names this
host, so the cross-site check still refuses it.

Leave `ORIGIN` unset. The adapter still reads it, and when it is set it replaces
the origin taken from the request: the server then believes it lives at that
URL, whatever the browser asked for. One that doesn't match the address in the
browser exactly (scheme, host and port) turns every sign-in and every other
write into `403 Cross-site remote requests are forbidden`. A host that serves
the app under more than one address (a preview per pull request, a canary
domain) gets that wrong easily. `NUVIO_BUILD_ORIGIN` is gone and does nothing.

### Shutdown

On `SIGTERM` or `SIGINT` the server stops taking connections, waits for the
requests in flight, lets a running background Nuvio sync finish, then closes the
database. An open tab keeps its live-update stream open until the
`SHUTDOWN_TIMEOUT` deadline (8 seconds in the image, inside the 10 that
`docker stop` waits before killing the container); the tab reconnects on its
own.

## Downloads

| Variable              | Default | What it does                                                                                  |
| --------------------- | ------- | --------------------------------------------------------------------------------------------- |
| `NUVIO_DOWNLOADS_DIR` | _unset_ | A folder the server downloads into and plays back from; unset keeps downloads in each browser |

The desktop app sets it to the system's videos folder. Leave it unset on a
shared instance: set, every signed-in user can make the server download to its
disk. See [Downloads and offline](downloads).

## Server-side transcoding

Server-side fallback transcoding is off by default so streamed media stays in
the browser or hands off to an external player. The Docker image bundles
`ffmpeg` and `ffprobe`; self-hosters who want fallback transcoding can enable
**Server-side transcoding** on the [Admin](admin) **Settings** tab (non-Docker
hosts need both binaries on `PATH`).

## Admin surface

The admin page is opt-in and off unless you name at least one administrator.

| Variable                      | Default | What it does                                                                                                                                                |
| ----------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NUVIO_ADMIN_EMAILS`          | _empty_ | Addresses allowed to reach `/admin`, comma or whitespace separated                                                                                          |
| `NUVIO_DATA_DIR`              | `data`  | Where the SQLite database lives (`/app/data` in the image)                                                                                                  |
| `NUVIO_ALLOW_CUSTOM_BACKENDS` | _unset_ | `true` turns **Allow custom backends** on from the first boot; the admin page's own choice wins once made                                                   |
| `NUVIO_DEFAULT_BACKEND`       | _unset_ | `builtin` for this server's built-in backend, or a self-hosted backend URL seeded on first boot (`api.nuvio.tv` when unset); `/admin` choices win once made |
| `NUVIO_DEFAULT_BACKEND_KEY`   | _unset_ | Optional publishable (`anon`) key for an external `NUVIO_DEFAULT_BACKEND` URL; discovered from `/.well-known/nuvio` when omitted                            |

Unset `NUVIO_ADMIN_EMAILS` means the admin page 404s for everybody. Addresses on
this list can always sign in, even while the instance is locked, so a bad
allowlist cannot lock you out of the page that fixes it. See
[The admin page](admin).

## Backend

Accounts come from the official Nuvio API (`api.nuvio.tv`) unless an admin sets
another default backend on the admin page's **Backends** tab: a self-hosted
Supabase-style backend with the same API, reachable by URL plus its publishable
(anon) key. That setting lives in the database, not in the environment, so it
needs no redeploy.

The admin can also let users bring their own backend. Then the sign-in and
sign-up forms grow a collapsed **Custom backend** section: a backend URL and its
publishable key, remembered in that browser (clear them with **Reset to
default**), and the form says which host you are signing in through. Leave the
URL empty to use the instance default. The key is required: a Supabase gateway
refuses requests without one, and the official key is never sent anywhere but
the official API.

Data on this server (library, progress, history) is kept per backend, so the
same account id on two backends is two different people here. A custom backend
must be reachable on a public address from the server; one on your LAN can only
be the admin-set default. See [Security](security) for the rest.

This server can also be the backend: its built-in one answers at
`<ORIGIN>/api/nuvio` with a publishable key shown on the admin page. Nothing to
configure; its tokens are signed with a key derived from the session secret, so
rotating `NUVIO_SESSION_SECRET` signs its users out too. See
[the admin page](admin#built-in-backend).

## Sessions

| Variable               | Default                                          | What it does                                                       |
| ---------------------- | ------------------------------------------------ | ------------------------------------------------------------------ |
| `NUVIO_SESSION_SECRET` | generated into `<NUVIO_DATA_DIR>/session-secret` | Signs the session cookie, and (derived) encrypts the stored tokens |

Sessions live on the server, in the SQLite database in `NUVIO_DATA_DIR`. The
browser's cookie holds only a signed session id; the Nuvio access and refresh
tokens stay in the database, encrypted (AES-256-GCM, key derived from the
secret). That is what lets the server refresh a user's tokens, and sync their
data, while no browser tab is open. A session unused for 30 days is dropped.

The SMTP password set on the admin page is encrypted with another key derived
from the same secret. Changing the secret signs everyone out and makes that
password unreadable: save it again on the admin page.

So **mount a volume on the data directory**: without one, every redeploy signs
everyone out. The database must be writable, or nobody can sign in. Run one
instance per data directory: token refreshes are serialized inside the process,
and two processes sharing the database could each spend the same rotating
refresh token.

Leave the variable unset on a single container: the first boot writes a random
key to `session-secret` in the data directory (mode `0600`) and every later boot
reuses it. Set it explicitly (32+ characters, for example
`openssl rand -hex 32`) when the secret must not live next to the database. A
value shorter than 32 characters **fails at boot**. Changing or losing the key
signs every user out (the stored tokens can no longer be decrypted); nothing
else is lost.

## Cache

| Variable          | Default | Values                                                        |
| ----------------- | ------- | ------------------------------------------------------------- |
| `NUVIO_REDIS_URL` | unset   | `redis://[user:password@]host:port[/db]`, `rediss://` for TLS |

The server caches addon answers (manifests, catalogs, titles' details,
subtitles, addon directories), TVmaze's next airings, the account's profiles,
Nuvio's avatar catalog, and each profile's layout settings, home layout and
collections, plus the stream that last played each video (for **Reuse last
link**, on every device). Unset, that cache lives in the server's memory (capped
at 5,000 entries) and a restart or redeploy empties it; the first page after one
asks every addon again. Set, it lives in Redis and survives both.

A save made here clears its entry at once. One made in another Nuvio client
(profiles, settings, home layout, collections) shows once the entry expires,
within five minutes. Picking a profile and the PIN check always ask Nuvio.
Library, watch progress and history are never cached: this server's database
already holds them.

Redis is never the source of truth: while it is unreachable the server logs one
warning a minute and asks the addons directly. Give it a memory cap and an
eviction policy (`--maxmemory 256mb --maxmemory-policy allkeys-lru`); it needs
no persistence. Stream lists are never cached: their links are per user and
expire.

## Logging

| Variable           | Default                              | Values                        |
| ------------------ | ------------------------------------ | ----------------------------- |
| `NUVIO_LOG_LEVEL`  | `debug` in dev, `info` in production | `debug` `info` `warn` `error` |
| `NUVIO_LOG_FORMAT` | `console`                            | `console`, `json`             |

`console` is colorized and meant for `docker logs`. `json` emits one object per
line for a log shipper. An unrecognised value **fails at boot** rather than
being quietly ignored.

## Error reporting

| Variable           | Default | Values                       |
| ------------------ | ------- | ---------------------------- |
| `NUVIO_SENTRY_DSN` | unset   | a Sentry (or compatible) DSN |

Set, the browser reports uncaught client errors to it (no tracing, no replay, no
PII), tagged with the `errorId` the error page shows. Unset, client errors only
reach the browser console. It is the one `public` variable: the browser needs
it, and a DSN is not a secret.

## How variables are declared

Environment variables go through SvelteKit's explicit environment variables
(`experimental.explicitEnvironmentVariables`). Each name is declared in
`src/env.ts` and imported by name from `$app/env/private`; an undeclared name is
not readable at all. They are deliberately non-`static`, so the container reads
them at boot instead of having a build-time value inlined. Adding a variable
means adding it to `src/env.ts` first.
