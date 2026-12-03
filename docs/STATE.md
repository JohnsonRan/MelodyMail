# STATE

Working state for the current milestone. The plan is in `docs/PLAN.md`.

## M0: repository skeleton (done 2026-11-15)

- Bun workspaces `worker` and `web`; Bun pinned to 1.4.4. wrangler alone runs on Node (owner
  ruling); `bun run dev` starts the Worker and Vite, `bun run deploy` builds and deploys.
- Worker: Hono app with `GET /api/health` and a JSON 404 for unknown API routes; `email()` rejects
  every recipient until the address list exists (M2/M3). Static assets from `web/dist`, with
  `/api/*` always reaching the Worker.
- Web: React 19, Vite, Astryx 0.7.16 (neutral theme; the local `melody` theme extending it since M5c), `AppShell` with folder navigation and a
  centred empty inbox state; language (zh-CN, en, ja-JP) and theme (system, light, dark)
  selectors, remembered in `localStorage`.
- Gate: `bun run check` (lint, typecheck, worker tests, script tests, i18n check, build,
  requirements check) passes locally in 4.6–5.9 s and in CI.
- CI: first run on GitHub (`JohnsonRan/MelodyMail`, run 43715005562) passed; the job took 17 s.
- Rules that do not apply (money, ledger, card numbers, key files) were deleted by owner ruling.

Verified by screenshot (wrangler dev, Chrome on Windows):

- Desktop: zh-CN light, en dark, ja-JP light render; CJK text uses the system fallback fonts with
  the right glyph forms for each `lang`.
- Phone width (390 px, through an iframe because the window could not be resized): no horizontal
  scroll (scrollWidth 389 = viewport), the side navigation collapses into a menu button.
- Found and fixed: the empty state sat at the top of the content area and its icon did not render.
  It is now wrapped in Astryx `Center` with an `Icon`; re-shot centred on desktop and phone.

Not verified:

- CJK fallback on macOS, iOS and Android (only Windows was checked).
- Phone width on a real device or a resized window; only the iframe was checked.

Owner ruling (2026-11-15): design for Workers Free only. `docs/PLAN.md`, section 2 holds the
limits and the CPU budget: no JS work proportional to mail size in the Worker, mail parsed in the
browser, a bounded 256 KB header parse server-side, and no user-chosen password (slow hashes break
the 10 ms CPU cap).

## M1: authentication (done 2026-11-16)

Design: `docs/M1-auth.md`, matching the code and the owner rulings below. Merged through pull
request #1 as `8f55f86` after a final review PASS on `6de6520`, the owner's walkthrough in a real
browser, and CI green.

### Owner rulings (2026-11-15)

- A. Recovery lockout counts per client IP (5 failures / 15 min lock that IP) and globally (20
  failures / 15 min lock everyone). Both reservations are atomic and come before verification.
  The README `wrangler d1 execute` command clears both. Numbers as proposed; unchanged.
- B. Step-up re-authentication: adding (checked at options) or deleting a Passkey, signing out other
  sessions and regenerating the recovery key need a Passkey assertion on the current session within
  5 minutes (`sessions.reauth_at`); else 403 `reauth_required`. `POST /auth/reauth/options` and
  `/auth/reauth/verify` refresh it. Sessions created by setup, sign-in or recovery start fresh.
- C. A successful recovery signs out every other session.
- D. `POST /auth/recovery-key` regenerates the recovery key while signed in (needs B); Settings >
  Security has "Regenerate recovery key" with confirmation.
- E. Reduce size and time before any limit is raised; limits in `REQUIREMENTS.md` stay as they are.
- F. A session opened by a successful recovery stays fresh for step-up until the first Passkey
  is added on that session, or at most 30 minutes after the recovery, whichever comes first.
  Setup and sign-in sessions keep the 5-minute window (`sessions.recovery_fresh_until`,
  migration 0002, `26082c2`; copy says 30 minutes, `1cd4169`). Was open question 1.
- G. Owner request (2026-11-15, amended 2026-11-16): the session list shows each session's IP
  address and location. Amended: location comes only from `request.cf`, written with the session
  (`a84e692`); the ip.sb lookup was dropped so the owner's IP is not sent to a third party.
  Originally: location from ip.sb,
  looked up after the response with a `request.cf` fallback (migration 0003, `a7f07cd`, web
  `721c00a`). The owner's IP is sent to ip.sb.

### Done

- Schema in Drizzle (`worker/src/db/schema.ts`); migrations `0000_auth.sql` and
  `0001_session_reauth.sql` (adds nullable `sessions.reauth_at`) generated with
  `bun --bun drizzle-kit generate`. The Worker queries D1 with prepared SQL.
- `wrangler.jsonc`: D1 binding `DB` without `database_id`; Rate Limiting binding `AUTH_LIMITER`.
- Worker: setup, Passkey sign-in, recovery (per-IP and global lockout, ends other sessions),
  logout, Passkey and session management, step-up re-authentication, recovery-key regeneration.
  Default-deny authorization through `publicRoute`; origin check on non-GET `/api/*`; own RFC
  6238 TOTP; `@simplewebauthn/server` 14 (its `isoBase64URL` replaces a local base64url).
- Web: TanStack Router with `/setup`, `/login`, `/recover`, `/`, `/settings/security`;
  `withReauth` runs the Passkey prompt on `reauth_required` and retries; regenerate dialog reuses
  `RecoveryKeyPanel`. Pages and the signed-in shell are lazy chunks; Astryx zh-CN / ja-JP catalogs
  load per locale.
- Bun benchmark `worker/bench/auth.ts`; numbers in `REQUIREMENTS.md`, "Numbers".
- README: local run, `SETUP_TOKEN`, remote migration before the first `/setup`, lockout clearing.

### Review fixes (review of 2026-11-15, "FIX FIRST")

1. Recovery lockout race (Medium). Count and reserve are one `INSERT ... SELECT` before
   verification (`9fae8ac`, then `8c1e64e`; per-IP plus global in `b60208c`). Test "evaluates at
   most 5 of 20 concurrent wrong attempts" failed on the old code with
   `expected 20 to be less than or equal to 5` and passes now; repeated 5 times green. The
   per-IP and global versions each have a concurrency test (20 from one IP; 40 from 40 IPs).
2. `passkeys/verify` bare catch (Low). Only a stored credential id answers 409
   `passkey_exists`; anything else goes to `onError` (`ee2fedb`). The new test (insert failing
   for another reason) answered 409 before the fix, 500 `internal` after.
3. README remote migration (Low). `bun run --cwd worker db:migrate:remote` is a README step
   before the first `/setup`; not chained into `deploy`, so a production schema change stays an
   explicit step (`a1b8f19`).
4. Shared writes moved from `routes.ts` to `auth/store.ts` (`c14aecc`).
5. RP ID comment now says `localhost` (`a1b8f19`).
6. Local base64url replaced by `isoBase64URL` from `@simplewebauthn/server/helpers` (`a9ccbb1`).
7. a. Confirmed: the logged simplewebauthn error quoted the stored and the submitted challenge.
      The reason is now redacted (quoted values and long tokens become an ellipsis);
      `test/log-redaction.spec.ts` fails on the old code for registration and assertion
      (`b0b7163`).
   b. Not confirmed by reading: Enter in the setup-token field runs only the token submit
      (Astryx `TextInput` calls `onEnter` on keydown), and nothing moves focus to the step-1
      button. Confirmed nearby: `onEnter` and clicks ignored `busy`, so key repeat started
      overlapping requests. A ref guard now allows one action at a time (`1489dfd`). Not checked
      in a browser.

### Size and time (E), dev workstation Ryzen 9 9950X3D, Bun 1.4.4

| Item | Limit | Before | After | Change |
| --- | --- | --- | --- | --- |
| Worker suite, vitest Duration, 3 runs interleaved, load 67-70% | 2 s | 6.70-7.56 s | 4.54-4.91 s | pre-bundle `@simplewebauthn/server` (about 240 modules) in vitest (`76a0f1f`) |
| Merge gate `bun run check`, 3 runs | 6.2 s | 9.7-9.9 s (load not recorded) | 7.9-8.2 s (load 55-67%) | follows from the suite |
| First paint (index.html and preloads), gzip -6 | (none) | 384 kB | 309 kB | signed-in shell is a lazy chunk (`45cda59`) |
| Entry chunk, gzip -6 | 270 kB | 67 kB | 14 kB | same |
| Total JS + CSS, gzip -6 | 460 kB | 505 kB | 508 kB | regenerate dialog added about 3 kB |

Where the time and bytes go, and what getting under would take:

- Worker suite: one test file alone takes 1.9-2.1 s (vitest start, workerd, transform of the
  Worker entry). Files already run in parallel (sequential: 15 s). The 2 s limit fits only an
  almost empty suite; getting under needs a different measure (for example per-file time) or a
  higher limit. Owner decision.
- Merge gate: test 6.1 s of the total (with `bun run --filter` overhead), build 1.0 s, typecheck
  1.0 s, the rest under 0.4 s each. No step builds twice; the worker typecheck checks `src` twice
  (about 0.4 s, `tsc -p .` without and `-p test` with test types), kept because the first pass
  catches `src` code that leans on test-only types. Running independent steps concurrently
  would bring it near the test time (about 6 s); not done, it changes the gate's shape.
- Total bundle: a source-map attribution (minified bytes) shows Astryx core about 890 kB
  (motion 97 kB, theme 84 kB, gestures 79 kB, hooks 75 kB, Layer 60 kB, BottomSheet 54 kB,
  Resizable 32 kB), react-dom 207 kB, TanStack Router 65 kB, i18next with the ICU parser 76 kB,
  app code 21 kB, uqr 10 kB, `@simplewebauthn/browser` 9 kB, heroicons 7 kB (tree-shaken).
  No module is duplicated across chunks. The prebuilt `astryx.css` is 49.6 kB gzip and holds
  every component's styles. Getting under 460 kB (about 48 kB) needs one of: compiling Astryx
  styles with StyleX instead of the prebuilt CSS (`web/ASTRYX.md` says no compiler here), or
  dropping components (Toast and Stepper together are an estimated 10 kB gzip), or replacing
  TanStack Router (an estimated 20 kB gzip, against the M1 design). Owner decision.

### Verified, with the command

- `bun run check`: green at every commit; intermediate commits were checked with the rest of the
  tree stashed.
- `bun --bun vitest run` in `worker/`: 94 tests against the D1 in workerd.
- Ablation (`AGENTS.md`, Tests), script removes or inverts one hunk per run: 85 hunks, 84 turned at
  least one test red; ruling F added 7 more, all red (91 entries after dropping the /passkeys/verify
  guard). Covered: every hunk listed in the first M1 report (origin check, authorization, rate
  limit, setup, challenges, sign-in, recovery, sessions, Passkeys, TOTP, input and error handling),
  plus the review fixes (atomic reservation, window prune, retryAfter, passkey_exists re-check, both
  log redactions) and the rulings (per-IP limit, global limit, global row only with the per-IP row,
  retryAfter per counter, clearing both counters, recovery ending other sessions, fresh-auth null
  and expiry checks, sessions starting fresh, reauth updating only the current session, regenerated
  key stored, and requireFreshAuth on each of its routes; five then, four after the second review).
  Survivor: the explicit `if (!passkey)` in `checkAssertion`; without it `verifyAuthentication`
  throws inside its own `try` and also answers 401. Kept as the explicit check. The
  counter-regression rule is enforced by `@simplewebauthn/server` and covered by a test. The web
  in-flight guard has no test (the web app has no test runner); it was checked by reading.
- `wrangler dev` (local, port 8788, before the rulings): state, setup token, login options,
  403 and 401 paths, SPA routes. `db:migrate:local` applies without `database_id` and reruns as
  a no-op on a database with rows.
- Benchmark: `bun worker/bench/auth.ts`, 3 runs (see `REQUIREMENTS.md`).

### Not verified

- The owner ran setup and sign-in in Chrome with a real Passkey (2026-11-15) and checked the
  signed-in pages; the phone-width shots of the signed-in pages were not taken.
- `vite dev` behind its `/api` proxy (Origin and RP ID come from the request URL).
- Rate Limiting binding on the real Free plan; production `cpuTime`.
- `cf-connecting-ip` is set by Cloudflare in production; in `wrangler dev` and tests it comes
  from the request, so the per-IP counter falls back to the key `unknown` when it is missing.

### Open questions for the owner

1. The recovery lock is a sliding window: it lasts until the oldest counted attempt is 15
   minutes old, so at most 15 minutes, not exactly 15 minutes after the latest failure.
2. `/api/auth/state` is fetched on every route change (one small request); no cache.

Limits: re-baselined by the owner in `ef2b073` (merge gate 10 s, slowest test package 6 s, bundle
total re-baselined); no longer open.

### Second review (2026-11-15, "FIX FIRST")

1. Step-up lapse between `/passkeys/options` and `/passkeys/verify` (Low, reproduced): the
   re-authentication challenge replaced the add-passkey challenge in the one `mm_challenge`
   cookie, so the retried verify failed. `requireFreshAuth` now guards only
   `/passkeys/options`; `addPasskey` no longer wraps verify (`f0a9aac`). Test "add-passkey
   survives a step-up between options and verify": before `retry 401
   {"error":"verification_failed"}`, after green (`bun --bun vitest run test/reauth.spec.ts`).
2. `SecurityPage.tsx` 325 lines with nested ternaries (pass bar): split into
   `RecoveryKeySection` (74 lines) and `SecuritySection` (41); the page is 256 lines and reads
   its confirmation copy from one `specOf(kind)` map (`3f93992`).
3. Deferred (source: second review): commit `4820d98` re-wrapped one-line objects in the three
   locale files together with the new keys. Not rewritten, because the branch history stays as
   reviewed; a later formatting-only commit can restore one-line objects if wanted.
4. The new-key screen after a recovery said to add a Passkey within 5 minutes (`e844f2f`); owner
   ruling F replaced that with a 30-minute recovery window and 30-minute copy.
5. Merge gate on a warm tree, `bun run check`, 3 runs: 8.43 s, 8.63 s, 8.65 s (CPU load 48%,
   74%, 88% before each run; 62% after). Limit 10 s, unchanged. The reviewer saw 10.9 s on one
   cold run.

Resolved by the owner rulings above: global lockout abuse (A), step-up re-authentication (B),
recovery ending other sessions (C, was OQ6), recovery-key regeneration (D). Earlier design
questions are now in `docs/M1-auth.md`: RP ID on `localhost`, recovery key of 160 bits, optional
`label` on Passkey registration, `setup_disabled` (503).

### Final review (2026-11-15, "PASS")

Fresh-context Opus review of `ef2b073..23fb694` passed; the owner ruled that this review stands in
for a different model family. Deferred under the Low rule:

1. `worker/src/auth/account.ts:16-18` header comment still says sensitive actions need a Passkey
   assertion in the last 5 minutes; since ruling F a recovery session also passes for up to 30
   minutes. Point it at `requireFreshAuth` when the file is next touched.
2. The `4820d98` locale re-wrap (second review, item 3).
3. Gate timing margin: the reviewer's warm runs took 9.68-9.95 s against the 10 s limit.

Still unverified: the Rate Limiting binding's per-location counting in production (needs a deploy),
and every signed-in page in a real browser with a real authenticator.

### Owner walkthrough (2026-11-15, real Chrome, real Passkey)

Setup and sign-in worked end to end. Fixes from the walkthrough:

1. Passkey and session rows cut the dates with an ellipsis. Row descriptions now go through
   `Meta`, one fact per line, never truncated (`7ffafc0`). Labels (Passkey name, browser and
   system) stay one line; they are short.
2. The app bar envelope filled and overflowed its NavIcon badge; it is now a sized `Icon`
   (`18750cf`). The sign-in card uses a plain `Icon` without a badge and was not affected.
3. Session IP and location (ruling G): worker `a7f07cd`, web `721c00a`. Tests in
   `worker/test/geo.spec.ts`: IP stored; ip.sb answer stored after the response; an ip.sb error
   falls back to `request.cf`; loopback, private and IPv6 loopback skip the lookup; sign-in
   succeeds when ip.sb throws; setup and recovery sessions are located; the list returns the
   fields; a non-IP header is ignored. Ablation: 11 hunks (IP stored, local marked, local skips
   the lookup, ip.sb field mapping, ip.sb status check, cf fallback, each of the three call sites,
   IP validation, list fields), all red. The test setup now rejects every outbound fetch by
   default, so no test can reach ip.sb or any other upstream. 102 worker tests.
4. Deferred item 1 of the final review is done: the `account.ts` header now points at
   `requireFreshAuth` instead of naming 5 minutes.

Not verified: a real ip.sb answer (only mocked; tests never reach it) and `request.cf` values in
production. In `wrangler dev` the client IP is loopback, so no lookup runs.

### Ruling G amended (2026-11-16)

The ip.sb lookup is gone (`a84e692`). Setup, sign-in and recovery write the IP and the
`request.cf` location (country, region, city, `asOrganization`) in the session INSERT: no
`waitUntil`, no subrequest, no follow-up UPDATE. Migration 0003 is unchanged and every column is
still used; `geo_source` is now `cf`, `local` or null. Timezone (`request.cf.timezone`) is not
stored: it needs a new column (migration 0004) and the session list has no use for it yet.

Tests (`worker/test/geo.spec.ts`, 7): IP and `request.cf` location stored at sign-in; setup and
recovery sessions located; loopback, private and IPv6 loopback store no location; sign-in works
without `request.cf`; sign-in makes no outbound request; the list returns the fields; a non-IP
header is ignored. The ip.sb tests were removed. Ablation: 9 hunks (IP, city and source stored in
the INSERT, no location for local addresses, cf city and organization mapping, empty location
without `request.cf`, IP validation, list fields), all red. 101 worker tests. `fetch` stays
mocked to reject in every test.

Not verified: `request.cf` values in production (in `wrangler dev` the client IP is loopback, so
sessions show "this device or local network").

### Deferred after merge (final review of 6de6520, PASS)

1. `worker/test/apply-migrations.ts:11-12` comment still names the removed ip.sb lookup as an
   example; drop the example, keep the reject-by-default fetch mock.
2. `GET /sessions` types rows as `{ id } & Record<string, unknown>`; restore column types when the
   file is next touched.
3. Hypothesis: on a loaded host (CPU 88%) the reviewer measured `bun run check` at 10.7-11.6 s and
   the worker suite at 6.02 s, over the 10 s and 6 s limits. Settle with three runs on an idle host.
4. Hypothesis: a full IPv6 address may wrap mid-value in the session row at phone width. Settle with
   a phone-width screenshot of `/settings/security` showing such a session.
5. Earlier deferrals stand: the `4820d98` locale re-wrap.

## M2: domains, addresses, forwarding targets (done 2026-11-16)

Merged through pull request #2 as `04bdfdf` after a re-review PASS (both Lows fixed), the
owner's UI check in a real browser, and CI green. Risk class High.

### M2 plan

Risk class: High (corrected by the review of fea4c99; first written as Medium). Two things put it
there: `audit()` writes the new `audit_log.detail` column and runs inside the setup, sign-in and
recovery batches, so login answers 500 until migration 0004 is applied (the reviewer dropped the
column and setup failed); and `DELETE /api/domains/:name?deleteAddresses=1` deletes addresses in
bulk and cannot be undone. Proof: integration tests against D1 for every endpoint, every
behaviour hunk ablated, and a review by an independent model family or, when none is available,
the owner (`AGENTS.md`, Model usage).

Scope (`docs/PLAN.md`, section 7, M2):

- Domains: list, add, remove; receive and send switches; a DNS guidance page per domain; a
  "Check DNS" action that asks DNS-over-HTTPS from the Worker. No Resend call (M5).
- Addresses: local part + domain, unique, stored lowercase; enable/disable, note, default sender
  display name, "forward only", default forward targets.
- Forwarding targets: list, add, remove (detaching from addresses after confirmation). No
  Cloudflare API call; the UI says each target must be a verified destination address.
- `email()` is unchanged and still rejects everything (M3 wires the address list in).

Data model (migration `0004`, generated by `bun --bun drizzle-kit generate`; additive only):

- `domains`: `name` (text primary key, lowercase ASCII), `receive_enabled` (default 1),
  `send_enabled` (default 0, sending arrives in M5), `created_at`. The Resend verification state
  waits for M5, which owns its shape.
- `addresses`: `id`, `local_part` (lowercase), `domain` (references `domains.name`, no cascade),
  `note`, `display_name`, `enabled` (default 1), `forward_only` (default 0),
  `last_received_at` (M3), `created_at`. Unique index `(domain, local_part)`: M3 finds a
  recipient with one indexed lookup `WHERE domain = ? AND local_part = ?`, no join.
- `forward_targets`: `id`, `email` (unique, lowercase), `note`, `created_at`.
- `address_forwards`: `(address_id, target_id)` primary key, both `ON DELETE CASCADE`; index on
  `target_id`.
- `audit_log.detail` (nullable): which domain, address or target an event touched. Never a
  secret.

Endpoints (all guarded by the session middleware; none public):

| Method and path | Behaviour |
| --- | --- |
| `GET /api/domains` | list with address counts |
| `POST /api/domains` | `{ name }`; 400 `invalid_domain` / `domain_not_ascii`; 409 `domain_exists` |
| `PATCH /api/domains/:name` | `{ receiveEnabled?, sendEnabled? }` |
| `DELETE /api/domains/:name` | 409 `domain_has_addresses` unless `?deleteAddresses=1` |
| `GET /api/domains/:name/dns` | the records the owner must have (guidance) |
| `POST /api/domains/:name/dns/check` | DoH lookups (MX, TXT SPF, TXT `_dmarc`); each record `found` / `missing` / `different`; 502 `dns_check_failed` when DoH fails |
| `GET /api/addresses` | list with target ids |
| `POST /api/addresses` | create; 400 `invalid_local_part`, `unknown_domain`, `unknown_target`, `forward_only_needs_target`; 409 `address_exists` |
| `PATCH /api/addresses/:id` | enabled, note, display name, forward only, target ids |
| `DELETE /api/addresses/:id` | delete with its target links |
| `GET /api/forward-targets` | list with the number of addresses using each |
| `POST /api/forward-targets` | `{ email, note? }`; 400 `invalid_email`; 409 `target_exists` |
| `DELETE /api/forward-targets/:id` | 409 `target_in_use` unless `?detach=1` |

Validation decisions:

- Domain: trimmed, one trailing dot dropped, lowercased; non-ASCII is refused with
  `domain_not_ascii` (the owner enters the `xn--` form). Chosen over converting to punycode:
  no IDNA mapping ambiguity and no extra code. At least two labels, each 1-63 of `a-z 0-9 -`
  without a leading or trailing hyphen, at most 253 characters, the last label not all digits.
- Local part: lowercased, 1-64 of `a-z 0-9 . _ -`, no leading, trailing or doubled dot. `+` is
  refused because it is the sub-address separator (`docs/PLAN.md`, section 4).
- Forwarding target: `local@domain`, stored lowercase; local part 1-64 printable ASCII without
  spaces, `@`, `<`, `>`, `"`, `,`; the domain passes the domain check.
- Display name: at most 100 characters, no control characters (it becomes a header in M5).
  Note: at most 200 characters.
- "Forward only" needs at least one forward target, so an address can never drop mail by
  configuration. Removing a forward-only address's last target switches it back to store and
  forward in the same batch (owner ruling 5 below).

Expected DNS records (Cloudflare docs "Domain configuration",
https://developers.cloudflare.com/email-service/configuration/domains/, read 2026-11-16): MX
`route1.mx.cloudflare.net`, `route2.mx.cloudflare.net`, `route3.mx.cloudflare.net` (priorities
assigned by Cloudflare), SPF `v=spf1 include:_spf.mx.cloudflare.net ~all`, DMARC TXT at
`_dmarc.<domain>`. Resend's DKIM / SPF / return-path records are shown as placeholders that come
from the Resend dashboard (M5). The DoH endpoint is a `vars` entry (`DOH_URL`), not code.

Impact: new tables only; existing auth tables untouched except the nullable `audit_log.detail`.
Four DoH subrequests per check (MX, SPF, DKIM, DMARC) (limit 50). Web: three new Settings pages and their side
navigation items; `api()` gains `PATCH`.

Verification: `bun run check` at every commit; worker tests for every endpoint (happy path,
validation, uniqueness, case-insensitivity, `+` refused, domain delete refused and forced,
target detach, DNS check found / missing / different and DoH failure with `fetch` mocked); the
route walk in `test/authz.spec.ts` lists every new route as guarded; ablation of each behaviour
hunk; gate timed 3 times with the load recorded. Gate before M2: 9.1 s (one run).

### Done

- `e0f0ed4` migration `0004_domains.sql` (tables above, `audit_log.detail`), generated with
  `bun --bun drizzle-kit generate --name domains`.
- `d9e6668` domain routes, DNS guidance and the DoH check (`worker/src/domains/`); `DOH_URL`
  in `wrangler.jsonc` `vars`.
- `31e2c7a` address and forwarding-target routes (`worker/src/addresses/`).
- `8003ab1` web: Settings > Domains, Domains > DNS records, Addresses, Forwarding; shared
  `PageFrame`, `DataTable` (Astryx `Table`, stacked list rows below 640 px),
  `FormDialog`, `useSettingsPage`; side navigation items; copy in zh-CN, en, ja-JP.
- `a082b3e` tests for the hunks the first ablation pass missed.
- README section "Domains and addresses".
- Not done: the diff review in a fresh context that the Medium risk class asks for.

Usability references: Fastmail keeps domains (with DNS checks) and addresses in separate settings
pages ([custom domains](https://fastmail.help/hc/en-us/articles/360058753394-Custom-domains-with-Fastmail),
[aliases](https://fastmail.help/hc/en-us/articles/360060591073-How-to-set-up-aliases)); MelodyMail
follows that split. Forwarding targets get their own page because Cloudflare keeps destination
addresses as an account-level list, verified once and shared by every address.

### Verified, with the command

- `bun run check` green at every commit; intermediate commits checked with the rest of the tree
  stashed (`git stash push --keep-index -u`).
- `bun --bun vitest run` in `worker/` (at `fea4c99`): 128 tests (27 new in `domains.spec.ts`,
  `dns-check.spec.ts`, `addresses.spec.ts`, `forward-targets.spec.ts`; the route walk in
  `authz.spec.ts` lists the 13 new routes as guarded and answers 401 on each without a session).
- `fetch` stays mocked to reject by default; the DNS tests replace it with a fake DoH zone and
  assert the request goes to `DOH_URL` with `accept: application/dns-json`.
- Ablation (`AGENTS.md`, Tests): a script removes or inverts one behaviour hunk at a time in
  `worker/src` (validation, every route guard and status, audit writes, the delete guards, the
  force and detach parameters, the DoH request, status and parsing, each found / missing /
  different rule, boolean mapping, the audit detail) and runs the four M2 test files plus the
  route walk. First pass: 91 hunks, 85 red, 6 survived. Five got a test (`a082b3e`): strict path
  id (`5.0` named address 5), DoH HTTP status with a parseable body, the answer type filter (a
  CNAME in an MX answer), the malformed domain on address create, and the PATCH field check; each
  is red now. Survivor kept: sorting `targetIds` in the address response. SQLite returns them in
  primary-key order already, so no test can tell; the sort keeps the order a contract rather
  than an accident of the index.
- Merge gate `bun run check` on an idle host, 3 runs: 6.75 s, 6.34 s, 6.72 s (CPU load 0-1%
  before each run; Ryzen 9 9950X3D). Worker suite vitest Duration 3.85 s. This also settles M1
  deferred item 3 (idle-host timing): under both limits (10 s, 6 s).
- Bundle after M2 (vite build, gzip -6): total JS + CSS 566 kB (limit 610 kB, was 508 kB),
  first paint 312 kB (limit 370 kB), entry chunk 15 kB (limit 270 kB).
- `bun run --cwd worker db:migrate:local`: 0004 applied on the local database that already held
  the M1 owner and a session; a second run reported "No migrations to apply".
- `bun run astryx -- doctor --built src`: no failure; its four warnings are in files M2 did not
  touch (`AuthFrame`, `MailShell` inline styles, `QrCode` raw svg, theme font proof).

### Not verified

- No screenshot of any new page: this run had no browser tools. `web/AGENTS.md` asks for phone
  and desktop shots in both themes with real data before review; the owner should see them before
  merge.
- Real DoH answers from `cloudflare-dns.com` (tests use a fake zone only; no test traffic to a
  real upstream).
- The stacked layout below 640 px, and that `Value` (no wrapping) never overflows: a value
  longer than the phone width (for example a 64-character prefix) would overflow its row.

### Owner rulings (2026-11-16, answer "同意" to the five open questions)

1. Removing a domain together with its addresses (`?deleteAddresses=1`) needs step-up
   re-authentication; a stale session gets 403 `reauth_required` and the web app runs
   `withReauth`. Removing a domain without addresses does not (`fe6af35`).
2. Forwarding targets stay stored lowercase in full. Unverified risk (raised by the reviewer): a
   destination address verified at Cloudflare in mixed case may not match the lowercase target
   at `forward()` time. Check on a real account in M3.
3. Supported widths: phone 390 px, laptop 1280 px, wide 1920 px (`REQUIREMENTS.md`, Numbers).
   Tables stack below Astryx's sm breakpoint, 640 px (`DEFAULT_WIDTH_BREAKPOINTS.sm`); the
   media query now excludes 640 itself (`00f8945`).
4. The DNS check also looks up `cf2024-1._domainkey.<domain>` (TXT), the key Email Routing
   signs forwarded mail with. Name and form from the Cloudflare page cited in `dns.ts`
   (`v=DKIM1; h=sha256; k=rsa; p=<key>`): one v=DKIM1 record with a non-empty `p=` is found,
   none is missing, anything else is different (`4a14924`, `83bd958`).
5. A forward-only address never loses its last target: `DELETE /forward-targets/:id?detach=1`
   switches each forward-only address whose last target it was to store and forward in the same
   batch, and address create and update run the same correction in their batch. The web
   confirmation names the addresses using the target and the ones that start keeping a copy
   (`0a01fdb`). The 409 that asks for `?detach=1` first listed the addresses too; no caller
   read the list, so the re-review had it dropped (`67a7897`).

### Verified after the review and the rulings

- `bun --bun vitest run` in `worker/`: 132 tests.
- Red before, green after: "lets a forward-only address left without targets be edited"
  (review item 2, `expected 400 to be 200` before `bcc40dd`); "switches a forward-only address
  that loses its last target to store and forward", "lets a forward-only address without
  targets from before the ruling be edited" (red with the `worker/src/addresses` changes of
  `0a01fdb` stashed).
- Ablation of the new hunks (14): PATCH check only when changing forwarding (3 hunks), forced
  delete step-up and its condition, the DKIM name, missing rule, key rule and version tag, the
  detach switch and its last-target condition, the PATCH correction, the create correction: all
  red now, no survivor. The version tag first survived and got a test (`83bd958`). The create
  correction first survived because the parallel test (20 pairs per run) never reached the window
  between the target check and the batch; re-review item 1 replaced that loop with a
  deterministic test (`c145984`): a temporary trigger deletes the target right after the address
  row is written, and the address must come back `{ forwardOnly: false, targetIds: [] }`. Red
  with the correction removed, green with it (`bun ablate-m2b.ts create-keeps-targeted`).
- `bun run check` green at every commit; `bun run check:requirements` green with the widths
  row filled and its "Not yet enforced" row removed.
- Merge gate at `c145984`, 3 runs: 7.91 s, 7.86 s, 8.18 s wall (CPU load 51%, 3%, 3% before each
  run); worker suite vitest Duration 4.83 s, 4.82 s, 4.97 s. Limits 10 s and 6 s. Slower than the
  6.3-6.7 s / 3.85 s measured at `fea4c99` on the same host; not investigated (the step-up and
  ruling tests add setups and Passkey assertions).

### Re-review of ee668b6 ("PASS", two Lows)

1. The 20-pair parallel test never reached the race window: replaced by the trigger test
   (`c145984`), see the ablation line above.
2. The 409 `target_in_use` carried an address list no caller read, built outside `fail()`:
   dropped with its query and test assertion (`67a7897`).

### Review of fea4c99 ("FIX FIRST")

1. Risk class is High, not Medium (process). The plan above now says so and why. No code change.
2. A forward-only address left without targets by a detach could not be edited: PATCH refused
   even `{ enabled: false }` and `{ forwardOnly: false }` with `forward_only_needs_target`, and
   the dialog disabled the forward-only switch while it was on. PATCH now checks only when the
   request turns forward-only on or replaces the targets; the switch stays usable while on
   (`bcc40dd`). Test "lets a forward-only address left without targets be edited": before
   `expected 400 to be 200`, after green (`bun --bun vitest run test/forward-targets.spec.ts`).
3. Hypothesis: a create with targetIds racing a detach leaves a state no serial order gives.
   Not reproduced (that test was later replaced, see the re-review): test "ends a create racing a detach in a state some serial order gives"
   (`db5336d`) ran 20 pairs per run, 3 instrumented runs and 5 plain runs; every pair ended
   with the detach first and the create refused (`unknown_target`). By reading: a create that
   passes its target check before the detach and writes after it ends with the address
   forward-only and without links, the same state as create-then-detach, so no atomic guard was
   added then. Owner ruling 5 above removed that state altogether (`0a01fdb`).
4. README: migration 0004 must be applied right after the deploy, because setup, sign-in and
   recovery depend on it.
5. `NOTE_MAX` is one export in `domains/validate.ts` (`468a7c6`).

### Deferred

- Threading replies to mail started in MelodyMail: SES replaces any custom Message-ID (real
  Resend test), so a reply arrives as a new thread. A fix would need the delivered Message-ID
  (not returned by Resend) or matching on subject and participants. Source: real Resend test.
- The quota display may read one low if Resend's quota headers count before the request.
  Source: real Resend test; confirm against Resend's dashboard after the first deploy.
- `SecurityPage` still draws its own `Layout` and loading code; move it onto `PageFrame` and
  `useSettingsPage` when it is next touched (source: M2, consistency).
- Resend domain verification state (`domains` column) waits for M5, which owns its shape.
- The send switch is stored but has no effect until M5.

## M3: inbound mail (done 2026-11-16)

Merged through pull request #3 as `84a903f` after a third-round review PASS and CI green. Risk
class High. The "Not verified" list below needs a real Cloudflare account and stays open until the
first deploy.

Design: `docs/M3-inbound.md`. Risk class High (stored data, mail delivery, migration 0005). Not
merged; waits for the independent review the risk class asks for.

### Done

- `d608929` migration `0005_inbound.sql`: `messages` (no foreign key on `address_id`, so
  deleting an address neither fails nor deletes its mail), three indexes, and `messages_fts`
  (FTS5, trigram tokenizer, written by hand after the generated SQL).
- `7464e49` bounded parse (`worker/src/mail/parse.ts`, postal-mime 4.2.1): first 64 KB, then
  the whole 256 KB slice only when the prefix has no text or HTML part; nesting depth 32, 500
  parts, header size capped. Fixtures in `worker/test/fixtures` (ASCII, `-text` in
  `.gitattributes`); the 20 MiB message is generated in memory.
- `055d29c` `email()` (`worker/src/mail/inbound.ts`): recipient lookup, reject before storing,
  forward-only forwarding with the audit row, R2 storage through `FixedLengthStream`, the
  `messages` row, forward-and-keep, enqueue. R2 bucket `MAIL` and queue producer `INBOUND` in
  `wrangler.jsonc`.
- `aa8c9f0` queue consumer and cron (`worker/src/mail/consumer.ts`): consumer `max_batch_size`
  1, `max_retries` 5, retry delay 60 s; cron `*/15 * * * *` re-enqueues up to 100 messages still
  `stored` after 15 minutes. REQUIREMENTS "Background work" now has a row.
- `b2dd4d2` `worker/bench/parse.ts` and its REQUIREMENTS number; its "Not yet enforced" row is
  gone.
- `9e16a97` linear HTML-to-text reduction (review of 2c9e9c4, item 1).
- Owner rulings: `830f76d` forward instead of bouncing, `e594fad` attempt counter (migration
  0006), `b44a34a` one 64 KB pass with tighter limits, `30ea82b` search builder, `a7a4f0b`
  concurrent gate (see Owner rulings).
- `a062220` drops a target dedupe that could not trigger; `d52e3c1` adds the ablation gap
  tests (see Ablation). README section "Inbound mail":
  migration 0005 right after deploy, the queue create command, the catch-all rule.

### Cloudflare facts checked (2026-11-16)

1. `forward()` after `message.raw` was read: the official local-development example reads the
   whole stream (`new Response(message.raw).arrayBuffer()`) and then calls `message.forward()`
   (https://developers.cloudflare.com/email-service/local-development/routing/). The design's
   order (store, then forward) is kept. Not run against the real service.
2. A thrown error in `email()`: not documented. The Workers API page
   (https://developers.cloudflare.com/email-service/api/route-emails/email-handler/) documents
   only `setReject()`, "a permanent SMTP error". Community reports
   (https://community.cloudflare.com/t/is-it-possible-to-return-a-transient-failure-from-an-email-worker/599938,
   https://community.cloudflare.com/t/email-worker-upstream-error/457228) describe
   "521 5.3.0 Upstream error", also permanent. The handler still throws on an R2 or D1 failure
   (open question 1). Both sources are cited in `inbound.ts`.
3. Queue provisioning: the Wrangler configuration page lists Queues under automatic provisioning
   (https://developers.cloudflare.com/workers/wrangler/configuration/#automatic-provisioning),
   and the installed wrangler 4.162.0 has a `QueueHandler` that creates a missing queue on
   deploy. The README still gives `wrangler queues create melodymail-inbound` for the error case.

### Verified, with the command

- `bun run check` green at every commit; each commit was checked with the rest of the tree
  stashed (`git stash push --keep-index -u`). The fixtures kept their CRLF (`od -c`,
  `git ls-files --eol` shows `i/crlf`).
- `bun --bun vitest run` in `worker/`: 192 tests after the review fix (184 before), 61 of them
  in `inbound.spec.ts`, `consumer.spec.ts` and `parse.spec.ts` against D1, R2 and Queues in
  workerd. The real queue delivers to the real consumer in the test runtime, so three tests run
  the whole path: `email()`, R2, queue, range read, parse, `parsed` row (one of them with a
  20 MiB message).
- Every test the design lists: rejects (unknown, disabled, receive off) store nothing; tag kept;
  any case matches; forward-only forwards once per target and stores nothing; loop header keeps;
  all forwards failing keeps (without forwarding again); store-and-forward stores first,
  forwards once, records a failure without throwing; an R2 or D1 failure throws before any
  forward; a queue send failure leaves `stored` and the cron step re-enqueues it to `parsed`;
  the consumer parses and is idempotent (sequential and concurrent redelivery); a refused parse
  becomes `parse_failed`; the FTS row is found by `MATCH`, Chinese included. Added: nothing
  throws after a forward when the audit or `forward_failed` write fails; forward errors are
  logged without addresses; a failing cron job is logged by name and fails the run.
- Charsets parse in workerd as in Bun: GBK, GB18030 (with a 4-byte character), Big5,
  ISO-2022-JP, Shift_JIS, EUC-JP; QP and base64 bodies; encoded-word subjects in Chinese and
  Japanese.
- Benchmark `bun worker/bench/parse.ts`, 3 runs (load 23-35%): worst fixture p95 0.67-0.79 ms
  (the 20 MiB slice), all fixtures p95 0.36-0.37 ms. Before the first pass was added, a full
  pass over 256 KB measured 1.3-2.2 ms median and 2.4-3.9 ms p95 at 40% load.

### Ablation

A script removes or inverts one behaviour hunk at a time in `worker/src/mail/*.ts` and
`errorText` in `worker/src/http.ts`, and runs the three M3 test files. 64 hunks: recipient
parsing (case, empty local part, tag split, empty tag), the lookup, each reject condition, the
target list, the loop header, the forward header, the caught forward failure, the forward-only
branch and its early return, the audit row and its caught failure, the R2 key layout, the row's
`forward_failed`, tag and `last_received_at`, forward-and-keep and its forward-only exclusion,
recording a forward failure and its caught failure, the enqueue and its caught failure, log
redaction; in the consumer the stored-only select, the range read, both `parse_failed` paths and
their guard, the FTS and UPDATE guards, the FTS sender fallback, the parsed status, thread key,
snippet and attachment flag, ack and retry; in the cron the age, status, order, limit, send, the
contained job and the failed run; in the parse the slice cap, the first pass and its condition,
the nesting limit, HTML to text, the text and snippet caps, both attachment rules, display
names, Cc, References, the thread key order and fallback, entity decoding and script removal.

First pass: 60 of 64 red. The gap tests in `d52e3c1` came from the earlier gaps (the writes after
a forward, redaction, the stored-only select, concurrent redelivery, the sender fallback) and from
two survivors of this pass: the slice cap (the old test could not see past the 8 KB text cap) and
the attachment flag for an attachment outside `multipart/mixed`. Both are red now.

Two survivors kept: `AND status = 'stored'` on the `parse_failed` UPDATE and on the `parsed`
UPDATE. The consumer selects only a stored row, and two deliveries of the same job parse the same
bytes, so they write the same values; no test can tell the guard from its absence. The guards
keep a later status from being overwritten if that ever stops holding. The FTS insert guard,
which does change the result under concurrent redelivery, is covered.

### Gate timing

| Point | Merge gate wall, 3 runs | Worker suite (vitest Duration) | CPU load before each run |
| --- | --- | --- | --- |
| Before M3 (`69563bb` with postal-mime installed) | 9.52, 8.93, 8.79 s | 5.95, 5.48, 5.36 s | 51%, 19%, 22% |
| M3 code before the ablation gap tests | 10.82, 10.73, 10.99 s | 7.01, 7.26, 7.44 s | 31%, 32%, 41% |
| M3 at `d52e3c1` | 10.78, 10.61, 10.60 s | 7.18, 7.07, 7.05 s | 54%, 24%, 38% |
| M3 at `9e16a97` (review fix 1) | 11.07, 10.63, 9.08 s | 7.16, 7.40, 6.31 s | 31%, 26%, 7% |

Both limits (10 s merge gate, 6 s slowest test package) are exceeded. The suite without the
three M3 files measured 6.26 and 6.54 s at the same time (load about 30%), so M3 adds about
0.7 s and the suite was already at the limit on this host. Transform is 79-80% of the suite
time; pre-bundling postal-mime in the vitest optimizer did not change it (7.30, 7.14, 6.49 s)
and was not kept. No test was weakened. Owner decision: re-baseline, or reduce (for example by
merging test files).

### Review of 2c9e9c4 ("FIX FIRST")

1. **Quadratic HTML reduction (High, reproduced).** `htmlToText` used `/<[^>]*>/g` and a lazy
   `<(script|style|head)...</\1>` regex, both quadratic on sender HTML. Fixed in `9e16a97`: one
   forward scan with `indexOf`; an unterminated tag, comment or skipped element drops the rest;
   the scan stops at twice the 8 KB text it needs. Reviewer's repro, `parseSlice` on a 60 KB
   `text/html` message, 3 runs each under Bun 1.4.4:

   | Input | Before | After |
   | --- | --- | --- |
   | normal HTML (`<p>hello world</p>` repeated) | 4.2, 0.6, 0.9 ms | 5.9, 1.8, 1.2 ms (first run includes warm-up) |
   | `"<"` repeated 60,000 times | 381, 377, 376 ms | 0.5, 0.5, 0.5 ms |
   | `"<head"` repeated 12,000 times | 238, 234, 243 ms | 0.5, 0.7, 0.5 ms |

   Six 250 KB adversarial bodies (`<` without `>`, `<head`, `<script ` never closed, `<!--`
   without `-->`, an attribute without `>`, `&amp` without `;`) are gated inputs of
   `bun worker/bench/parse.ts` (p95 0.13-0.25 ms over 3 runs) and unit tests that check the text
   returned. Ablation of the new hunks: 10, 9 red after one more test (text after 20,000 empty
   tags, for the one-space-per-run rule). Survivor kept: the output cap in the scan loop; the
   result is sliced to the same length afterwards, so only the work it saves differs.

2. **postal-mime on crafted input (measured; not changed).** `parseSlice` under Bun 1.4.4,
   100 runs each after 20 warm-up runs, CPU load 24%, current limits (500 parts, nesting depth
   32, header size 256 KB):

   | Input (within the 256 KB slice) | Median | p95 | Result |
   | --- | --- | --- | --- |
   | 499 parts of 1 byte (18 KB) | 2.05 ms | 3.69 ms | parsed |
   | 5,000 parts (over the limit) | 1.43 ms | 3.08 ms | throws, `parse_failed` |
   | nesting depth 31 | 0.14 ms | 0.43 ms | parsed |
   | nesting depth 2,000 (over the limit) | 0.12 ms | 0.33 ms | throws |
   | one 250 KB folded Subject | 1.52 ms | 2.73 ms | parsed, subject cut to 998 |
   | 5,000 `X-` headers | 1.82 ms | 3.46 ms | throws (header size) |
   | Subject of 12,000 B encoded words | 1.95 ms | 3.04 ms | throws (header size) |
   | Subject of 12,000 Q encoded words (GBK) | 2.20 ms | 3.59 ms | throws (header size) |
   | boundary never closed, 250 KB text part | 0.84 ms | 1.77 ms | parsed |
   | boundary never closed, 250 KB base64 part, no text | 1.65 ms | 3.22 ms | parsed, no text |
   | 499 base64 parts of 500 bytes, no text | 11.70 ms | 15.06 ms | parsed, no text |
   | one 250 KB line without CRLF | 0.08 ms | 0.20 ms | parsed |
   | 250 KB of bare CR | 0.05 ms | 0.11 ms | parsed |

   Over the 3 ms p95 budget: many parts (worst: 499 parts with no text, 11.7 ms median, both
   passes walk them), header-heavy messages, and a slice with no text part (open question 3).
   Measured with `maxPartCount: 50` and `maxHeadersSize: 64 KB` (then reverted): every input
   above except the no-text base64 part drops to p95 0.11-2.04 ms (the parts and header cases
   throw early, 0.15-0.86 ms median); the no-text base64 part stays at 1.90 ms median, 3.33 ms
   p95. Proposal for the owner (open question 9): lower `maxPartCount` to 50 and
   `maxHeadersSize` to 64 KB, so such messages become `parse_failed` quickly and the browser
   parses them; together with open question 3 (skip the full pass when the first 64 KB has no
   text), which bounds the last case. A real message with more than 50 MIME parts in its first
   256 KB, or more than 64 KB of headers across its parts, would then have no search text or
   snippet.

3. **Export with an FTS5 table (Medium, docs).** Reproduced locally:
   `bun run wrangler d1 export melodymail --local` fails with "cannot export databases with
   Virtual Tables (fts5)"; `--table messages` exports. M7 constraint, recorded below.

### M7 constraint: backups and messages_fts

- A whole-database `wrangler d1 export` fails while `messages_fts` exists, so PLAN's periodic
  export to R2 must export table by table (`--table`), skipping `messages_fts`.
- The search text lives only in `messages_fts`. A restore rebuilds it: after importing the
  tables, set `status = 'stored'` on the restored `parsed` rows (and clear their parsed columns
  if wanted); the cron step re-enqueues them, 100 per run, and the consumer re-parses each from
  its R2 object. The restore procedure in M7 has to say this, and that it costs one queue round
  per message.
- D1 Time Travel (PLAN's 7-day restore) is not an export and is not affected.

### Not verified

- Real Email Routing delivery, `forward()` to a real verified destination (including the M2
  note about a destination verified in mixed case against the lowercase target), and what the
  sending server sees when `email()` throws.
- `wrangler deploy` creating the queue and the bucket (no real account used).
- Production `cpuTime` of `email()`, the consumer and the cron run.
- Queue retry timing and the 24-hour retention on the Free plan: tests call the consumer
  directly for retries; only the immediate delivery runs in workerd.
- `forward()` after a failed R2 write that read part of `message.raw` (the forward-instead
  path of ruling 1): the docs show a forward after a full read only.

### Owner rulings (2026-11-16, reply "同意" to the M3 open questions)

1. **Storage failure forwards instead** (was open question 1, `830f76d`). An R2 or D1 failure in
   `email()` for an address with targets (and no loop header) forwards to them, writes the
   audit row `mail_forwarded_unstored` (address id, counts, and the key of an R2 object already
   written, for the M7 sweep) and returns; nothing is stored, so nothing forwards twice. It
   throws, so the sender gets the bounce, when no forward goes out: no targets, the loop header,
   a forward-only address whose forwards all failed, or every fallback forward failing. Tests:
   R2 failure with targets; D1 insert failure with targets (orphan named); no fallback forward
   going out; no targets (R2 and D1); loop header; forward-only with all forwards failing.
   Ablation: 7 hunks; the "no targets" condition survived (the fallback already rethrows with
   no targets) and was removed; the rest red.
2. **Attempt counter** (was open question 2, `e594fad`, migration 0006 `attempts` default 0).
   The consumer increments it in its own write before reading R2 or parsing. A failing fifth
   try sets `parse_failed` and acks; a delivery past 5 sets `parse_failed` without parsing; the
   cron sets `parse_failed` on stuck rows that used 5 tries and re-enqueues only the rest.
   Tests: 5 failed tries end `parse_failed` with the raw object kept; a success on try 3 ends
   `parsed`; a killed fifth try gives up on the next delivery without reading R2; the cron skips
   `parse_failed` and used-up rows. Ablation: 5 hunks, all red. `db:migrate:local` applied 0006
   on the local database with rows; a second run reported nothing to apply.
3. **Second pass at 128 KB**: replaced by ruling 9 before it was built.
4. **Short search terms** (was open question 4, `30ea82b`). `buildSearch` in
   `worker/src/mail/search.ts`: terms of 3 or more characters form one `MATCH` of quoted
   phrases; shorter terms each add an escaped `LIKE` over subject, sender and body; every term
   must match; no route until M4. Tests: 1-, 2- and 3-or-more-character Chinese, Japanese and
   Latin terms; every term required; `%`, `_`, `"`, `\`, column filters, `OR`, `NEAR`, `*` and
   an unbalanced quote taken literally. Ablation: 9 hunks; the sender column first survived and
   got a test (`张三`); all red.
5. **Concurrent gate** (was open question 8, `a7a4f0b`). `scripts/check.ts` runs the seven
   steps at once with `Bun.spawn`, prints each step's output and exit code, exits 1 when any
   fails; CI still calls `bun run check`. A planted lint violation made it exit 1 naming `lint`.
   Slowest test package limit 9 s (owner approval); merge gate limit stays 10 s.
6. **Settled as recorded**: the 20 MiB raw message fixture (was question 5), the header-only
   loop guard (question 7), and the parse benchmark checked by hand and in review rather than in
   the merge gate (question 6).
7. **Parse only the first 64 KB** (was open question 9, option A; replaces ruling 3,
   `b44a34a`). One postal-mime pass over 64 KB (the R2 range read is 64 KB); at most 50 parts
   and 64 KB of headers, over either the message becomes `parse_failed`; the second pass, its
   tests and its benchmark case are gone. A message whose text starts after 64 KB is `parsed`
   with an empty snippet and no search text; `has_attachments` comes from what the slice shows.
   Tests: more than 50 parts and more than 64 KB of headers are refused (parse level) and end
   `parse_failed` (consumer level); text after 64 KB gives `parsed` with an empty snippet; the
   15 fixtures are unchanged. Ablation: 4 hunks, all red. Benchmark, 3 runs of 200 per input,
   CPU load 2-6%: worst p95 1.20-1.61 ms over 36 inputs (15 fixtures, the 20 MiB message, text
   after 64 KB, the 13 crafted MIME shapes, the 6 adversarial HTML bodies); all inputs together
   median 0.07 ms, p95 0.52-0.57 ms. Every input is gated.

Verified after the rulings: `bun run check` green at every commit (each checked with the rest of
the tree stashed); 206 worker tests. Merge gate (concurrent), 3 runs at `a7a4f0b`: 6.52, 7.27,
7.78 s wall, worker suite 5.48, 6.12, 6.62 s, CPU load 14%, 9%, 10%. Both under their limits
(10 s, 9 s).

### Re-review of 5b9e290 ("FIX FIRST")

1. **Superlinear HTML text building (Medium, reproduced).** `htmlToText` appended to one string
   and read its last character back per tag. `a007117` collects the text in an array joined
   once and keeps the length and the trailing-space state in variables; the output is byte for
   byte the same for every fixture, crafted message and adversarial body (snapshot compared
   before and after). `parseSlice` under Bun, 200 runs: `<b>x</b>` x 7500 (60 KB) median
   3.85 ms, p95 4.61 ms before (the bench exited 1), median 0.63-0.81 ms, p95 0.74-1.05 ms
   after; 60 KB of table cells median 2.84 ms, p95 3.44 ms before, median 0.52-0.64 ms, p95
   0.78-0.87 ms after. Both are gated bench inputs and unit tests. Benchmark, 3 runs at load
   1-10%: worst p95 1.23-1.35 ms over 38 inputs. Ablation: 4 hunks, 2 red; the text-end
   tracking and the length count survive because they only bound the work under the 16 K cap,
   and the 8 KB text is the same either way.
2. **PLAN said 256 KB (Low).** `docs/PLAN.md` sections 2 and 4 now say 64 KB.

### Open questions for the owner

None open from M3.

### Deferred

- R2 objects without a row (a failed D1 insert after the R2 write) stay until the M7 sweep.
- The Durable Object notification after a parse arrives with the mail UI (M4).
- `has_attachments` is decided from the first 64 KB, so an attachment part that starts later is
  seen only through a `multipart/mixed` top-level type (ruling 7).

## M4: web mailbox (done 2026-11-16)

Design: `docs/M4-mailbox.md`. Risk class High (sender-controlled HTML rendered in the owner's
origin, permanent delete, migration 0007). Merged as PR #4 (`1f713f5`) after review PASS on
`3314a5b`, both CI workflows green, and the owner's UI check.

### Owner rulings (2026-11-16)

- Browser-tier limit 21 s: approved.
- `GET /api/messages/:id` stays for the M6 REST API.
- The white mail background in dark mode stays (sender HTML is designed for white). A per-message
  dark-reading toggle is deferred to M4b, below.
- UI checked by the owner; merge approved.
- Bundle total limit raised from 610 kB to 770 kB (reply "同意并开始"); first paint (370 kB)
  stays the main gate. The postal-mime and DOMPurify chunks are the libraries themselves;
  smaller replacements would parse or sanitize less.

### Done

- `001ff64` migration `0007_mailbox_indexes.sql`: folder keyset indexes `(trashed, archived,
  received_at DESC, id DESC)` and `(starred, trashed, received_at DESC, id DESC)`, and a partial
  unread index (`WHERE read = 0`) for the counts. `IF NOT EXISTS`, additive.
- `9affb90` mailbox API (`worker/src/mail/routes.ts`): `GET /api/messages`, `PATCH
  /api/messages`, `GET|PATCH|DELETE /api/messages/:id`, `GET /api/messages/:id/thread`, `GET
  /api/messages/:id/raw`, `GET /api/search` (through a new `searchFilter`; `buildSearch` was removed
  in review fix 3), `GET /api/counts`. All guarded and in the route walk.
- `78821ec` `Hub` Durable Object (`worker/src/mail/hub.ts`, SQLite class in `wrangler.jsonc`
  migrations tag `v1`): hibernatable sockets tagged with the session id hash, `ping`/`pong`
  auto-response, `notify` after each parse in the consumer, `closeSessions` on logout, on
  "sign out other sessions" (`DELETE ... RETURNING id`) and on recovery. `GET /api/events` checks
  the session and that `Origin` equals the request's origin.
- `2b09d3a` reader core (`web/src/reader/`): postal-mime in a Web Worker, DOMPurify, sandboxed
  srcdoc frame with the CSP meta first, `cid:` to `data:` (2 MiB cap), remote images stripped and
  blocked until allowed, octet-stream downloads with a cleaned file name; browser security suite.
- `0e47732` screens: side navigation with counts (folders and one entry per address), search in
  the app bar, list with selection and bulk actions, infinite scroll, reader with thread,
  toolbar and attachments, side by side at 1280 px and wider, one pane below with the open message
  in the URL (`?m=`), live updates, shortcuts `j k Enter e # s u /`. Copy in zh-CN, en, ja-JP.
- `4d84c05` `scripts/seed-mail.ts`: posts every fixture to `wrangler dev`'s
  `/cdn-cgi/local/email` (Cloudflare docs "Test email routing locally", read 2026-11-16), so the
  real `email()`, R2, queue and consumer fill the local mailbox; README section "Mailbox".
- `3e3f559` end-to-end suite against `web/dist` with an in-memory API stand-in; CI workflow
  `.github/workflows/browser.yml`.

Usability references: Gmail's two-pane reading layout and shortcuts
(https://support.google.com/mail/answer/6594), Outlook's reading pane
(https://support.microsoft.com/office/use-and-configure-the-reading-pane-to-preview-messages-2fd687ed-7fc4-4ae3-8eab-9f9b8c6d53f0),
Fastmail's remote-images prompt. The shortcuts follow Gmail.

### Playwright under Bun

Works. `playwright` 1.65.0 (the library, not `@playwright/test`) is driven from `bun test`; it
launches the installed `chromium_headless_shell-1254`, which is why 1.65.0 is pinned (1.65.1
wants revision 1255, 1.64 wants 1248). `bunx --bun playwright install --dry-run
chromium-headless-shell` also runs under Bun. No Node fallback is used anywhere. The test runner
of `@playwright/test` was not tried.

### Rendering-security results (`bun run test:browser`, 32 tests, all green)

- Corpus, each through the real sanitizer and frame in Chromium: script tags (including a remote
  `SRC`), `onerror`/`onload`/`onmouseover`, `<meta http-equiv="refresh">`, `<base href>`, forms
  with inputs and `formaction`, `javascript:`/`data:text/html`/`vbscript:` and mixed-case
  `javascript:` links, SVG with script, `onload` and `foreignObject` iframe, `iframe`/`object`/
  `embed`/`video poster`/`link`, CSS `url()` (absolute and protocol-relative, in `<style>` and in
  `style=`), `@import`, remote `<img>`, 1x1 pixel, `srcset`, `background=`, `<picture><source>`.
  For each: the listed elements and attributes are gone, no `javascript:`/`vbscript:`/
  `data:text/html` survives, the frame has exactly `sandbox="allow-popups
  allow-popups-to-escape-sandbox"`, the srcdoc starts with the CSP meta, the referrer meta is
  present, no sender script posted a message, no popup opened and no remote request left the page.
- Links get `target="_blank" rel="noopener noreferrer"`; inline styles and `<style>` still apply.
- `cid:` image becomes `data:image/png` and loads in the sandbox (naturalWidth 1); a 2 MiB + 1
  byte inline part gets the placeholder; an unknown `cid:` keeps no source.
- HTML attachment: downloaded as `application/octet-stream` with the name
  `../../invoice<1>.html` cleaned to `_.._invoice_1_.html`; no popup, no navigation, no script.
- Each layer alone: with no layer the probes fire (two script messages, remote requests), which
  shows the checks can see a failure; the sandbox alone stops script; the CSP alone stops script
  and every remote load; the sanitizer alone stops script and remote images.
- End to end (built app): hostile message opens in the frame with the exact sandbox, CSP and
  `referrerpolicy`, the frame content renders, nothing remote is requested from the frame,
  opening marks it read, "Show remote images" then loads the pixel; the plain-text link opens a
  new tab without opener or referrer; the HTML attachment downloads without a popup; `j` then
  `Enter` opens, `s` stars, `e` archives and removes the row, `/` focuses search; bulk archive of
  two selected rows sends one `PATCH /api/messages`; 390 px has no sideways scroll and Back
  returns to the list; a Hub event puts the new message on top.

### Verified, with the command

- `bun run check` green at every commit; each commit was checked with the rest of the tree
  stashed (`git stash push -u -- <paths>`).
- `bun --bun vitest run` in `worker/`: 242 tests, 36 more than before M4 (`mailbox.spec.ts`,
  `hub.spec.ts`; the route walk lists the 10 new routes, each answering 401 without a session).
- `bun run test:browser`: 32 tests (23 security corpus, 3 file-name unit tests, 6 end to end),
  3 runs 15.62–15.92 s wall including the build, CPU load 0–3%.
- Merge gate `bun run check` at `a724ae4`, 3 runs: 6.80, 6.84, 6.90 s wall, CPU load 0–3% (limit
  10 s); worker suite 5.80 s (vitest Duration, last run; limit 9 s).
- Local `wrangler dev` (port 8787, started and stopped by this session): `bun
  scripts/seed-mail.ts` stored and parsed all 15 fixtures through the real queue (15 `parsed`
  rows); `db:migrate:local` then reported nothing to apply, and running `0007` again by hand
  succeeded on the database with rows.
- Screenshots, taken with Playwright against that `wrangler dev` and the seeded data (a session
  row written to the local D1, no Passkey): list, a message with an attachment and the HTML-only
  message, at 390, 1280 and 1920 px, light and dark, zh-CN, en and ja-JP (54 files, outside the
  repository). `scrollWidth` equalled the viewport width in all 18 combinations. Found and fixed
  from them: the bulk toolbar was cut off at 390 px (now icon buttons with tooltips), the date
  column took too much width, the reader padded twice in one-pane mode, and the sender repeated.

### Ablation

A script applies one mutation at a time and runs the touched suite (worker: `mailbox`, `hub`,
`authz`; web: the security corpus, or the end-to-end suite after a rebuild).

Worker, 55 hunks: every folder filter, the address filter, the keyset comparison, the id
tiebreak, the next-cursor rule, the limit, folder/cursor/address validation, boolean mapping, the
sender fallback, the bulk limit, id validation and dedupe, `COALESCE` per flag, the empty-change
refusal, both 404s, the thread trash split and order, each raw header, the streamed body, the
missing object, delete only from trash, the FTS delete, the R2 delete and its contained failure,
the audit row, 409 against 404, search without trash, the query length, the search cursor, both
count queries, the events origin and upgrade checks, the session header, the socket tag, the ping
auto-response, notify, the close code, both contained Hub failures, the Hub's own session check,
the consumer notify and the three session closes. First pass: 51 red, 4 survivors:

- the next-cursor rule (`>` against `>=`) and the Hub's refusal of an untagged upgrade: each got a
  test (a list that fills its last page exactly; a direct Hub fetch without the session header),
  both red when ablated;
- the bulk dedupe could not change a result (`IN (json_each)` is a set test) and was removed;
- `id DESC` in `ORDER BY` survives: the folder index already returns rows in `(received_at DESC,
  id DESC)` order, so no test sees the difference. Kept, because the keyset comparison depends on
  that order and a different query plan must not change it.

Web, 35 hunks (reader core against the security corpus and the file-name tests; app wiring
against the end-to-end suite after a rebuild): the sandbox value, the CSP `img-src`, the CSP meta,
the referrer meta, `FORBID_TAGS` as a whole and per tag (meta, base, link, video, iframe, form),
link `target` and `rel`, `cid:` to `data:`, the 2 MiB cap, the used Content-IDs, stripping and
flagging remote attributes, remote CSS in `style=` and in `<style>`, `FORCE_BODY`, the
octet-stream Blob, reserved characters and leading dots in file names; the frame's `sandbox` and
`referrerPolicy` attributes, plain-text link target, the remote-images switch, mark read on open,
removing a row that leaves the view, new mail on top, the `j` and `/` shortcuts, and the bulk
endpoint. First pass: 27 red, 7 survivors, 1 mutation that did not apply (fixed and run: red).
The style-attribute flag and both file-name rules got tests (`a724ae4`), now red. Four
survivors kept: `meta`, `base`, `link` and `iframe` in `FORBID_TAGS`. DOMPurify 3.4.18 already
drops these by default, so no test can tell; they stay so a change of DOMPurify defaults or
options cannot let them through.

Not ablated (no test reaches them): the download-progress state over 5 MiB, the error mapping in
`fetchRaw`, the socket backoff and the redirect to sign-in after close code 4001 or a refused
reconnect, infinite scroll, permanent delete from the reader UI (the route itself is covered by
the worker suite), expanding older thread messages, and revoking the object URL.

### Real Resend test (2026-11-16, owner and coordinator, local `wrangler dev`)

The owner put their own `RESEND_API_KEY` in `worker/.dev.vars` (never read by an agent) and sent
from a new address on their verified domain, without attachments.

- Three messages, to `delivered@resend.dev`, `bounced@resend.dev` and the owner's own mailbox
  (Send clicked twice quickly on the third). Local D1 afterwards: three outbound rows, all `sent`,
  each with a `resend_id`, `maybe_accepted = 0`; the double click made one row and one email.
- The owner's mailbox received the message; the owner reported it rendered correctly.
- Quota after the third send: `daily_used = 2`, `monthly_used = 3`. The owner's panel showed
  "Today 2". The headers most likely carry the count **before** the request (an earlier send this
  month explains the monthly 3). Not confirmed against Resend's dashboard; recorded as a deferred
  item, the display may read one low.
- **Message-ID:** Resend sends through Amazon SES, and the delivered Message-ID is SES's own
  (`<…-000000@ap-northeast-1.amazonses.com>`), unrelated to the Resend id. A probe that set a
  custom `Message-ID` header (a temporary local edit, reverted, never committed) was **not kept**:
  the delivered header was SES's again. So replies to a message started in MelodyMail cannot be
  threaded by our own Message-ID (open question 3 answered: known limitation, deferred).
- Not exercised: the webhook (cannot reach localhost), attachments (Resend cannot fetch from
  localhost), bounce status (`bounced@resend.dev` shows `sent` locally; the bounce is visible only
  in Resend's dashboard).

### Deviations from the design (decisions taken, open to the owner)

1. The frame has a fixed height (`70dvh`) and scrolls inside. The parent cannot measure an
   opaque-origin document and `allow-same-origin` is not added (the design's fallback).
2. "Show remote images" also loads CSS background images: the CSP governs both through
   `img-src`. Only `https:` is allowed after the switch. It applies to the open message only.
3. The list shows one row per message, not one per conversation; toolbar actions act on the open
   message, not the whole thread.
4. An address entry shows that address's Inbox; its count is the unread Inbox mail of it.
5. The thread view leaves trashed messages out unless the opened message is in Trash, where it
   shows only the trashed ones. Search leaves Trash out and pages newest first (rank order cannot
   be keyset-paged).
6. The `table-inbox` template needs a StyleX compiler, which this project does not have; the
   screens follow its structure (table with selection and row-status plugins, reading pane in
   the Layout end slot) without its StyleX parts and without the resize handle.
7. The browser suite is not in `bun run check` (16 s against the 10 s gate); it runs in its own
   workflow on pull requests touching `web/` and nightly on main. REQUIREMENTS now has a
   scheduled tier and an end-to-end wall time (limit 21 s, baseline 17.4 s after the review fixes).
8. Screenshots were taken with Playwright, not with the owner-facing browser tools; the
   orchestrator should show them to the owner (or retake them) before review.

### Open questions for the owner

1. Bundle total is 643.0 kB gzip (642.5 kB before the font fix) against the 610 kB limit (568.4 kB before M4). The parse worker
   (postal-mime, 30.6 kB) and the reader chunk (DOMPurify and the reader, 22.1 kB) load only when
   a message is opened. Options: count lazy reading chunks apart from the total, raise the limit,
   or cut elsewhere (the M1 analysis lists Astryx components and the router). First paint is
   314.6 kB (limit 370 kB) and holds neither library. The limit stays as it is (coordinator, review
   of 5d11b90).
2. (Resolved by review fix 6, `ee93a79`: Figtree is self-hosted.)
3. (Resolved by M4b, `815221c`: a hidden page reads `GET /api/messages/:id` for its
   notification; the REQUIREMENTS exception row is gone.)

### Deferred

- Dark-reading toggle for HTML mail: invert one message on request, images inverted back; the
  default stays white. Source: owner question 2026-11-16; waits for M4b.
- Flag changes are not pushed to other open tabs (only new mail is); a tab refetches on its next
  action or event. Source: this build; waits because the design sends only new-mail events.
- A socket whose session expires on its own (30 days, or 7 idle) stays open until the page
  reloads; its next API call answers 401 and goes to sign-in. Only logout, revoke and recovery
  close sockets.
- Permanent delete removes the FTS row by `message_id`, an UNINDEXED column, so it scans
  `messages_fts`. Storing the FTS rowid on the message would make it a key lookup (M3 schema).
- The `/` shortcut focuses the search field in the app bar; at phone width that field is inside
  the navigation drawer and is not focused.

### Not verified

- Durable Object hibernation billing, real WebSocket behaviour behind Cloudflare, and real mail
  arriving (need a deploy).
- The `browser` workflow has not run in CI (nothing was pushed); `playwright install --with-deps`
  under Bun on Linux is untested.
- Firefox and Safari rendering of the sandboxed frame; only Chromium was driven.
- A walkthrough with a real Passkey session in a real browser; the screenshots used a session row
  written to the local D1.
- WCAG contrast of the new screens was not measured.

### Review of 5d11b90 ("FIX FIRST")

1. **SVG links navigated the mail frame (Medium, reproduced)** — `37c8854`. The hook matched
   `tagName === "A"`; an SVG `<a>` reports lowercase, so `<svg><a href>` kept no target and a
   click loaded the sender's page inside the reader frame, where the frame CSP does not apply.
   Now matched by `localName` (`a`, `area`, and `img` for `cid:`). New corpus cases click an SVG
   link with `href` and with `xlink:href`: before the fix both failed (no `target`/`rel`);
   after, both have `_blank`/`noopener noreferrer`, the click opens a popup and the frame stays at
   `about:srcdoc`. The reviewer's `attack2.test.ts` now shows the frame still at `about:srcdoc`;
   `attack.test.ts` (41 vectors) shows nothing remote with all layers on. Its "sanitizer-only"
   leaks are CSS and SVG `<image>`/`feImage` loads, which the CSP blocks by design. Found with
   it: a relative link (`/api/...`) resolved against the app origin (srcdoc inherits the parent
   URL) and opened an app page in a new tab; links now keep only `http`, `https`, `mailto` and
   `tel`, asserted in the links test. Ablation: back to `tagName` turns both SVG cases red;
   dropping the scheme check turns the links test red.
2. **MailboxPage.tsx 481 lines** — `3d0250a`: split into `useMessageList`, `mailbox/actions.ts`,
   `BulkBar` and `ListBody`; the page is 256 lines, every web file is under 314. End-to-end
   suite unchanged and green.
3. **Dead search builder** — `7e0ca21`: `buildSearch`, `SearchQuery`, `SEARCH_LIMIT` and the
   rank flag are gone; the M3 search tests run `searchFilter` against `messages_fts` with every
   case kept (1/2/3+-character CJK and Latin, every term required, injection inputs literal).
4. **Sender repeated in the reader** — `d898cd5`: the thread line shows the display name with the
   address beside it; the header keeps tag, recipients and date. Re-shot (below).
5. **Vite proxy without WebSocket** — `ebd0012`: `/api` proxy entry now has `ws: true` (Vite
   `server.proxy` passes upgrades only with it; checked by reading the docs, not run); README
   local-run section updated. Still unverified: the app under Vite against the Worker's
   same-origin checks.
6. **Figtree from Google** — `ee93a79`: `@fontsource/figtree` 5.3.0 (OFL-1.1), weights 400–700,
   latin and latin-ext, built into `web/dist`; a Vite alias points the generated
   `astryx-themes.ts` import of the theme's `fonts.css` at `web/src/fonts.css`. No
   `fonts.googleapis.com`/`fonts.gstatic.com` reference is left in `web/dist` (grep). New
   end-to-end test: loading the app makes no third-party request and Figtree loads from
   `/assets/`; with the alias removed it and the hostile-frame test turn red.

Numbers after the fixes (`3d0250a`, vite build, gzip -6): first paint 314.6 kB (limit 370),
entry 15.6 kB, total JS + CSS 643.0 kB (limit 610, unchanged, open question 1). Font files, not
counted above: latin woff2 for the four weights 45.7 kB, all 16 woff2 70.5 kB (woff fallbacks
93.8 kB, fetched only by browsers without woff2).

Verified: `bun run check` green at every commit; 3 runs at `3d0250a`: 6.89, 7.21, 6.72 s wall,
worker suite 5.79, 6.09, 5.66 s, 242 tests, CPU load 0–3%. `bun run test:browser`: 35 tests, 3
runs 16.81–17.62 s, CPU load 1–5%. Screenshots re-taken (all 54, Playwright against a local
`wrangler dev` started and stopped by this session; `scrollWidth` equal to the viewport in all
18 combinations); zh-CN light and dark at 1280 px checked by eye: one sender line, Figtree
rendering.


### Re-review of e97407d ("FIX FIRST", two items)

1. **Scheme-relative links (Medium)** — `817b5f2`. `LINK_SCHEME` accepted `https:/api/x`,
   `http:api` and `http:\evil.example/h`, which resolve against the srcdoc base (the app's page).
   An http(s) link now needs `//` after the scheme: `/^\s*(https?:\/\/|mailto:|tel:)/i`. New
   corpus test with those three forms and `HTTPS:/x`, each as an HTML `href` and an SVG
   `xlink:href`: red before (the first form survived), green after. The reviewer's
   `bypass.test.ts` (20 forms, HTML and SVG each) against the fix: only absolute
   `https://`/`HTTPS://`, a leading-space and an entity-encoded `https://` link, `mailto:` and
   `tel:` keep their href; scheme-relative, backslash, protocol-relative, relative, query, hash,
   `blob:`, `data:`, `javascript:` and tab, newline or control characters inside the scheme lose
   it; the `http:/api/...` click opens no popup.
2. **`senderAddress` regex (Low)** — `a680ce5`. `>s*$` became `>\s*$`; `web/test/sender.test.ts`
   covers trailing whitespace (red with the old pattern, green now).

Verified: `bun run check` green at both commits; `bun run test:browser` 38 tests green.

## M4b: PWA, push notifications and dark reading (done 2026-11-16, PR #5, merge `15054c9`)

Design: `docs/M4b-pwa.md`. Risk class High (a service worker controlling the origin, the VAPID
private key, a table linking sessions to push endpoints, Worker requests to push services).
Branch `m4b-pwa`, not pushed.

### Library choices (checked 2026-11-16)

Web Push (Worker side), candidates from the design:

| Package | Last release | License | Dependencies | Tests | Open issues | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| `@mmmike/web-push` 1.5.0 | 2026-10-23 | MIT | none | RFC 8291 Appendix A vector pinned byte for byte; CI on Node, Bun, Deno, Workers, Chrome, Firefox; 100% coverage badge | 0 | **chosen** |
| `@pushforge/builder` 2.0.5 | 2026-04-23 | MIT | none | unit and push integration tests | 1 open PR fixing a base64 fallback and `Math.random()` record padding | older, open hardening fix |
| `@block65/webcrypto-web-push` 2.0.0 | 2026-09-03 | MIT (package.json; the repository has no license file GitHub detects) | `uint8array-extras` | RFC 8291 vectors, snapshots | 1 (dependabot) | not zero-dependency |
| `@portable/web-push` 0.1.0 | 2026-10-27 (first release that day) | MIT | 4 `@portable/*` packages | monorepo | 11 (repository) | too new, Node 24 engines |

Reason: no dependencies, Web Crypto and `fetch` only (no `nodejs_compat` needed, though the
Worker has it for other reasons), the RFC test vector in its own suite, and a Workers CI job.
Risk: a single maintainer with few users; our own round-trip test (below) decrypts its output
with RFC 8291 code written from the RFC, so a regression in the library turns our suite red.
Its own endpoint allowlist (`isPushServiceEndpoint`) differs from the design's (it requires a
subdomain for Mozilla); the Worker uses its own allowlist from the design instead.

PWA: `vite-plugin-pwa` 2.0.0 (2026-10-03, MIT, peer `vite` ^8, the only major that supports Vite
8), `workbox-precaching`/`workbox-routing`/`workbox-window`/`workbox-build` 7.4.1 (2026-05-04,
MIT, its peer range), `@vite-pwa/assets-generator` 2.0.0 (2026-09-12, MIT, sharp 0.35; the
prebuilt `@img/sharp-win32-x64` needed no install script). All pinned exactly.

### Done

- `b8b03be` migration `0008_push_subscriptions.sql` (drizzle-kit, `IF NOT EXISTS`): `id`,
  `session_id` → `sessions.id` `ON DELETE CASCADE`, unique `endpoint`, `p256dh`, `auth`,
  `created_at`. `db:migrate:local` applied it to the local D1 holding 15 messages and 6
  sessions; a second run reported nothing to apply, and running the file again by hand succeeded.
- `884e0d6` push routes (`worker/src/push/`): `GET /api/push/key` (404 `push_not_configured`
  without VAPID), `PUT|DELETE /api/push/subscription`, `POST /api/push/test` (rate limited per
  session by the new `PUSH_LIMITER`, 5 per 60 s). Endpoint allowlist from the design, plus no
  userinfo and no explicit port; key lengths checked; one subscription per session; 10 kept.
  The Hub's `notify` now returns a promise and pushes when it reached no socket; sending joins on
  live sessions, deletes on 404/410, logs only the subscription id and status, TTL 24 h,
  urgency `normal`, 10 per send. All four routes are in the authz route walk.
- `f6636bc` `bun run vapid` (`worker/scripts/vapid.ts`), `worker/.dev.vars.example`, README
  "Notifications".
- `e4d4eb8` `ReaderToolbar.tsx` split out of `Reader.tsx` (288 → 203 lines), no behaviour change.
- `390377c` dark reading: `DARK_READING_STYLE` appended to the srcdoc on request, toggle
  (Astryx `ToggleButton`, `aria-pressed`) in the reader toolbar, dark theme and HTML body only,
  per message, not remembered.
- `2eceafa` the API stand-in of the end-to-end suite moved to `web/test/stub-app.ts`.
- `7afda7a` PWA: manifest, icons from `web/public/logo.svg` (`bun run --cwd web icons`), service
  worker `web/src/sw.ts` (injectManifest; precache, `NavigationRoute` with
  `denylist: [/^\/api\//]`, `SKIP_WAITING`, push, notificationclick, pushsubscriptionchange),
  registration after `load` from `src/pwa/register.ts`, update banner, offline state.
- `815221c` Settings > Notifications (`/settings/notifications`), page-side notification while
  hidden, error copy for `not_subscribed`, `push_failed`, `invalid_subscription`.
- `a90b6b7`, `c0abeaf` and the commit after them: tests added after ablation (below).

Usability references: Gmail desktop notifications
(https://support.google.com/mail/answer/1075549): off until turned on, the browser prompt only
after that click, one switch per device; GitHub Settings > Notifications as its own page.

### Proof

Worker (`bun --bun vitest run`, 287 tests, 45 more than before M4b, in `push.spec.ts` and
`push-hub.spec.ts`; `fetch` stubbed in every test, no request reaches a push service):

- every push route answers 401 without a session (route walk);
- allowlist: accepts the four hosts; refuses `http:`, other hosts, `fcm.googleapis.com@evil`,
  userinfo, a port, lookalike suffixes, the bare `push.apple.com`, IPv4 and IPv6 literals,
  `ftp:`, a non-URL and a 2 KB endpoint; key checks (64/66-byte and compressed points, standard
  padded base64, 15/17-byte auth, missing keys, non-object body);
- upsert by endpoint, one per session, endpoint moved between sessions, 10 kept, DELETE removes
  only this session's row;
- cascade: sign-out, "sign out other sessions", recovery and the expiry sweep each remove the
  session's subscription;
- Hub: pushes when no socket is open (payload decrypted: id, sender name, subject, address, no
  body text), address fallback, null subject, subject cut at 200 code points, nothing while a
  socket is open, nothing to an expired or idle session, at most the 10 newest per send, 410
  deletes, a 500 or a network error and a D1 failure never fail the parse, no endpoint in logs;
- `POST /api/push/test`: `Content-Encoding: aes128gcm`, `TTL: 86400`, `Urgency: normal`, a VAPID
  header whose ES256 JWT verifies against the public key (`aud` the push origin, `sub` the
  configured origin, `exp` in the future), and the body decrypts with the browser's private key
  (RFC 8291 code in `worker/test/push-helpers.ts`, written from the RFC, not from the library);
  404 without a subscription, 410 → 404 and row deleted, 500 → 502 without detail, 429 from the
  limiter, 404 without VAPID.

Browser tier (`bun run test:browser`, 57 tests, 19 more than before M4b):

- `notification.test.ts` (unit): payload to notification options (title, body with the address
  line, tag `message:<id>`, URL `/?m=<id>`), localized fallbacks, the test message, junk payloads;
  click target stays a same-origin path.
- `reader.test.ts`: the whole hostile corpus with dark reading on (no script, no remote
  request, no popup, sandbox and the CSP first unchanged, the style present); computed filters
  (root inverted, `<img>` and `url()` backgrounds inverted back, text not).
- `mailbox.test.ts`: toggle absent in the light theme and for a plain-text message; on, the
  srcdoc gains the filter after an unchanged CSP prefix, sandbox and `referrerpolicy` unchanged,
  nothing remote requested; combines with "Show remote images".
- `pwa.test.ts` (persistent context, service workers allowed): manifest fields and icons,
  `Page.getInstallabilityErrors` empty; the worker controls the page and after browsing Cache
  Storage holds `index.html` and the manifest but no `/api` URL; a navigation to `/api/counts`
  gets JSON; offline reload shows the shell, the offline banner and the list's offline state,
  no error boundary, and recovers when the network returns; a new `sw.js` makes the update banner
  appear and Reload moves the page onto the new worker; Settings > Notifications: not set up,
  subscribe on click (PUT body), test send, unsubscribe (DELETE), blocked; a hidden page with
  push on shows the notification itself (exact title and options), a visible page or push off
  shows none. Chromium's `PushManager` is replaced in these pages: the real one would register
  with Google's push service.

### Ablation

A script applies one mutation at a time and runs the touched suite (worker: `push`, `push-hub`,
`hub`, `authz`; web: the notification unit tests, the reader security suite, or the mailbox and
PWA suites after a rebuild).

Worker, 34 hunks: every allowlist condition (https, userinfo, port, exact hosts, suffixes,
length), the key checks (base64url form, point length, uncompressed point, auth length), the key
route's 404, one subscription per session, the endpoint moving sessions, the cap of 10 on PUT,
DELETE scoped to the session, the test route's limiter, not-configured, not-subscribed, gone and
failed answers, the VAPID subject requirement, TTL, urgency, delete on gone, the logged status,
both live-session conditions, the per-send limit, the subject cut, the display name, the address
in the payload, pushing only without sockets, and the contained push failure. 32 red, 2
survivors. The base64url form got a test (`a90b6b7`), now red. TTL survives: the library's default
is also 86400 s; the option stays so the design's value does not depend on a library default. The
per-send limit was tested before this run (`a90b6b7`); the allowlist's suffix length check could
not change a result and was removed in the same commit.

Web, 42 hunks: the dark-reading style (page, images, `url()` backgrounds, only on request), the
toggle's dark-theme and HTML-only conditions, the frame flag, the per-thread reset; the worker's
`/api` denylist, `SKIP_WAITING`, the shell fallback, registration after load, the update prompt;
the network store's probe, the API failure and answer reports and the offline event; the offline
route guard, the shell reload on recovery, the list's offline state, both banners; the
notification tag, URL, both fallbacks, the address line, the test message, both click-target
checks; the push page's not-configured, blocked, PUT, DELETE and key-mismatch paths; the
hidden-page visibility and push-on checks and the call on each event. 38 red, 4 survivors:

- the stale-key unsubscribe got a test (`pwa.test.ts`), now red;
- the per-thread reset of the dark set could never run (MailboxPage keys the reader by message
  id, so it remounts) and was removed; a test now reopens a message and expects dark reading off;
- the API answer report (`reportNetwork(true)` in `api()`) and the `offline` event survive: the
  2-second probe and the failing API call reach the same state, only later. They stay because
  they make the change immediate.

Not ablated (no test reaches them): the sign-in pages' banners (the stand-in is always signed
in), `pushsubscriptionchange`, `notificationclick` focusing or opening a window, the push event
handler itself (its logic is `notificationFor`, unit-tested), the iOS detection, and the
language choice of the worker's fallback copy.

### Numbers

- `bun run check`: green at every commit, 7.5–8.1 s wall in this session (limit 10 s).
- Bundle (vite build, gzip -6, the same script for both sides): first paint 319.0 kB (314.6
  before, limit 370), entry 16.2 kB (15.6), total 660.0 kB (643.1, limit 770). Service worker
  11.5 kB gzip, 33.0 kB raw, recorded apart. Precache: 130 entries, 2.1 MB.
- `bun run test:browser`: 57 tests, green; timing under "Open questions", 1.

### Deviations from the design (decisions taken, open to the owner)

1. **`VAPID_SUBJECT` setting.** The design asks for the app's own origin as the VAPID subject;
   the queue consumer and the Hub have no request to read it from, so it is a third setting
   (`wrangler secret put VAPID_SUBJECT`). Push stays off while any of the three is unset.
2. **Notifications is its own page** (`/settings/notifications`, in the Manage navigation)
   instead of a section on an existing page: each settings page is about one subject (GitHub has
   the same split). At 1280 and 1920 px the page is one section tall, like Security.
3. **Notification body** is the subject and, on a second line, the address the mail arrived at,
   so the payload's address field is visible. The title is the sender.
4. **Dark reading selectors**: `<picture>` is not listed (its `<img>` matches already; a second
   filter would invert it again) and `<video>` cannot reach the frame. "Elements with a
   background image" means an inline `style` with `url(` or a `background` attribute; a CSS
   gradient or a background set in `<style>` stays inverted, like text colours.
5. **Offline probe.** Besides the `online` event and the next API answer, the app asks
   `/api/health` every 2 seconds while it believes it is offline: the `online` event does not
   fire when the network is up but the Worker cannot be reached, and in Chromium it did not fire
   after a reload made while offline. `/api/health` now has a frontend caller.
6. **Offline route guards.** When `/api/auth/state` gets no answer, the guards let the cached
   page open (the shell, or the sign-in page) instead of failing; recovery runs the guards again.
   The shell shows no data without the API.
7. **Banner placement**: the AppShell banner slot (above the app bar) in the signed-in app, above
   the card on the sign-in pages; offline and update share these places.
8. **One subscription per session.** A new endpoint on the same session replaces the old row, so
   DELETE "the current session's subscription" is unambiguous.

### Owner rulings (2026-11-16, reply "1. 拆出去 2. 可以 3. 可以。推送测试看看")

1. The PWA suite is split out: `bun run test:pwa`, `.github/workflows/pwa.yml` (nightly, by hand,
   and on pull requests that touch the service worker or its build). Its limit is 15 s (baseline
   12.3 s plus 20%).
2. Notification content stays as built: sender, subject and arrival address, no body.
3. The icon is approved.
4. A real push test is allowed: from local `wrangler dev` to the owner's own browser through its
   push service.

### Open questions for the owner

1. **Browser-tier limit after the split.** `bun run test:browser` (47 tests) measures 21.44,
   21.59 and 22.30 s against 21 s. Main before M4b measured 19.9 s on the same host the same day,
   so the host is slower than at the 17.4 s baseline, and the new dark-reading tests add about 2 s.
   Proposed: 26 s (21.8 s plus 20%). **Ruled 2026-11-16 ("改"): 26 s.**

### Deferred

- `reader.test.ts` is 451 lines (415 before M4b), over the 314-line pass bar; the corpus could
  move to its own data file. Source: this build; it waits because it is a test-only refactor.

### Not verified

- Delivery through real push services (FCM, Mozilla, Apple, WNS); `pushsubscriptionchange`; a
  real `notificationclick` focusing a window; iOS Home Screen push; install on Firefox and
  Safari; Hub CPU time per push in production.
- Running under `wrangler dev`: the routes ran in workerd through the vitest pool against D1;
  no VAPID keys were put in the local `.dev.vars`.
- The sign-in pages' offline banner (no screenshot and no test; the stand-in is always signed in).
- WCAG contrast of the new banners and page was not measured.

### Screenshots

144 PNG files in the session scratchpad, folder `shots-m4b` (outside the repository): Settings >
Notifications not set up, off, on, blocked and unsupported (iPhone user agent), offline, and the
update banner, at 390, 1280 and 1920 px, light and dark, zh-CN, en and ja-JP; dark reading off
and on for an HTML newsletter (dark theme only, so 18 of them). `scrollWidth` equalled the
viewport width in all 144. Taken with Playwright against `web/dist` and the in-memory API
stand-in, not `wrangler dev`. The update banner also shows in the dark-reading shots (one
context per combination).

### Review of c0abeaf ("FIX FIRST")

Signing (1Password) was locked during these fixes; each is in the working tree with its commit
message in the session scratchpad; commit order `msgF.txt`, `msgH.txt`, `msgI.txt`,
`msgJ.txt`, then `msgG.txt` (this file). Bundle after the fixes: first paint 319.0 kB, total
660.1 kB, service worker 11.6 kB gzip.

1. **A kept browser subscription lost its row (High, reproduced).** The cascade deletes the row
   on sign-out, recovery, revoke or expiry, while the browser keeps its `PushSubscription`, so
   Settings > Notifications read "on" and nothing was pushed. `resyncSubscription()` in
   `web/src/pwa/push.ts` now PUTs the subscription again each time the signed-in shell mounts
   (`MailboxProvider`, a lazy chunk, not first paint): once per page load and once per sign-in in
   the same page, only with permission granted and only for a subscription made with the
   current key. New tests: the PWA suite opens the app with a kept subscription and expects one
   PUT for the current key and none for a stale one (red with the call removed, green with it);
   `push.spec.ts` signs out and in, PUTs again and expects the test send to be delivered (the
   server half the client relies on; it passes before and after, since the fix is on the client).
2. **One open page silenced every device (Medium, reproduced).** The Hub pushed only when it
   reached no socket at all. `notify` now collects the session tags of the sockets it reached
   and `pushNewMail` skips only those sessions (`p.session_id NOT IN json_each(?)`); a session
   with an open page still notifies itself while hidden. New tests: a subscribed phone gets the
   push while another session's page is open; a page of a session that expired on its own no
   longer blocks the push (both red before, green after); the same-session case still sends
   nothing. README "Notifications" now says "each device that has no MelodyMail page open"; the
   settings copy ("while MelodyMail is closed", on this device) already matched.
3. **Click target escaped the origin (Low, reproduced).** `"/\t/evil.example"` passed the prefix
   checks and `openWindow()` resolved it to `https://evil.example/`. `clickTarget(data, origin)`
   now resolves with `new URL(url, origin)` and keeps only a same-origin path, search and hash;
   the worker passes `self.location.origin`. The unit test adds `/\t/evil.example`,
   `/\evil.example` and `\evil.example` (red before, green after).

### Re-review of the fixes ("PASS", three Lows, all fixed)

1. **Click target (Low).** `"/.//evil.example"` and `https://<origin>//evil.example/x` normalized
   to the path `//evil.example`, which `openWindow()` would resolve against another host.
   `clickTarget` now returns the absolute `href` on the origin (or `<origin>/`). The unit test
   resolves each result against a foreign base and asserts the app's origin (red with the old
   path-only return).
2. **Design text (Low).** `docs/M4b-pwa.md`, "Sending", now states the per-session rule and the
   resync on shell mount.
3. **README (Low).** Sign-out ends a device's notifications until it signs in again.

Hypothesis left for a real device: a phone that suspends the page without closing its socket
counts as "page open" until the runtime notices, so it gets no push in that window.

### Real push test (2026-11-16, owner's Chrome Dev on Windows, local `wrangler dev`)

Allowed by the owner. Local VAPID keys in `worker/.dev.vars` (not committed).

1. Turning push on failed: `PUT /api/push/subscription` answered 400. A new log line
   `push_subscription_rejected` (host only) showed `jmt17.google.com`, the push service of Chrome's
   Dev and Canary channels and other non-stable Chromium builds (Chromium
   `push_messaging_constants.cc`). It was added to the allowlist; the accept test turned red
   without it and green with it.
2. Settings > "Send test notification": delivered.
3. All app tabs closed, one mail posted to `/cdn-cgi/local/email`: the consumer parsed it, the Hub
   pushed, the notification arrived after a delay (urgency `normal`; the push service decides
   timing), and clicking it opened the message.

Still unverified: Firefox, Safari and iOS delivery; stable Chrome's `fcm.googleapis.com` path
(covered only by stubbed tests).

## M5: sending through Resend (done 2026-11-16, PR #6, merge `f1a2bf9`)

Design: `docs/M5-sending.md`. Risk class High (mail to the outside world under the owner's
domains, two public endpoints, three secrets, migration 0009). Waits for the independent review
the risk class asks for, the owner's manual Resend test and the owner's look at the screenshots.

### Owner rulings (2026-11-16)

1. **Body editor: Markdown.** A plain text area; the browser renders it with a maintained library;
   raw HTML in the source is not rendered; DOMPurify before sending; links keep only http(s) and
   mailto; `text` = the Markdown source, `html` = the sanitized rendering in a minimal inline-styled
   document without remote resources; a Write / Preview toggle that previews in the sandboxed mail
   frame; replies quote with `> `; the library only in the compose chunk; first paint must not
   grow; drafts and the sent copy keep the Markdown source (and the sent copy the HTML).
2. **Real Resend test allowed.** The owner puts `RESEND_API_KEY` into `worker/.dev.vars`; the
   coordinator runs the manual test with the owner. The app works with only that key set:
   attachments say they are off without `UPLOAD_URL_KEY`, the webhook answers 404 without
   `RESEND_WEBHOOK_SECRET`. No real mail was sent in this build and `worker/.dev.vars` was not read.
3. **Open and click tracking stays off.** No tracking option is sent; Resend sets tracking per
   domain, so README "Sending" tells the owner to leave it off there.

Rulings on the review of `c1a3ebf` (2026-11-16):

4. **Signed attachment URLs.** `exp` is computed once when the sent copy is prepared, stored in
   it and signed from on every attempt, so a retry is byte-identical; the TTL is 24 hours, as long
   as Resend keeps an idempotency key. Resend's 409 `invalid_idempotent_request` and
   `concurrent_idempotent_requests` must not land as a retryable `failed`.
5. **Resend-reported delivery failure** (`email.failed`): final, no Retry, kept apart from a local
   send failure; the reader says Resend reported it and that the owner forwards the message or
   writes a new one; `claimRetry` refuses it server-side.
6. **Rejected send, then corrected.** After `send_rejected` the compose session gets a new key, so
   the corrected message is a new send and autosave keeps working; a draft save answers
   `already_sent` only for a message at `sent` or later. Network errors, timeouts and 5xx keep
   the key.
7. **First paint** goes back to about 319 kB through a chunk rule in `web/vite.config.ts`; the
   compose chunk stays separate with marked only in it.
8. **Browser tests:** the compose and Markdown suites move to `bun run test:send` with their own
   workflow, limit 14 s; `test:browser` comes back under 26 s.

Rulings on the re-review and the open questions (2026-11-16):

9. **Retry after 24 h (open question 4).** Narrowed by ruling 13. Re-sign with a fresh expiry only when the stored `exp`
   has passed, and write it back to the R2 sent copy so later retries stay byte-identical; safe
   because Resend's idempotency window has closed by then.
10. **A row stuck at `sending` (open question 5).** Its window part is replaced by ruling 13. The reader offers Retry when the row is older
    than 60 s and younger than 24 h, where Resend dedupes; past 24 h it shows "status unknown,
    check Resend" without Retry. `claimRetry` enforces the same window.
11. **The rejected row in Sent (open question 6)** stays as a final record: no Retry, no
    attachment downloads; `claimRetry` refuses it.
12. **REQUIREMENTS "Frontend entry chunk"** is redefined as the entry plus its statically
    preloaded JS, gzip, limit 270 kB.

### Library choices (checked 2026-11-16)

| Package | Release | License | Dependencies | Verdict |
| --- | --- | --- | --- | --- |
| `resend` 6.38.1 | 2026-11-13 | MIT | `postal-mime` 2.7.6, `standardwebhooks` 1.1.1 | **chosen** for the send call |
| `standardwebhooks` 1.1.1 | 2026-08-28 | MIT | `@stablelib/base64`, `fast-sha256` | **chosen** for the webhook signature |
| `svix` 2.10.0 | 2026-11-09 | MIT | `standardwebhooks`; 1.68 MB unpacked (the whole Svix API client) | not needed: it verifies through `standardwebhooks` |
| `marked` 18.2.0 | 2026-11-09 | MIT | none; GFM built in | **chosen** for Markdown |
| `markdown-it` 15.0.3 | 2026-10-16 | MIT | 6 (`linkify-it`, `entities`, `mdurl`, ...) | larger, more dependencies |
| `micromark` 4.0.3 (+ `micromark-extension-gfm`) | 2026-09-26 | MIT | 18 for the core alone | most CommonMark-exact, many small packages |

Resend SDK: one `fetch` per send and no retry of its own; `emails.send(payload, { idempotencyKey })`
sets `Idempotency-Key`; every answer returns the response headers, so the quota headers are read
on success and on error. It reads `process.env` only for an unset key, `RESEND_BASE_URL`,
`RESEND_USER_AGENT` and `RESEND_DEBUG`. The Worker passes the key and `baseUrl` (new var
`RESEND_API_URL`) and never sets `RESEND_DEBUG`, which would make the SDK log upstream error
text. The SDK's error `message` is upstream text and is never returned or logged.

workerd without `nodejs_compat`: a probe Worker importing `resend` and `standardwebhooks`, with a
config that has no compatibility flags, built with `wrangler deploy --dry-run` (200 KiB, gzip
42 KiB) and ran under local `wrangler dev`. `emails.send` against an unreachable base URL returned
the SDK's network error, and `Webhook.sign` reproduced Svix's published test vector
(`v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=`). The probe was removed afterwards.

Worker bundle (`wrangler deploy --dry-run`, gzip -6): 1074 KB raw / 220.0 kB gzip before, 1309 KB
/ 270.3 kB after (wrangler reports 264.8 KiB). The SDK brings its own `postal-mime` 2.7.6 beside
the Worker's 4.2.1. Workers Free allows 3 MB compressed.

Markdown: `marked` has no dependencies and GFM (tables, strikethrough, autolinks, task lists) in
its core. It is not exactly CommonMark in every corner case, which does not matter for mail the
owner writes. Renderer overrides: raw HTML escaped, images as their alt text, task boxes as ☑/☐.
DOMPurify (already in the project) runs as its own instance with a fixed tag list.

### Done

- `031cfc5` migration `0009_sending.sql` (drizzle-kit; every CREATE with `IF NOT EXISTS`):
  `messages` gains `bcc_hdr`, `resend_id` (unique), `idempotency_key` (unique), `error`, and an
  index `(direction, trashed, received_at DESC, id DESC)` for Sent; tables `drafts`, `uploads`,
  `webhook_events`, `send_quota`. `db:migrate:local` applied it to the local D1 holding 16
  messages; a second run reported nothing to apply. The four `ALTER TABLE ... ADD` statements
  cannot run twice by hand (as with 0006); wrangler's migration table prevents a second run.
- `df665b4` Worker (`worker/src/send/`): `POST /api/messages/send`, `GET /api/send/from`,
  `GET /api/send/quota`, drafts CRUD, `PUT|GET|DELETE /api/uploads[/:id]`, the public
  `GET /api/uploads/:id/blob` and `POST /api/webhooks/resend`, the Sent folder (Inbox now lists
  inbound mail only), two cron jobs, Hub event `changed`.
- `66776c8` README "Sending", `bun run upload-key`, `worker/.dev.vars.example`.
- `88a7021` web: compose (a panel from 1280 px, a page below), reply, reply all, forward, Markdown
  with Write / Preview, chips, attachments with progress, autosave, Discard with confirmation,
  the quota line, Sent and Drafts, status and Retry in the reader, shortcuts `c r a f` and
  Ctrl+Enter, copy in three locales (compose strings in their own `compose` namespace).
- `0dc8ea9` Worker tests for the ablation survivors; `0f85969` `useCompose` split (316 lines over
  the pass bar) into `compose/start.ts`; `1894fae` prefill unit tests, two stronger browser tests
  and the redundant link check removed.

Usability references: Gmail compose and shortcuts (https://support.google.com/mail/answer/6594):
`c` compose, `r` reply, `a` reply all, `f` forward, Ctrl+Enter send; a reply to one's own sent
message goes to its recipients, as in Gmail. Gmail and Outlook both list Drafts and Sent beside the
Inbox, autosave drafts and quote the source under "On <date>, <sender> wrote:".

### Proof

Worker (`bun --bun vitest run`, 315 tests at `c1a3ebf` (an earlier count of 336 was wrong), 324 after the review fixes, in `send.spec.ts` and
`send-extras.spec.ts`; `fetch` stubbed in every test, no request reaches Resend):

- route walk: the 10 new session routes answer 401 without a session; exactly the two public
  routes are marked public;
- the request to Resend: `Authorization`, `Idempotency-Key`, the quoted From display name,
  to/cc/bcc, subject, `text` (Markdown) and `html`, no tracking field; the stored row (`sent`,
  `resend_id`, thread key), the R2 JSON copy, the FTS row (search finds it), the quota row, the
  draft with the same key deleted; Sent lists it and Inbox does not;
- validation, each without a Resend call: domain without sending, disabled address, unknown
  address, 51 recipients, a non-address, no recipients, CRLF in the subject, unknown upload,
  31 MiB of attachments, unknown source, a malformed key;
- idempotency: a second request while the first waits for Resend gets 409 `send_in_progress`; a
  repeat afterwards returns the message; one call in total. A failed send and a `sending` row older
  than 60 s are sent again with the same key and the stored copy (a changed body is ignored); a
  fresh `sending` row answers 409;
- replies: `In-Reply-To`, `References` (source References plus its Message-ID), "Re:" once, "RE:"
  kept, the source's thread key, the reply shows in the source's thread; forward: "Fwd:", "FW:"
  kept, no thread headers;
- attachments go as `path` URLs on the request's origin that open the bytes through the public
  route; a sent upload cannot be deleted or attached again;
- error mapping: 429 daily and monthly quota, 429 rate limit, 422, 500 and a network error map to
  `daily_quota_exceeded`, `monthly_quota_exceeded`, `rate_limited`, `send_rejected`,
  `send_failed`, stored on the row; upstream text appears in neither response nor log; a
  malformed error name is logged as null;
- uploads: streamed in and out with octet-stream, `filename*` and nosniff; over 25 MiB 413; bad
  percent-encoding and a newline in the name 400; delete removes the R2 object;
- signed URL: valid; expired, another id, a later expiry, a changed signature, missing `sig`,
  missing `exp` and no parameters all 403 without detail;
- drafts: save, update, list, read with attachments, delete; another key for the same draft and
  the key of another draft 409; saving after the send 409 `already_sent`;
- webhook: Svix test vector; delivered, then a late delayed ignored, bounced final; a replayed
  `svix-id` does nothing; unknown email id and unknown type 200; bad signature, a 6-minute-old
  timestamp and a request without headers 401; 404 without the secret;
- cron: uploads older than 24 h without a live draft or stored message go with their R2 objects;
  young, live-draft and sent uploads stay; replay rows older than 7 days go;
- the quota reads 0 after Resend's UTC day; sending, attachments and the from list report "not
  set up" without their secrets.

Browser tier (`bun run test:browser`, 60 tests, 13 more than before M5):

- `markdown.test.ts`: headings, lists, tables, inline and fenced code, links, autolinks (`<...>`,
  `www.`, `mailto:`), strikethrough, task marks, inline styles; raw `<script>`, `<img onerror>`,
  `<b>` and a raw `<a>` shown as text; `javascript:`, `data:`, `vbscript:` and relative links lose
  their href; an image keeps only its alt text; the sent document has no `<link>`, `<style>`,
  `@import` or `<img>`;
- `compose.test.ts`: `c` opens compose; chips (a non-address refused and named); two files
  attached and one removed; a file over 25 MB refused in the browser; a double click on Send makes
  one request with the Markdown `text`, the sanitized `html` and the upload id; the message appears
  in Sent as "To: ..."; Reply from the toolbar prefills the sender, "Re: Note 1" and the `> `
  quote, and Ctrl+Enter sends with `sourceId`/`sourceKind`; `f` opens a forward with "Fwd:"; `a`
  opens a reply all; autosave waits 2 s (fake clock: nothing at 1.5 s, saved at 2.1 s) and the
  draft opens again from Drafts; a failed send shows the reason and "Send again" resends under the
  same key; the quota warning at 85/100, Send blocked at 100/100 and without a Resend key; Preview
  renders in the sandboxed frame with the CSP first, the script escaped, no `javascript:`, nothing
  remote.

- `quote.test.ts` (unit): "Re:"/"Fwd:" once, the `> ` quote, reply all without the owner's
  addresses, a reply to one's own message going to its recipients, a forward without recipients.

PWA tier (`bun run test:pwa`): 11 tests green, unchanged.

### Numbers

- `bun run check`: green at every commit; 3 runs at the end 8.3, 8.6, 8.6 s, CPU load 1% (limit 10 s); worker
  suite (vitest Duration) 7.40, 7.69, 7.71 s (limit 9 s), 315 tests (336 was a miscount). After the review fixes: below. One fresh-worktree run of `031cfc5` failed in
  the worker suite on a cold cache; it passed on the two reruns and the failure did not repeat.
- `bun run test:browser`: 60 tests green (55 end to end and corpus, 5 prefill unit tests); 3 runs
  31.17–34.07 s (wall 32.5–35.3 s including the build), CPU load 0–2%. The same host ran the 47 suites from before M5 in 20.06 s twice (21.3 s
  wall), so the 8 new tests add about 10 s. Over the 26 s limit: open question 2.
- `bun run test:pwa`: 11 tests green; 3 runs 10.35–10.57 s (wall 11.7–11.8 s), limit 15 s.
- Bundle (vite build, gzip -6, the same script for both sides; the script reproduces the recorded
  M4b numbers on main): entry 16.2 → 16.5 kB; first paint 319.0 → 322.9 kB (limit 370);
  total 660.0 → 736.4 kB (limit 770); the compose chunk `ComposeView` 51.8 kB gzip
  (marked, the compose screens and the Tokenizer, Selector, FileInput, SegmentedControl and
  TextArea components). marked is in no first-paint asset. First paint: open question 1.
- Worker bundle: 220.0 → 270.3 kB gzip (above, "Library choices").

### Ablation

A script applies one mutation at a time and runs the touched suites (worker: `send`,
`send-extras`, `authz`, `mailbox`; web: a rebuild, then `compose.test.ts` and `markdown.test.ts`),
then restores the file.

Worker, 64 hunks: email syntax, key format, file-name control characters and decoding, "Re:" and
"Fwd:" once, References with the Message-ID, the CRLF check, the signed URL's expiry, its id
binding, its parameter format and the blob route's check, uploads off without the key, the
25 MiB limit, delete only unsent and its R2 delete, octet-stream and attachment disposition on
download, drafts (already sent, conflict, key match), the from address (enabled, sending on),
recipient count, none, syntax, subject CRLF, unknown source, In-Reply-To, the source's thread key,
no thread headers on forward, unknown upload, the 30 MiB total, a sent upload not reusable, the
quoted display name, a repeat returning the message, 409 for a fresh `sending` row, retry of a
failed row, `Idempotency-Key`, the FTS row, status `sent`, quota from headers, draft deleted on
send, status `failed`, HTTP 429 for quota, the quota error names, 4xx as rejected, the error-name
filter, uploads linked to the message, the copy stored before the call, the webhook's signature,
replay guard, forward-only rank and 404 without the secret, the four cron conditions and its R2
delete, the cron job registration, the CSRF exemption of the webhook, Inbox inbound only, the Sent
filter, the quota's UTC day and sending off without the key. First pass: 58 red, 5 survivors and
one mutation that did not apply. The five got tests (`0dc8ea9`): the Sent filter, "FW:" kept, a
sent upload attached again, a malformed error name, the quota's UTC day; with the blob-route
mutation fixed, all six are red. 64 of 64 red.

Web, 33 hunks (compose and Markdown against a rebuild and the compose and Markdown suites; the
prefill against `quote.test.ts`): raw HTML as text, images as alt text, the link scheme check
(twice), the tag allowlist, inline styles, task marks, the double-click guard, one key per
session, the HTML part, the source kind, the upload ids, the 2 s debounce, the 25 MB check,
Ctrl+Enter, Send blocked by the quota and without a Resend key, the preview through the reader's
sanitizer, chips refusing non-addresses, the `c`, `a` and `f` shortcuts, the "To:" line in
Sent, the reply button, and in `quote.ts` "Re:" and "Fwd:" once, own addresses left out of reply
all and Cc, a reply to one's own message, a forward without recipients and the `> ` quote. First
pass (26 applied, one mutation that did not apply): 19 red, 7 survivors. Fixed (`1894fae`): the
prefill got unit tests (all 7 `quote.ts` hunks red); the not-set-up test no longer leans on the
used-up quota (red); the preview test asserts the reader's link attributes (red); the link scheme
was checked by a DOMPurify hook and by `ALLOWED_URI_REGEXP`, each enough on its own, so the hook's
check was removed (the allowlist alone, ablated, is red). Two survivors kept: the tag allowlist
(raw HTML is already escaped and DOMPurify's defaults drop the dangerous tags; it stays so an
option change cannot widen the output) and the double-click guard in `useCompose` (the Send
button's loading state already blocks the second click; the guard covers a second Ctrl+Enter
before that state renders). The test counts the script printed for some red hunks are not
reliable (it read the wrong line of Bun's summary); only red or survived is recorded.

Not ablated (no test reaches them): pushing nothing for a `changed` Hub event and refreshing
listed messages on it (the Hub tests cover only new mail), `notifyWhenHidden` only for new mail,
the stale-row path when the stored copy is missing, the Drafts list refresh after compose closes,
upload progress, Discard deleting the draft and its uploads, the forward's re-uploaded
attachments, the reply-from address choice, and the Settings quota section.

### Review fixes (review of `c1a3ebf`, rulings 4–8)

Commits, oldest first: `a0cba04` test upstreams unresolvable, `0fa489d` stored URL expiry,
`d4bf860` idempotency conflicts, `14e098e` `delivery_failed`, `de49981` new key after a
rejection, `564b9eb` webhook race, `b15083a` webhook body cap, `1894adc` vendor chunk,
`34af786` shorter compose tests, `07060b0` `bun run test:send`, `2590830` no quota write on a
conflict, `96c31e0` and `579ae1b` tests found missing by ablation, `86cefed` the review tests in
one file (`worker/test/send-resend.spec.ts`).

- **Ruling 4, URLs.** `SentCopy.attachmentsExpireAt` is set in `prepare` (now + 24 h);
  `deliver` signs from it. Test: a send with an attachment fails with 500, the retry runs with
  `Date.now` ten minutes later, and the two request bodies are byte-identical; `exp` is 24 h
  ahead. The origin still comes from the request, so a retry through another hostname (for
  example `workers.dev` instead of the custom domain) would change the body.
- **Ruling 4, 409.** `errorCode` maps 409 `concurrent_idempotent_requests` and
  `invalid_idempotent_request` (names checked in resend.com/docs/api-reference/errors,
  2026-11-16) to `send_in_progress`; `deliver` then leaves the row `sending`, writes nothing and
  answers 409 `send_in_progress`. Chosen because the first request's success only updates a row
  still `sending`: any other state written by the conflicting attempt could land first and
  overwrite that success, and leaving the row alone needs no new state. After the 60-second
  stale limit a repeat may claim the row again, and Resend answers it with the first result.
  Test (both names): the first request waits inside the Resend stub, the row is made stale, a
  repeat gets the 409, the row stays `sending`, the first request finishes and the row is
  `sent` with its `resend_id`.
- **Ruling 5.** Own status `delivery_failed` (smaller than an error code: no special case in
  `claimRetry`, `DONE` or `SentStatus`'s Retry path; the status column has no CHECK, so no
  migration). The webhook maps `email.failed` to it; it ranks with the final states; a repeat
  returns the message; `claimRetry` takes only `failed`. The reader shows an error banner
  without Retry: en "Resend reported that this message could not be delivered. To send it
  again, forward it or write a new message.", zh-CN and ja-JP likewise; Sent shows the
  "Delivery failed" badge. Tests: worker (webhook, then a repeat returns the message without a
  Resend call) and browser (seeded message opened by URL: badge, banner, no "Send again").
- **Ruling 6.** Worker: a draft save answers `already_sent` only for status other than
  `sending` and `failed`; the draft upsert takes a new key only when the old key's message
  failed with `send_rejected`; a rejection clears `message_id` on its uploads, and a send no
  longer clears an upload's `draft_id`, so the draft lists the attachments again. Browser: on
  `send_rejected` `useCompose` takes a new key and saves the draft at once; compose shows no
  Retry for a rejection. Found while fixing: without the upload hand-back the corrected message
  failed with `unknown_upload`. Tests: worker (after a 500 the draft saves, the key cannot move
  and the upload cannot be deleted; while `sending` the draft saves; after a 422 the draft
  moves to a new key, lists the attachment, and the corrected send goes out under the new key
  with the attachment and deletes the draft) and browser (failure retried under the same key,
  then a rejection without Retry, the draft saved under a new key, the corrected message sent
  under it).
- **Ruling 7.** A code-splitting group in `web/vite.config.ts` puts every `node_modules` module
  that the HTML entry reaches by static imports into one `vendor` chunk; app code and lazy
  chunks keep the automatic split. A first try that grouped every first-paint module also
  folded the entry into one 261 kB chunk (near the 270 kB entry limit); the vendor-only rule
  was kept. Without the rule (measured at `b15083a`): 322.9 kB.
- **Ruling 8.** `test:send` in `web/package.json` and the root; `test:browser` ignores
  `compose.test.ts` and `markdown.test.ts`; `.github/workflows/send.yml` (nightly 03:57, by
  hand, pull requests on `web/src/compose/**`, `SentStatus.tsx`, `sentCopy.ts`,
  `ReaderToolbar.tsx`, `SendStatusLabel.tsx`, the two suites, `stub-send.ts` and the workflow).
  To fit 14 s with the build, the compose suite builds its 25 MB file inside the page instead of
  sending it over CDP (3.5 s to 2.3 s for that test), seeds the delivery-failure message, and
  runs the failure and rejection in one session.
- **Low, test count.** 315 at `c1a3ebf`, 324 now; REQUIREMENTS and this section corrected.
- **Hypothesis A, webhook race: reachable, fixed.** A test that posts `email.delivered` from
  inside the stubbed Resend call (before `resend_id` is stored) got 200 and the svix-id was
  recorded, so Resend would never deliver it again. Now an event whose email id no message
  carries answers 409 and is not recorded; Resend's retry with the same svix-id lands after the
  id is stored. An id that is not ours is retried on Resend's schedule until Resend gives up.
- **Hypothesis B, webhook CPU: fixed.** `standardwebhooks` verify measured in Bun (30 runs per
  size): 4 KB 0.04 ms median, 256 KB 0.88 ms, 1 MB 3.02 ms, 4 MB 12.15 ms. Resend publishes no
  size; its email events carry ids, addresses, subject and timestamps. A body over 256 KB now
  answers 413 before verification; test: a signed 256 KB+ body gets 413, `verify` is never
  called, the status is unchanged, a normal event still passes.
- **Hypothesis C, real traffic from tests: one gap, fixed.** Every Resend call in the tests goes
  through `stubResend`, and `apply-migrations.ts` rejects any other fetch in `beforeEach`; but
  the bindings named the real `https://api.resend.com` and DoH URL, so a request after a mock
  was restored would have gone out. The test bindings now name `.invalid` hosts. Also found:
  wrangler loads `worker/.dev.vars` (the owner's real key) into the test environment; the test
  binding wins, and a test asserts the Worker sees the fake key (compared as a boolean so a
  failure cannot print the key). The file itself was not read.

Ablation of the review fixes (one mutation at a time, the touched suites rerun, the file restored
from a copy): worker 20 hunks, all red against the final test files: the two `.invalid`
bindings, signing from the stored expiry, the 24 h TTL, the expiry in the copy, the 409 mapping,
leaving the row `sending`, `email.failed` to `delivery_failed`, `delivery_failed` in `DONE`,
`already_sent` only at `sent` or later and not for `sending`, the key rotation clause, rotation
only after `send_rejected`, the draft taking the new key, the upload hand-back, the hand-back
only on a rejection, an upload keeping its draft id, not recording an unmatched event, its 409,
the body cap. Web 5 hunks against a rebuild and `compose.test.ts`: the new key, the immediate
draft save, no Retry for a rejection and the reader banner are red; the `delivery_failed` badge
variant survives (the label is the same as plain text and Astryx Badge exposes no attribute to
assert; the other attention statuses have the same untested shape). First pass: 21 of 25 red;
the four survivors were test gaps, fixed in `96c31e0` and `579ae1b`. The vendor chunk rule is
proved by measurement, not a test.

Numbers after the review fixes (2026-11-16, dev workstation, Ryzen 9 9950X3D):

- `bun run check`: green at every commit; 3 runs at `86cefed` 9.64, 10.01, 9.05 s wall, CPU load
  1–3%, and 3 more 9.17, 9.10, 9.59 s; worker suite (vitest Duration) 7.82–8.83 s over those
  runs, 324 tests. One run reached the 10 s limit. One gate run during the vendor-chunk work
  failed in the worker suite with a probe file in `web/`; four reruns passed and the failure did
  not repeat.
- `bun run test:browser`: 52 tests; 3 runs 21.90, 21.45, 21.71 s wall including the build, CPU
  load 1–10% (limit 26 s).
- `bun run test:send`: 9 tests; 3 runs 12.53, 13.20, 12.37 s wall including the build, CPU load
  0–3% (limit 14 s).
- `bun run test:pwa`: 11 tests green; 11.76 s wall (one run; limit 15 s).
- Bundle (vite build, gzip -6, the same script as before; 3 builds identical): entry 16.5 →
  3.4 kB; first paint 322.9 → 311.8 kB (319.0 before M5), 7 assets instead of 31; total 736.7 →
  715.5 kB; compose chunk 51.4 kB, the only chunk with marked.

### Second fix round (re-review of `c1a3ebf..06e2c7b`, "FIX FIRST")

Commits: `f5300a4` a rejected send is final, `ced05f7` the stored origin, `b464062` re-signing an
expired URL, `70fa3df` Retry for a send stuck at `sending`, `c7500d7` the `Content-Length` cap,
`a6c3287` the `send.yml` paths, and the docs commit after them. New worker tests are in
`worker/test/send-resend.spec.ts`; the browser test for the reader states is in
`web/test/compose.test.ts` ("offers Retry in the reader only where it may still send").

- **[High] Reader Retry of a `send_rejected` row.** `claimRetry` takes a `failed` row only when
  its error is not `send_rejected`; a repeat under that key answers 422 `send_rejected` without
  a Resend call. The reader shows the rejection without Retry and lists no attachments for it
  (they went back to the draft). Tests: worker (after the rotation, a Retry with the old key
  answers 422 and Resend's call count stays 1; the corrected send then goes out once) and
  browser (rejected row: banner, no "Send again", no attachment name).
- **Ruling 9 (Q4).** On a retry whose stored `exp` has passed, the route signs a fresh one and
  writes it back to the R2 sent copy. Test: a retry 25 h later carries `exp` = that time + 24 h,
  the R2 copy holds it, and the next retry 10 minutes on sends a byte-identical body.
- **Ruling 10 (Q5).** `claimRetry` takes a `sending` row only between 60 s and 24 h after its
  last attempt (`SENDING_RETRY_MAX_MS`); older answers 409 without a call. The reader offers
  Retry for a `sending` row in that window ("Not finished sending") and, past 24 h, a warning
  "Status unknown" telling the owner to check the Resend dashboard, without Retry; copy in en,
  zh-CN and ja-JP. Tests: worker (25 h old refused with no call, 23 h old sent) and browser
  (10 s: no Retry; 25 h: the unknown banner, no Retry; 5 minutes: Retry sends
  `{ idempotencyKey }`).
- **Ruling 11 (Q6).** The rejected row stays in Sent as a final record (the High fix).
- **Ruling 12.** REQUIREMENTS "Frontend entry chunk" now measures the entry chunk plus the JS
  that `index.html` preloads statically: 263.0 kB (5 files) against 270 kB. No script in the
  repository reads that row; the measuring script is the session's bundle script plus a sum of
  the preloaded JS.
- **Hypothesis 1, another hostname.** The origin is stored in the sent copy with the expiry and
  every attempt signs from it. Test: a send fails, the retry comes through
  `https://mail.other.test`, and the two bodies are byte-identical.
- **Low, webhook.** A `Content-Length` over 256 KB answers 413 before the body is read; the
  length read is still checked for a chunked body. Test: a declared-length request gets 413 and
  `Request.prototype.arrayBuffer` is never called; a stream body without a length gets 413 and
  the signature is never checked.
- **Low, `send.yml`.** Paths added: `web/vite.config.ts`, `web/package.json`,
  `web/src/locales/*/compose.json`, `web/src/reader/MailFrame.tsx`,
  `web/src/reader/sanitize.ts`.

Ablation of the second round (same method): 13 hunks, all red. Worker: `claimRetry` refusing
`send_rejected`, the 422 answer, signing with the stored origin, re-signing an expired URL,
writing it back, the 24 h bound for `sending`, the `Content-Length` cap, the read-length cap.
Web, against a rebuild and `compose.test.ts`: no Retry for a rejection in the reader, no
downloads for it, Retry for a stalled send, the unknown state after 24 h, no Retry under 60 s.
Not ablated: the Banner colour (warning for a stalled or unknown send, error for a failure),
which no test can tell apart.

Numbers after the second round (2026-11-16, dev workstation, Ryzen 9 9950X3D):

- `bun run check`: 9.20, 9.18, 9.46 s wall, CPU load 0–7%; worker suite (vitest Duration)
  7.98, 7.99, 8.22 s; 327 worker tests.
- `bun run test:browser`: 25.14, 21.66, 20.73 s wall including the build, CPU load 1–4%
  (limit 26 s). The first run of the series was slow (23.57 s of test time against 19–20 s),
  as in the reviewer's single run of 25.2 s; the margin under 26 s is small.
- `bun run test:send`: 13.13, 12.89, 12.67 s wall including the build, CPU load 0–3% (limit
  14 s).
- `bun run test:pwa`: 12.25 s wall, one run (limit 15 s).
- Bundle (3 builds identical): entry plus statically preloaded JS 263.0 kB; first paint
  311.8 kB; total 715.9 kB; compose chunk 51.4 kB.

### Third fix round (third review of `m5-sending`, rulings 13 and 14)

Commits: `6dd5cb2` the retry window from the first attempt (Worker, migration 0010, design doc),
`a4053a1` "Send as a new message" in the reader and compose, and the docs commit after them.

Rulings of 2026-11-16 on the third review:

13. **Retry window from the first attempt** (replaces the window part of ruling 10 and narrows
    ruling 9). Every message stores the time of its first attempt; the window is that time plus
    24 h minus a safety margin. Inside it, a Retry of a non-final row (stale `sending`, or
    `failed` other than `send_rejected`) sends the same body under the same key and is never
    re-signed. Past it, a row whose outcome is unknown (`sending`, or `failed` after a network
    error, a timeout or a 5xx) is refused with 409, left unchanged, and nothing is called; the
    reader shows "Status unknown, check Resend" with "Send as a new message", which opens compose
    prefilled from the sent copy under a new key with a warning that the earlier message may
    already have been delivered. Re-signing after `exp` only when every attempt on the key got a
    definite "not accepted" (429). Copy in zh-CN, en and ja-JP.
14. **Browser tier limit** 26 s → 30 s (owner approval 2026-11-16).

- **[Medium] The sliding window.** New columns (migration `0010_send_window.sql`):
  `first_attempt_at`, set at insert, before the first Resend request; `maybe_accepted`, set by an
  attempt whose outcome is unknown and never cleared. The stored `attachmentsExpireAt` was not
  used: ruling 9 moved it on every re-sign, it lives in R2 where the claim cannot read it
  atomically, and the flag needs D1 anyway. Margin: **5 minutes** (`RETRY_WINDOW_MARGIN_MS`), so
  the window is 23 h 55 min (`RETRY_WINDOW_MS`). The route decides from the row it read:
  - past the window and unknown (status `sending`, or `maybe_accepted = 1`), not a rejection:
    409 `send_status_unknown` with the message id, no write, no call;
  - past the window, `failed`, `maybe_accepted = 0` (every attempt a 429, or a local failure
    before any call): claimed as a fresh first attempt; `first_attempt_at` moves to now and the
    attachment URLs are re-signed and written back. Moving it is safe because Resend accepted
    none of the earlier requests; if Resend kept the key anyway, a different body under it gets
    409 `invalid_idempotent_request`, which leaves the row `sending`;
  - inside the window: the claim of rulings 4 and 10, same stored body, never re-signed.
  `maybe_accepted` is set by `send_failed` (5xx, network error, timeout: the SDK reports no
  status) and by taking over a `sending` row (an attempt that never answered); a 429 leaves it
  alone; a 4xx is final as before. The fresh claim also requires `maybe_accepted = 0` in SQL,
  against a concurrent attempt that ended unknown between the read and the claim. The message
  detail returns `firstAttemptAt` and `maybeAccepted` for the reader.
  Migration: outbound rows from before it that are unfinished get `first_attempt_at = 0` and
  `maybe_accepted = 1` (unknown, past the window: only "send as new"); finished ones get
  `received_at`. Production holds no outbound rows (not deployed).
- **Reviewer's note on ruling 9.** Re-signing now happens only past the window and only for a
  row with `maybe_accepted = 0`; a `failed` row from a network error, a timeout or a 5xx is
  refused instead.
- **"Send as a new message".** Compose kind `again` (URL `kind=again&src=<id>`): from address,
  To, Cc, Bcc, subject and Markdown text from the sent copy; no reply source and no thread
  headers; a new idempotency key (a new compose session); a warning Banner. Attachments are
  **copied**: the browser downloads each through `GET /api/uploads/:id` and uploads it again for
  the new draft, as a forward of a sent message already does. Re-referencing would need a join
  table and would let one upload belong to two messages; copying keeps `uploads.message_id`
  single, so the old message keeps its uploads (never deletable, never attachable again) and the
  new message owns its copies. The old row stays as a record. Worker side the new send is an
  ordinary send; no server change was needed.
- **[Low] 409 `send_in_progress` in the reader.** The status is left alone (a toast explains);
  409 `send_status_unknown` switches the banner to the unknown state with "Send as a new
  message", whatever the browser's clock says.
- **[Low] REQUIREMENTS "Full end-to-end run, wall time"** now carries the same numbers as the
  scheduled tier row.
- **Ruling 14.** REQUIREMENTS lines 37 (tier) and 54 (end-to-end) say 30 s with "owner approval
  2026-11-16". No CI or test timeout encoded 26 s: the workflows use `timeout-minutes: 10` and
  bun a 20 s per-test timeout.
- **Hypothesis 3** (a rejection on a retry past 24 h released the uploads of mail that may have
  gone out): no longer reachable. A retry past the window is sent only for a row with
  `maybe_accepted = 0`, so no earlier attempt can have been accepted, and a 422 on it releases
  uploads of a message that never went out. A row that may have gone out is refused before any
  call and keeps its uploads. Tests: the reviewer's scenario asserts the upload still answers
  409 to a delete after the refusal; "a rejection past the window" shows a 5xx-then-422 row stays
  final without a call; the ownership test shows the old upload keeps its message.

Tests. Worker, new file `worker/test/send-window.spec.ts` (the two superseded window tests left
`send-resend.spec.ts`):

- the reviewer's scenario: accepted at T0 with the answer lost, a Retry at T0 + 23 h 50 min
  (byte-identical body) also lost, a Retry at T0 + 24 h 30 min answers 409
  `send_status_unknown`, two calls in total, the row unchanged, the upload not deletable;
- a retry one minute before the window ends sends a byte-identical body;
- a network failure, then a Retry two minutes before Resend's 24 h end (inside the margin):
  refused, no call, row unchanged; the message detail carries both fields;
- a 5xx then a 422, past the window: a repeat answers 422 `send_rejected` without a call;
- 429, 429 inside the window (same body), then past the stored `exp`: re-signed
  (`exp` = now + 24 h, written back to R2), sent, `first_attempt_at` moved;
- 429 then a network error, a network error then 429, and an attempt that never answered then
  429: each refused past the window;
- "send as new": the old row stuck past the window, its attachment downloaded and uploaded again,
  sent under a new key: a new row, Resend called with the new key, the old row unchanged;
- ownership: the old upload cannot be attached to the new send (400 `unknown_upload`) nor
  deleted (409), the copy belongs to the new message, the old one is still downloadable.

Browser (`compose.test.ts`, "offers Retry in the reader only where it may still send"): a
`sending` row claimed 2 minutes ago but first attempted 25 h ago and a `failed` row with
`maybeAccepted` past the window show "Status unknown, check Resend" with "Send as a new message"
and no Retry; a rejected row with `maybeAccepted` past the window stays "refused"; a stalled
row's Retry answered 409 `send_in_progress` keeps its banner, the next Retry sends; a failed row
inside the window whose Retry answers 409 `send_status_unknown` turns to the unknown state;
"Send as a new message" opens compose with the warning, To, Bcc, subject, text and the copied
attachment, and the request carries a new UUID key, no `sourceId`/`sourceKind` and the new
upload id.

Migration 0010: applied to a scratch D1 migrated to 0009 with outbound `sent`, `sending` and
`failed` rows and an inbound row: inbound untouched, `sent` got its `received_at`, the
unfinished ones `0` and `1`. Applied to the local D1 with `bun run db:migrate:local`; a second
run reported nothing to apply. A second manual run of the file fails on `ALTER TABLE ... ADD`,
as for 0006 and 0009; wrangler's migration table prevents it.

Ablation of the third round (one mutation at a time, the touched suites rerun, the file restored;
script in the session scratchpad, `ablate.ts`). Worker 13 hunks against the four send suites and
`mailbox.spec.ts`, all red: `first_attempt_at` set at insert, the route's window from
`first_attempt_at`, `maybe_accepted` on taking over a `sending` row, on `send_failed`, the 409
refusal, `maybe_accepted` in it, the rejection exempt from it, the fresh claim past the window,
the fresh claim moving `first_attempt_at`, no re-sign inside the window, re-sign past it, the
5-minute margin, the two detail fields. Web 13 hunks against a rebuild and `compose.test.ts`,
all red: the reader's window from `firstAttemptAt`, a failed row with `maybeAccepted` unknown, a
rejection not shown as unknown, the "Send as a new message" button, the unknown state on 409
`send_status_unknown`, the status kept on 409 `send_in_progress`, the Reader wiring, the route
kind `again`, no reply source for `again`, the prefill from the sent copy, the copied
attachments, the Bcc, the warning. First pass: the in-window claim's SQL window clause survived
(the route refuses before the claim); the clause was removed as redundant and the route's check
ablated instead (red). Not ablated: the fresh claim's `maybe_accepted = 0` in SQL (only a race
between the read and the claim reaches it), the from-address choice for `again` (the stand-in
has one address), the `send_status_unknown` entry in `web/src/errors.ts` (the reader does not
toast that code; compose would show it, see Deferred), and the migration's backfill (proved on
the scratch D1 above, not by a test).

Numbers after the third round: below, "Numbers after the third round".

Numbers after the third round (2026-11-16, dev workstation, Ryzen 9 9950X3D; one Bun script ran
the 9 runs in a row, `time.ts` in the session scratchpad, CPU load read before each run):

- `bun run check`: 9.86, 9.49, 9.34 s wall, CPU load 1–5% (limit 10 s); worker suite (vitest
  Duration) 8.55, 8.26, 8.09 s (limit 9 s); 335 worker tests (327 before). Green before each
  commit, run on that commit's exact tree.
- `bun run test:browser`: 21.67, 22.53, 21.77 s wall including the build (bun test 20.05–20.86 s),
  52 tests, CPU load 0–3% (limit 30 s by ruling 14).
- `bun run test:send`: 14.67, 13.96, 14.63 s wall including the build (bun test 12.37–13.05 s),
  9 tests, CPU load 0–1%: **over the 14 s limit in two of three runs** (open question 7). The
  reader test grew by the unknown state, the two 409 answers and the send-as-new flow.
- Bundle (`vite build`, gzip level 6, `bundle.ts` in the session scratchpad: entry plus the JS
  `index.html` references; first paint = `index.html` plus every JS and CSS file it references;
  total = every JS and CSS file under `assets`). The script run on the base `de4b1c5` gave 263.1,
  311.8, 715.9 and compose 51.4 kB (the recorded entry figure was 263.0 kB). Head, 3 builds
  identical: entry plus preloaded JS 263.1 kB, first paint 311.8 kB (7 assets), total 716.7 kB,
  compose chunk 51.5 kB.

### Owner rulings 15 to 17 (2026-11-16)

15. **`bun run test:send` limit** 14 s → 18 s (owner approval 2026-11-16; open question 7).
16. **`bun run check` limit** 10 s → 12 s (owner approval 2026-11-16). The gate runs before each
    commit and in CI ("Merge gate" row).
17. **"Slowest test package" limit** 9 s → 10.8 s (9.0 s plus 20%; owner approval 2026-11-16;
    open question 8).

REQUIREMENTS carries both in the "Commands" rows. No script enforces either limit:
`scripts/check.ts` prints `check passed in N s` and exits on the steps' results only, and no hook
or workflow encodes 10 s or 14 s (the workflows use `timeout-minutes: 10`, bun a 20 s per-test
timeout). The comment in `.github/workflows/browser.yml` that named the 10 s gate says 12 s.

### Fourth fix round (mechanical, no behaviour change)

Commits: `158845e` the upload-signature tamper, `3e9f59c` `send/retry.ts`, `bf04143`
`sent-status.test.ts`, `c5ffb7e` rulings 15 and 16, and the docs commit after them.

- **[Low] Flaky blob test** (`send-extras.spec.ts`, "opens the blob only with a valid, unexpired
  signature"). The test changed the last base64url character of the 43-character HMAC from `A`
  to `B`; that character carries 4 data bits and 2 padding bits, and `A` and `B` differ only in
  the padding, so a signature ending in `A` (1 run in 16) still verified. It now changes the
  first character. Checked with a Bun one-liner: a 32-byte value whose base64url ends in `A`
  decodes to the same bytes with `B` in its place. No other signature-tamper test in
  `worker/test` edits a trailing character (the webhook test signs with another secret; the
  session test uses a made-up cookie). The single test ran 20 times in a row after the fix and
  20 times on the final head, 0 failures each time.
- **`send.ts` 320 → 203 lines.** The retry window constants, `DONE`, `Existing`, `claimRetry`,
  the failed-row update and the existing-row branch moved unchanged to `send/retry.ts`
  (139 lines). `retryExisting` returns the answer or the stored copy; the route passes the copy
  to `deliver`, so `retry.ts` does not import `send.ts`. Three worker specs import the
  constants from `retry.ts`; the tests are otherwise unchanged and the 335 pass. The reader's
  comment naming the Worker's retry limits points to the new file.
- **`compose.test.ts` 348 → 231 lines.** "Offers Retry in the reader only where it may still
  send" moved unchanged to `web/test/sent-status.test.ts` (148 lines) with the same stub app
  setup. `bun run test:send` runs the three files after one build (9 tests in 3 files);
  `test:browser` ignores the new file (still 52 tests in 6 files); `send.yml` lists it in its
  path filter.
- **p90 file length.** Script `p90.ts` in the session scratchpad: every git-tracked .ts, .tsx
  and .py file except `.d.ts`, line count = newlines, sorted, nearest rank (the
  ceil(0.9 × n)-th). Head: **239 lines**, the 165th of 183 files. The same script gives 271 at
  `66d8f34` over 181 files; the review's 263 is the 162nd of those 181 (floor rank). The
  recorded 314 dated from 15 files. REQUIREMENTS now says 239.

Files above 239 lines at head, each with its reason (M5 growth against main `5cb6755` in
brackets):

| File | Lines | Reason, or split |
| --- | --- | --- |
| `web/test/reader.test.ts` | 451 | deferred since M4b: the rendering-security corpus could move to its own file |
| `worker/test/mailbox.spec.ts` | 435 (+3) | one suite for the mailbox routes over one seeded store; split by route group when it next grows |
| `worker/test/inbound.spec.ts` | 379 | inbound pipeline scenarios on one fixture set; unchanged in M5 |
| `worker/src/db/schema.ts` | 350 (+114) | the Drizzle schema, one table per block; M5 added `drafts`, `uploads`, `webhook_events`, `send_quota` and the message columns; one file keeps the migrations' source in one place |
| `scripts/test_check_requirements.py` | 346 | the requirements check's tests; unchanged in M5 |
| `web/test/pwa.test.ts` | 341 | the PWA suite with one persistent Chromium profile; unchanged in M5 |
| `worker/test/consumer.spec.ts` | 316 | queue consumer scenarios; unchanged in M5 |
| `scripts/check-requirements.py` | 314 | the merge gate's requirements check; unchanged in M5 |
| `worker/test/push.spec.ts` | 308 | Web Push scenarios; unchanged in M5 |
| `worker/src/mail/routes.ts` | 301 (+4) | the mailbox routes; M5 added the Sent folder filter and the sent-message fields |
| `worker/test/send.spec.ts` | 298 (new) | the M5 worker suite is already split by topic into four files (send, resend, window, extras) |
| `web/src/pages/MailboxPage.tsx` | 292 (+36) | the folder page wiring list, reader and compose panel; M5 added Sent, Drafts and the compose panel |
| `web/src/compose/useCompose.ts` | 289 (new) | the compose state hook (fields, autosave, attachments, send); the prefill already moved to `compose/start.ts` |
| `worker/test/send-window.spec.ts` | 284 (new) | see `send.spec.ts` |
| `worker/test/send-resend.spec.ts` | 279 (new) | see `send.spec.ts` |
| `web/src/pages/SecurityPage.tsx` | 274 | split once from 325 lines; unchanged in M5 |
| `worker/test/send-extras.spec.ts` | 271 (new) | see `send.spec.ts` |
| `web/src/compose/ComposeView.tsx` | 263 (new) | the compose screen; the hook and the prefill are already separate |

Numbers after the fourth round (2026-11-16, dev workstation, Ryzen 9 9950X3D; `time.ts` in the
session scratchpad ran the 11 runs in a row on `bf04143` with only STATE and a workflow comment
changed, CPU load read before each run):

- `bun run check`: 9.51, 9.40, 10.19, 9.83, 9.77 s wall, all green, CPU load 1–5% (limit 12 s
  by ruling 16); worker suite (vitest Duration) 8.25, 8.21, 9.03, 8.64, 8.60 s, 335 tests:
  **one run over the 9 s "Slowest test package" limit then** (open question 8, settled by ruling 17: 10.8 s). Green before each
  commit of this round (9.4–10.4 s).
- `bun run test:send`: 13.96, 13.86, 14.45 s wall including the build (bun test 12.34–12.91 s),
  9 tests in 3 files, CPU load 1–10% (limit 18 s by ruling 15).
- `bun run test:browser`: 25.07, 21.81, 20.60 s wall including the build (bun test
  19.05–23.57 s), 52 tests in 6 files, CPU load 1–3% (limit 30 s); the first run of the series
  was slow, as in the second round.
- Bundle not re-measured: the round changed no file under `web/src` except a comment.

### Deviations from the design (decisions taken, open to the owner)

1. **`uploads.message_id`.** The design's `uploads` has only `draft_id`; the cron could not tell
   an attachment of a sent message from a stale one. `message_id` is set when the message is
   inserted; the cron keeps such an upload while the message exists.
2. **Draft attachments** are linked by `uploads.draft_id` only; the draft row keeps no list of
   upload ids, so there is one source of truth.
3. **The sent copy is written before the Resend call** (the design writes it after the 200), so a
   retry sends exactly the stored request again, signed attachment URLs included (ruling 4); a
   retry ignores a changed request body and a Retry from the reader sends `{ idempotencyKey }`
   alone. After a final rejection (`send_rejected`) the compose session takes a new key and the
   corrected message is a new send with its own row (ruling 6); the rejected row stays in Sent as
   "Not sent" and hands its attachments back to the draft.
4. **`received_at` of an outbound row** is the time of its last send attempt; the 60-second
   staleness check reads it. The retry window reads `first_attempt_at` instead (ruling 13,
   migration 0010), with `maybe_accepted` beside it.
5. **`GET /api/uploads/:id`** (session): the owner's download of a sent message's attachment; it
   also lets a forward of a sent message carry its attachments. Not in the design's route list.
6. **Hub event `changed`.** A send or a status change notifies open pages without Web Push; the
   design's "as for new mail" would have pushed a new-mail notification for the owner's own mail.
7. **The webhook is exempt from the CSRF guard** (`signedWebhookRoute`): Resend's request has no
   matching `Origin`; the Svix signature authenticates it.
8. **Status in Sent:** only states that need attention (delayed, bounced, complained, failed,
   suppressed) get a badge; sending, sent and delivered are plain text (Astryx Badge guidance).
   `suppressed` joins the status set (the webhook design lists it).
9. **Markdown details:** images become their alt text (no remote image in sent mail), task list
   boxes ☑/☐, raw HTML shown as text.
10. **Quota in Settings** is a section on Settings > Domains, shown once a domain can send.
11. **Compose has a Close control** (the draft is kept), beside its heading in the panel and in
    the page's title row at phone width.
12. **Forward** uploads the source's attachments as soon as compose opens; the owner removes the
    ones not wanted.
13. **`RESEND_API_URL`** is a var (no hardcoded URL) and is passed to the SDK, so no
    `process.env.RESEND_BASE_URL` can redirect the call.
14. **Inbox lists inbound mail only**, and the unread Inbox count ignores outbound rows (they are
    stored read).

### Open questions for the owner

1. Settled by ruling 7 (vendor chunk rule, first paint 311.8 kB). **First paint grew 3.9 kB** (319.0 → 322.9 kB, limit 370) although marked is not in it. The
   compose chunk shares Astryx modules (Selector, Item, Stack) with the first paint, and the
   bundler re-split those shared modules into four more preloaded chunks; a probe build with the
   compose chunk replaced by an empty component measured 319.1 kB. Options: accept it, or add a
   manual chunk rule to the Vite config to keep the old split (more config to maintain).
2. Settled by ruling 8 (`bun run test:send`). **Browser tier 31–34 s against 26 s.** Proposed: split the sending suites into
   `bun run test:send` (compose and Markdown, about 11 s, limit 14 s) with its own workflow like
   the PWA suite, which brings `test:browser` back to about 21 s; or raise the limit to 42 s
   (35 s plus 20%).
3. Answered by the real Resend test (SES replaces a custom Message-ID; deferred). **Threading of replies to new outbound mail.** Resend sets the Message-ID and returns none, so
   a reply to a message started in MelodyMail threads by its In-Reply-To, which no stored row
   carries; it starts a new thread. Setting our own `Message-ID` header through Resend's `headers`
   is untested against the real API. Try it during the manual test?
4. Settled by ruling 9. **A Retry more than 24 hours after the first attempt** signs with the stored, expired `exp`
   (ruling 4), so Resend cannot fetch the attachments. Resend's idempotency key has expired by
   then too, so a fresh `exp` would not conflict. Keep the ruling as it is, or re-sign when the
   stored expiry has passed?
5. Settled by ruling 10. **A message stuck at `sending`** (a 409 idempotency conflict, or a Worker that died
   mid-send) shows "Sending" in the reader with no action; only a repeat from the same compose
   session claims it after 60 s. Offer Retry in the reader for a `sending` row older than 60 s?
6. Settled by ruling 11. **The rejected row after a correction** stays in Sent as "Not sent" with Retry, and its
   attachments now belong to the draft: Discard deletes them, and the rejected row's copy then
   names attachments that are gone. Remove the rejected row once the corrected message is sent,
   or keep it as a record?

7. Settled by ruling 15 (limit 18 s). **`bun run test:send` is over its 14 s limit** in two of three runs after the third round
   (13.96–14.67 s wall, CPU load 0–1%). Options: raise it to 18 s (14.7 s plus 20%, the method
   of "Commands"), or move the reader send states into their own suite with its own build.
8. Settled by ruling 17 (limit 10.8 s). **The worker suite reached 9.03 s** (vitest Duration) in one of five gate runs after the
   fourth round, against the 9 s "Slowest test package" limit (8.21–8.64 s in the other four,
   CPU load 1–5%). The round added no test; the third round measured 8.09–8.55 s. Options: raise
   the limit to 10.8 s (9.0 s plus 20%), or split the slowest worker specs across vitest pools.

### Deferred

- Cloudflare Email Sending as the transport: it would remove Resend and the signed attachment URLs,
  but it needs Workers Paid for arbitrary recipients and also refuses a custom `Message-ID`
  (`E_HEADER_NOT_ALLOWED`, platform-controlled). The owner keeps the Free plan (2026-11-16), so it
  is not pursued; whether its returned `messageId` equals the delivered Message-ID is untested.
- Compose still offers "Send again" when its own send answers 409 `send_status_unknown` (a draft
  reopened from Drafts more than a day after a lost send); the retry only gets the same 409, and
  the message tells the owner to check Resend or send it as a new message. Option: hide Retry
  for that code in compose and offer the reader's "Send as a new message". Source: third fix
  round.
- "Send as a new message" sends without the old message's thread headers (`In-Reply-To`,
  `References`): the sent copy keeps them, but compose kind `again` sends no reply source.
  Option: let the send carry the stored headers. Source: third fix round.
- `web/test/reader.test.ts` (451 lines) is still over the pass bar (M4b deferral).
- An address book for recipient suggestions (the Tokenizer takes a search source).
- Pushing flag changes and delivery statuses to other tabs beyond the `changed` event's list
  refresh (only the open list refetches its first page).
- Webhook events for an unknown email id answer 409 so that Resend retries them (hypothesis A).
  An id that is not ours is then retried on Resend's schedule until Resend gives up. Option:
  answer 200 for such an event once it is older than a few minutes (its `svix-timestamp`),
  when the send it could have overtaken has long finished. Source: re-review of `06e2c7b`.
- The `delivery_failed` badge variant in Sent was not ablated: the label reads the same as
  plain text and Astryx Badge exposes no attribute a test could assert. Source: ablation of the
  first review round.

### Not verified

- Real delivery through Resend was checked once by hand without attachments ("Real Resend test"); the webhook from Resend (it cannot reach localhost), Resend
  fetching a signed attachment URL from localhost, the quota headers and quota error names of the
  real API (taken from the design's Resend facts), production CPU of a send.
- Running sending under `wrangler dev`: the routes ran in workerd through the vitest pool; the
  manual Resend test is for the owner and the coordinator.
- Firefox and Safari; only Chromium was driven.
- WCAG contrast of the new screens was not measured.
- The browser tier and the new suites have not run in CI (nothing was pushed); `send.yml` has
  never run.
- Resend's idempotency window boundary: that Resend keeps a key 24 hours from the first stored
  request (the 5-minute margin covers skew) and how it treats a key whose first request got a
  429 come from Resend's documentation, not a real answer.
- The "Send as a new message" screens were not screenshotted at the three widths, two themes and
  three locales; only the browser test drove them (Chromium, 1280 px default, en).
- Resend's behaviour behind the review fixes: the 409 names come from Resend's error reference,
  not a real answer; that `email.*` can overtake the send's answer is shown only by the stubbed
  test; the size of real webhook payloads is not published.

### Screenshots

252 PNG files in the session scratchpad, folder `shots-m5` (outside the repository): compose new,
filled (chips, Cc/Bcc, Markdown with a table, an uploaded attachment and one refused over 25 MB),
preview, quota warning, quota used up, sending not set up, reply, send failed with Retry, Sent
with each status, a failed sent message with Retry, a delivered sent message, Drafts with drafts
and empty, Settings > Domains with the quota, each at 390, 1280 and 1920 px, light and dark,
en, zh-CN and ja-JP. `scrollWidth` equalled the viewport width in all 252. Taken with Playwright
against `web/dist` and the in-memory API stand-in. Found and fixed from them: the "Cc and Bcc"
button was cut off beside the To field (now under it), and the status badge in a Sent row shrank
to an ellipsis (it keeps its width now; the recipients are cut instead).

## M5b: Telegram notifications (done 2026-11-16, PR #7, merge `791ba73`)

Design: `docs/M5b-telegram.md`, with the owner's rulings of 2026-11-16 at its end. Risk class
High (a public webhook that changes flags, the bot token, a table linking the mailbox to a chat,
Worker requests to the Bot API carrying sender, subject and address). Both reviews passed, both
real-bot tunnel tests ran (see "Real-bot tunnel tests"), and screenshots were sent to the owner.
PR #7 CI passed (merge-gate 48 s, browser 52 s) after a CI fix: the runner now installs Python
3.13 before the widget size check. Merged on the owner's go.

Commits on `339d865`: `36cab01` migration 0011; `97e7c95` Worker: Connect, webhook, cards;
`952436d` recovery disconnects Telegram; `b07dc98` widget size check; `7dab8d5` benchmark;
`ab4813f` tests from the ablation; `a036bde` the card in Chromium; `827de0f` Settings >
Notifications > Telegram; and the docs commit after them.

### Telegram facts re-checked (2026-11-16)

Every fact the build relies on was read again from the live pages: `sendWidget`,
`answerWidgetQuery`, `editMessageWidgetData`, `setWebhook`, `deleteWebhook`, `sendMessage`,
`WidgetQuery`, `WidgetQueryType(Data)`, `Update`, `User`, `ResponseParameters` (machine-readable
pages `core.telegram.org/bots/api/methods/<name>.md` and `/bots/api/types/<name>.md`; the paths
without `.md` answer "Page not found"), the API page, the widgets guide (`/bots/widgets.md`),
Bot features ("Deep Linking") and the Bot FAQ. No fact differs from the design. Additions the
build used:

- `TelegramWidget.chatData` is `null` when there is no state; the card's `parse()` handles it.
- `request()` resolves with `{ result: string | null }` and rejects with a `WidgetRequestError`
  whose `code` is `NOT_ALLOWED`, `BUSY`, `RATE_LIMITED`, `TIMEOUT`, `FAILED` or `INVALID_ANSWER`;
  the card shows its own line for `RATE_LIMITED` and the generic line for the rest.
- The `WidgetQuery` type page itself states "at most 5 queries per 5 seconds"; whether a query
  over the limit reaches the bot is still not stated.
- `hidden`, `:disabled` on `<button>`, `overflow-wrap`, grid and `em` are in widget profile 1;
  the card uses nothing from the "Out" lists.

Fetching: TinyFish `fetch_content` returned the method and type pages in full, but cut the
widgets guide at its first inline `<style` in every format (markdown, html, json). The guide
was read through Exa `web_fetch_exa` (the next provider in the fetch order), 101 kB, and
grepped from the saved file.

### Library choices

- **Bot API client: none, as the design decided.** Re-checked: no grammY release with Bot API
  10.4 types was found; the six methods go through `worker/src/telegram/api.ts` (80 lines).
- **No new dependency** in the Worker or the web app. The card is a Text module
  (`card.html`); wrangler's default rules upload it as one (`wrangler deploy --dry-run` lists
  `<hash>-card.html` beside `index.js`), and the vitest pool imports it as a string too.

### Done

- Migration `0011_telegram.sql` (drizzle-kit, `IF NOT EXISTS`): `telegram` (one row) and
  `telegram_cards` (claim per message, cascade with the mail, unique `(chat_id,
  tg_message_id)`). `db:migrate:local` applied it to the local D1 holding 20 messages; a second
  run reported nothing to apply; the file run again by hand succeeded.
- Routes `GET /api/telegram`, `POST|DELETE /api/telegram/link`, `DELETE /api/telegram`,
  `POST /api/telegram/test` (Connect: fresh Passkey and `TELEGRAM_LIMITER`, 5 per 60 s per
  session; test card: the limiter) and the public `POST /api/webhooks/telegram`
  (`signedWebhookRoute`). `REQUIREMENTS.md`, "Exceptions", has its row.
- The Hub sends the card next to Web Push (`Promise.all`, each failure caught and logged).
- Recovery deletes the binding and its cards in its own batch.
- `bun run check:widget` (Python zlib) and its planted-violation test in `bun run test:scripts`.
- `bun run --cwd worker bench:telegram`.
- Settings > Notifications > Telegram in three locales; four error codes in `web/src/errors.ts`.
- README "Notifications" > "Telegram", `worker/.dev.vars.example`, `wrangler.jsonc`
  (`TELEGRAM_API_URL`, `TELEGRAM_LIMITER`).

Usability references: GitHub Settings > Notifications lists every delivery channel on one page;
Telegram's Bot features page names the deep-link `start` parameter as the way to connect a
Telegram account to another platform's account.

### Proof

Worker (`bun --bun vitest run`, 368 tests, 33 more than before M5b, in `telegram.spec.ts`,
`telegram-webhook.spec.ts` and `telegram-send.spec.ts`; `api.spec.ts` asserts the test token
and the `.invalid` API host). `fetch` is stubbed in every test and `TELEGRAM_API_URL` is
`https://api.telegram.invalid`, so no request can reach Telegram. `vitest.config.ts` binds
`TELEGRAM_BOT_TOKEN` itself: the vitest pool also loads `worker/.dev.vars` ("Using secrets
defined in .dev.vars"), and the explicit binding wins over a real token there.

- route walk: the webhook is the only new public route; the five others answer 401 without a
  session; Connect answers 403 `reauth_required` without fresh auth, before any Bot API call;
- status: `notConfigured` without a token, `off`, `httpsRequired` on `http:`, `pending` only
  until the code expires, `on` with the label and the last error;
- Connect: `getMe` then `setWebhook` with `<origin>/api/webhooks/telegram`, `allowed_updates`
  `["message","widget_query"]`, `drop_pending_updates`, a 43-character `secret_token` of the
  allowed alphabet whose SHA-256 is stored and accepted by the webhook, a 22-character code,
  the deep link, a 10-minute expiry; `http:`, port 8080 and an origin over 160 characters
  refused with 409 and no call; port 8443 accepted; 404 without a token; a failing `getMe` or
  `setWebhook` answers `{"error":"telegram_failed"}` without upstream text and stores nothing;
  both rate-limited routes answer 429 from the limiter;
- webhook auth: no row 404; wrong, missing and over-long secret 401; right secret 200 with an
  empty body; an update over 64 KB by declared length, by bytes read (a chunked body) and
  invalid JSON answer 200 with no effect;
- binding: a valid code binds once (a second chat with the same code gets the invalid reply,
  in Japanese for `language_code` `ja`); the reply in the chat's language (`zh-hans` →
  zh-CN); a wrong code, a bare `/start`, a group, another `from.id` and an expired code get the
  one fixed reply and bind nothing; other text gets an empty 200; a new chat's bind drops the
  old chat's cards; recovery removes binding and cards;
- sending: one card per message when `notify` runs twice; the request carries the template,
  `allow_queries`, `protect_content`, no `parse_mode`, the caption, a timeout signal, and
  `chat_data` with content, link and flags; a long CJK subject, a quoted Japanese sender and a
  318-character address stay within 1024 bytes (the address cut to its 200-byte budget), the
  link within 256 characters, the caption within 1024; "(no subject)" in the bound language;
  nothing without a bound chat or without a token, and no warning then; a card while a page is
  open; a 400 falls back to `sendMessage` with the caption and an Open button, the claim row
  keeping a null message id; 403, 429 and 502 record `blocked`, `rate_limited`, `failed` and
  send nothing else; a success clears it; a 200 without a Bot API answer and a network error
  record `failed`; `notify` resolves in every failure;
- actions: each of `read`, `arch`, `star` with 1 and 0 changes exactly that flag; the edit
  carries the full new `chat_data`; the response is `answerWidgetQuery` with all three flags;
  the page socket receives `{"type":"changed"}`; another chat, a group, another sender and an
  unbound row answer `unbound` and change nothing; unknown data answers `bad`; a deleted message
  answers `gone` and edits `chat_data` to `{"v":1,"g":1}`; `message is not modified` is logged
  as info and a 500 on the edit as a warning, and both still answer the true flags;
- disconnect: `deleteWebhook` with `drop_pending_updates`, binding and cards gone, a later
  webhook 404; a failing `deleteWebhook` still disconnects; the test card goes to the bound
  chat with `x:1` and the bound language, makes no card row, 409 without a chat;
- logs: across bind, invalid code, a failed send, a thrown fetch whose message holds the token,
  a tap and a wrong secret, no log line contains the token, its numeric id, the chat id, a
  code, the webhook secret, the subject, the sender, an address or Telegram's description.

Browser tier (`bun run test:browser`, 64 tests, 12 more):

- `telegram.test.ts` (against the API stand-in): not set up and needs-https banners without a
  Connect button; Connect through the Passkey prompt (a Chromium virtual authenticator, the
  stand-in's reauth routes; the request order is asserted), the deep link (`target=_blank`),
  the `/start` command and the expiry line, the 3-second poll (Playwright's fake clock) ending
  in "Connected to @owner since …" with a toast, and no poll afterwards; the code expiring back
  to Connect; a pending code after a reload offers a new code, Cancel sends DELETE; the test
  card's toast, a failed test card's error toast and warning banner; Disconnect only after the
  confirmation dialog.
- `telegram-card.test.ts` (the card with a stand-in `TelegramWidget`): `<img onerror>` and
  `<script>` in sender, subject and address written as text, nothing run, no `<img>`; `read:1`
  then `read:0` with the label following the answer, then `arch:1` and `star:1`; each answer
  and error code mapped to its line; `gone` drops the content and hides the buttons; a
  `chatDataChanged` redraw; Open calls `openLink` with the link, an invalid link shows its
  line; the test card answers without a request; a double tap sends one request; `zh-TW` →
  Simplified, `ja`, `fr-FR` and empty → their copy or English; the three locale blocks have the
  same keys.

Widget size: `bun run check:widget` passes the card (3,809 bytes, 1,989 compressed); its test
fails it, as planted, on the card padded with random text, 32,769 raw bytes, a NUL and invalid
UTF-8, and exits 2 on an empty and a missing file. Worst-case `chat_data` measured by the test:
within 1024 bytes.

### Ablation

Scripts in the session scratchpad (`ablate-m5b-worker.ts`, `ablate-m5b-web.ts`) apply one
mutation at a time, run the touched suites (Worker: the three Telegram specs, `authz`,
`recover`, `login`, `api`; web: a rebuild and `telegram.test.ts` for the panel, or
`telegram-card.test.ts` for the card), and restore the file.

Worker, 89 hunks: the failure classes (429, 403, not modified), the `ok` check, the logged
fields (no description, no fetch message), the timeout; the language mapping, the byte cuts and
their escaped-form measure, the three field cuts, the flags, the link, the test marker, the
no-subject copy, the caption cut; `allow_queries`, `protect_content`, the 400-only fallback,
the fallback itself and its Open button, the last-error mapping, the token, binding and claim
checks, recording and clearing the error, the stored message id; the origin's scheme, port and
length, each status branch, Connect's three guards and origin check, the `getMe` and
`setWebhook` failures, `allowed_updates`, `drop_pending_updates`, the two stored hashes, the
TTL, cancel, Disconnect's three parts, the test card's checks, outcome and data; the webhook's
404, secret, both size caps, invalid JSON, the `/start` match, the private, sender, expiry,
code and single-use conditions, the card drop on rebind, label, language and reply; the four
unbound conditions, the data pattern, the card lookup, the flag value and name, the gone edit,
the edit, the Hub event and the answer; the Hub call, `hashMatches`, the recovery deletes and
the public marker. First pass: 75 red, 14 survivors. Ten got tests (`ab4813f`; all red now):
the address cut, the Japanese reply, the `ok` check, the timeout signal, the origin length, the
read cap, the `setWebhook` failure, the test card on a row without a chat, the missing binding
in the Hub, the not-modified log level. One condition was removed as dead
(`config.chatId === null`: a null chat never equals the query's chat id). Three survive by
Telegram's own invariants and stay as stated in the design:

- `chat.id !== bound chat` in an action: in a private chat the chat id is the user's id, so the
  `from.id` check already refuses;
- `chat.type === "private"` at bind: a group's id is negative and never equals `from.id`;
- `chat_id` in the card lookup: rebinding deletes the old chat's cards, so no other chat's row
  exists; the condition keeps the lookup on the unique index.

Web, 38 hunks: the poll's refetch, stop, guard and expiry, the connected toast, Connect through
`withReauth`, keeping the link, the cancel, test and disconnect requests, the reload after a
test, the confirmation, both banners, the hidden-code branch, the last-error banner, the error
entry, the section on the page; in the card: `textContent`, the target value, the read toggle,
the label, applying the answer, gone, unbound, an error answer, the error-code line, the test
card, the busy guard, Open's catch, the `chatDataChanged` handler, the two-letter locale, the
English fallback, hiding the buttons and dropping the content when gone, "(no subject)", the
"To:" prefix, disabling the buttons while busy. First pass: 35 red, 3 survivors. The poll guard
and the disabled buttons got tests (red now); the card's `if (busy) return` was redundant with
the disabled buttons and was removed (`a036bde`). 37 of 37 red.

Not ablated: the README and copy, the Hub's `catch` around `telegramNewMail` (a throw there
needs D1 to fail inside the Durable Object), the `chat_not_found` and `widget_refused` classes
(logged only), `cutEscaped` on a surrogate pair at the budget edge.

### Numbers (2026-11-16, dev workstation, Ryzen 9 9950X3D, Bun 1.4.4)

Timed with the scratchpad's `time-m5b.ts` on `827de0f`, the runs in a row, CPU load read before
each:

- `bun run check`: 10.45, 10.28, 10.00 s wall, CPU load 11–24% (limit 12 s); worker suite
  (vitest Duration) 9.41, 9.19, 8.99 s, 368 tests (limit 10.8 s). Earlier in the session, with
  the host at 40–55% load from other work, the gate took 12.0–12.7 s and the suite 11.0–11.6 s;
  green before every commit.
- `bun run test:browser`: 29.52, 25.81, 26.11 s wall including the build (bun test
  28.32/24.57/24.95 s), 64 tests in 8 files, CPU load 15–25% (limit 30 s). Open question 1.
- `bun run test:send`: 14.33, 14.31, 14.23 s wall, 9 tests, CPU load 1–13% (limit 18 s).
- `bun run test:pwa`: 11.03, 11.69, 11.74 s wall, 11 tests, CPU load 0–4% (limit 15 s).
- Bundle (the scratchpad's `bundle2.ts`, the recorded `bundle.ts` with the dist path as an
  argument; vite build, gzip -6; 3 builds identical): entry plus
  preloaded JS 263.0 → 263.1 kB (limit 270), first paint 311.8 → 311.8 kB (limit 370), total
  716.5 → 720.3 kB (limit 770); the base `339d865` was built in a worktree with the same script.
  The Telegram section is in the lazy `NotificationsPage` chunk.
- Worker bundle (`wrangler deploy --dry-run`): 1285.33 KiB / 265.86 KiB gzip at the base,
  1303.21 KiB / 272.89 KiB after (wrangler's figures); `index.js` gzip -6 271.3 → 276.3 kB plus
  the card module, 3,809 bytes raw.
- Card: 3,809 bytes, **1,989 bytes after zlib level 9** (limit 4,096); 156–164 px tall in the
  320 and 430 px browser stand-in (cap 600).
- `bun worker/bench/telegram.ts`: 64 KB update p95 0.078–0.087 ms, a tap p95 ≤ 0.007 ms, the
  worst-case card p95 0.047–0.064 ms, 3 runs of 200 (limit 3 ms; `REQUIREMENTS.md` row).
- p90 file length: 242 lines over 199 files (the scratchpad's `p90.ts`); above it from M5b:
  `worker/test/telegram-webhook.spec.ts` 269 lines (webhook auth, binding and buttons over one
  fixture set; split by those three groups when it next grows) and `worker/src/db/schema.ts`
  389 (+39, the two tables; one file keeps the migrations' source in one place).

### Deviations from the design (decisions taken, open to the owner)

1. **`pending` carries no code.** The design's status returns `url` and `code`, but only the
  code's SHA-256 is stored. The panel shows the code from Connect's answer; after a reload a
  pending code shows "A code is waiting, but it is shown only once" with "Create a new code"
  and Cancel.
2. **The fallback keeps the claim row** with a null `tg_message_id` (the design says "without a
  card row"): deleting it would let a repeated `notify` send the message twice. A null id never
  matches a tap. A 200 without a Bot API answer is also kept this way.
3. **A fallback that went out clears `last_error`**: the notification arrived.
4. **The test card uses the same fallback** on a 400, so the owner sees something either way.
5. **Recovery makes no `deleteWebhook` call**: the recovery path stays free of a network call;
  without the row the webhook answers 404 and acts on nothing. Telegram may repeat updates it
  had in flight a few times, then gives up.
6. **A bare `/start`** (opening the bot without the link) gets the invalid-code reply.
7. **Audit entries** `telegram_link_created` and `telegram_connected` besides the design's
  `telegram_disconnected`.
8. **The size check runs inside `bun run test:scripts`** (in the merge gate) rather than as its
  own gate step: the test runs it on the card and on the planted files, so a second step would
  run the same check twice. `bun run check:widget` is the manual command.
9. **`card.html` is excluded from Biome** (`biome.json`): Biome's HTML formatter would expand
  the deliberately compact file.
10. **The card has no `if (busy) return`**: the disabled buttons cover a double tap (tested),
  and Telegram answers a second request with `BUSY`.

### Owner rulings on the open questions (2026-11-16)

1. Browser tier at 25.8–29.5 s: leave it. If a run goes over 30 s, move the two Telegram
   suites into `bun run test:telegram` with its own workflow.
2. Recovery keeps the webhook registered at Telegram (deviation 5 stands).
3. The real-bot tunnel test waits until the owner is ready. Planned setup: `wrangler dev
   --local-protocol https`, `cloudflared` quick tunnel to `https://localhost:8787` with
   `--no-tls-verify` and `--http-host-header <tunnel host>`; check that `GET /api/telegram`
   reports `off`, not `httpsRequired`, before connecting; close the tunnel after the test.

### Review (2026-11-16, fresh Opus reviewer, "PASS")

Three Lows. The cascade test gap is fixed in `b2573b5`, which also adds the concurrent bind
and concurrent notify tests the reviewer asked for as hypotheses (both green; not ablated,
test-only). The lost-send-result card and the simultaneous Connect race are deferred below
(`95fb198`), with a README note to run Connect again if the bot stops reacting.

### Buttons on the plain message (owner ruling 7, built 2026-11-16)

The real-bot tunnel test found every `sendWidget` refused with `INPUT_MEDIA_WIDGET_NOT_ALLOWED`
(design, "Addendum: widgets refused for general bots"). Commit `fe6c61b` gives the fallback
message the card's four actions; the widget path is unchanged. Risk class High (a public
webhook path that changes flags).

- The fallback `sendMessage` carries an inline keyboard: Open (`url`) and the read button, then
  archive and star. Labels toggle with the message's flags in the binding's language; callback
  data is `<action>:<target value>`, the widget's request format. The test card keeps Open only.
- The fallback stores its Telegram `message_id` in `telegram_cards.tg_message_id` (deviation 2
  above, the null id, now holds only for a 200 without a Bot API answer).
- `callback_query` passes the widget's checks in the same function (`perform` in the new
  `worker/src/telegram/actions.ts`, which also holds the widget handler moved from
  `webhook.ts`): bound chat, private chat, chat id and `from.id` equal to the bound chat. A query
  from an inline message has no `message`, so it fails the chat check. Then the card lookup by
  `(message.chat.id, message.message_id)` and `updateMessageFlags`.
- Answer: `answerCallbackQuery` in the webhook response with a notice; then
  `editMessageReplyMarkup` (5 s timeout) and `notifyHub` "changed". Bad data answers the card's
  failure line, a refused query its "no longer connected" line, a missing card its "deleted"
  line, and none of the three edits anything.
- `allowed_updates` is `["message", "widget_query", "callback_query"]`; README "Telegram" says to
  run Connect again after upgrading and that cards arrive as messages with buttons for now.

Bot API facts read again on 2026-11-16 (TinyFish `fetch_content` on the machine-readable pages
`answercallbackquery`, `editmessagereplymarkup`, `callbackquery`, `inlinekeyboardbutton`,
`maybeinaccessiblemessage`, `inaccessiblemessage`, `update`, `setwebhook`, `sendmessage`; the API
page's "Making requests when getting updates" through Exa `web_fetch_exa`, because TinyFish
returned only the changelog headings for it):

- `CallbackQuery`: `id`, `from`, optional `message` (a `MaybeInaccessibleMessage`; present when
  the button was on a message the bot sent), optional `inline_message_id`, `chat_instance`,
  optional `data`. Clients show a progress bar until `answerCallbackQuery` is called.
- `InaccessibleMessage` still carries `chat` and `message_id` (`date` is 0), so a tap on a
  message the bot can no longer read finds its card the same way.
- `answerCallbackQuery`: `callback_query_id` required, `text` 0–200 characters. The longest
  notice ("Telegram is no longer connected to MelodyMail.") is 46 characters.
- `editMessageReplyMarkup`: `chat_id` + `message_id` (or `inline_message_id`) and
  `reply_markup`.
- `InlineKeyboardButton`: exactly one of `url`, `callback_data` (1–64 bytes), …; the longest
  data here is 6 bytes.
- A webhook answer may carry one method call; its result cannot be known.
- `setWebhook` `allowed_updates` omitted keeps the previous list (unchanged from the design).

Copy: the button labels and the deleted, unbound and failure lines repeat `card.html` word for
word (a worker test compares them for all three locales). The six success notices are new:
"Marked as read" / "Marked as unread", "Archived" / "Moved to Inbox", "Starred" / "Star
removed", and in zh-CN and ja-JP in the panel's terms (已存档, アーカイブしました as in
`mail.done.archived`).

Proof (worker, 374 tests, 4 more; `fetch` stubbed, no request to Telegram):

- fallback: the keyboard with the row's flags (a starred mail shows "Remove star", `star:0`),
  `tg_message_id` stored; the test card refused as a widget: Open only, no card row;
- `allowed_updates` with `callback_query`;
- each of `read`, `arch`, `star` set and cleared from the plain message: exactly that flag,
  the notice, one `editMessageReplyMarkup` to `(chat, 42)` whose keyboard shows the new labels
  and target values, a `changed` event per tap; a 500 on the edit still sets the flag and
  answers;
- another chat, a group, another sender, an inline-message query and an unbound row: the
  "no longer connected" notice in the binding's language (ja-JP), no flag change, no Bot API
  call;
- bad data (`trash:1`, `read:2`, `read:1:m2`, empty) and a missing card (no row; a row with a
  null message id): their notices, no flag change, no Bot API call;
- the copy check above; the log test now also taps the plain message with a fetch that throws
  the token.

Ablation (the scratchpad's `ablate-m5b-buttons.ts`, the three Telegram specs per mutation): 43
hunks, 38 red, 5 survivors:

- `chat id equals bound` and `lookup by chat id`: survive as before, by Telegram's invariants
  (in a private chat the chat id is the user's id; rebinding deletes the old chat's cards).
- `typeof tgMessageId !== "number"`: every `Message` and `InaccessibleMessage` has a
  `message_id`, and an inline query fails the chat check first; the guard narrows the type for
  the D1 bind.
- `!card` in the gone condition: with no card no flag changes and `mail` is null, so `!mail`
  alone gives the same result; `!card` narrows the type for `card.id`.
- the 5 s timeout on `editMessageReplyMarkup`: a value only; observing it needs a stalled
  request and fake timers, as for the widget edit.

Not ablated: the README; the comment and type moves into `actions.ts`.

File length: p90 stays 242 lines over 200 files (the scratchpad's `p90.ts` on `fe6c61b`).
`worker/test/telegram-webhook.spec.ts` grows to 389 lines (deferred split below) and
`worker/test/telegram-send.spec.ts` to 275 (the copy check and the fallback keyboard; it keeps
the sending fixtures in one place). `actions.ts` is 162 lines and `webhook.ts` 103.

Numbers (`bun run check`, dev workstation, Ryzen 9 9950X3D; the scratchpad's `time-buttons.sh`,
CPU load averaged over each run by `typeperf`, the gate's own work included). The host carried
other load for most of the session, and the gate went over its 12 s limit with and without
this change:

- the base `9044c08` before any edit: 9.8 and 9.5 s, 370 tests, load 2–6% sampled before;
- interleaved pairs on the same host, head `fe6c61b` against the base: head 13.5, 12.7, 12.8 s
  (load 32–38%), base 13.2, 13.2, 13.0 s (load 31–33%); an earlier interleaved series with load
  sampled before each run: head 13.7 (50%), 12.1 (1%), 11.3 s (2%), base 12.4 (59%), 11.6 (5%),
  11.8 s (3%);
- head alone at the quietest point: 11.5 and 11.3 s (load 20% and 18%), worker suite 10.4 s;
  later runs 12.6–17.2 s at load 27–65%.

The change adds no measurable time (the pairs differ by −0.5 to +1.3 s in both directions). The
12 s limit and the 10.8 s worker-suite limit were not met on the loaded host by either side; no
limit was changed. Open question 1 below.

Two gate runs failed without a test failure. One (28 s) left no log. In the other, the worker
pool could not start 10 test files (`ENOENT … web\dist\sw.mjs`); the other 253 tests passed.
`scripts/check.ts` runs `build` and `test` at the same time, and the worker pool reads
`web/dist` (the `assets` directory in `wrangler.jsonc`) while `build` rewrites it. The race
predates this change; it was not reproduced on the base. Open question 2 below.

Deviations from the addendum:

1. The notices for a refused query and bad data reuse the card's "Telegram is no longer
   connected to MelodyMail." and "MelodyMail didn't answer. Try again.", so the plain message
   says what the widget would.
2. The widget handler moved to `actions.ts` with the shared checks, so the two paths cannot
   drift and `webhook.ts` stays under the p90; its behaviour is unchanged (the existing widget
   tests pass unmodified, and its hunks were ablated again).

Review (fresh Opus reviewer, 2026-11-16): "PASS", no findings. It accepted the five ablation
survivors. Its two hypotheses (Telegram accepting `answerCallbackQuery` as a webhook reply, and
taps on an `InaccessibleMessage`) wait for the tunnel test.

Owner rulings (2026-11-16):

1. The merge gate limit goes from 12 s to 15 s, as headroom for host load (REQUIREMENTS.md).
2. The `build`/`test` race on `web/dist` in `scripts/check.ts` is fixed in its own change after
   M5b merges, with a timing baseline taken first.

Not verified: a real tap on the plain message's buttons and the real `answerCallbackQuery` in a
webhook response (the real-bot tunnel test again, ruling 1); how each client draws the 2 × 2
keyboard at phone width.

### Real-bot tunnel tests (2026-11-16, owner's bot, local `wrangler dev`)

Allowed by ruling 1. Setup: a fresh `--persist-to` state in the scratchpad (the passkey's RP ID is
the request host, so the owner ran `/setup` on the tunnel host), `wrangler dev --local-protocol
https`, `cloudflared tunnel --url https://localhost:8787 --no-tls-verify`; mail posted to
`/cdn-cgi/local/email`. The tunnel and `wrangler dev` were stopped after each test.

1. **First test.** The tunnel origin read as `https`, Connect registered the webhook, the deep
   link bound the chat, and the webhook's `sendMessage` reply arrived. Every `sendWidget` answered
   `400 INPUT_MEDIA_WIDGET_NOT_ALLOWED`: Telegram stopped general bots from sending widgets on
   2026-11-13 (tdlib/telegram-bot-api issue 947). The plain fallback arrived and its Open button
   opened the mail. This led to ruling 7 and the plain-message buttons.
2. **Second test, after ruling 7.** The fallback carried the 2 x 2 keyboard. The owner tapped
   read, archive and star both ways: each answered a notice, the labels toggled, and the panel
   followed. So Telegram accepts `answerCallbackQuery` as a webhook reply.

Still unverified: a widget in a real Telegram client (Telegram refuses to send them), taps on an
`InaccessibleMessage`.

### Owner requests after the tunnel test (2026-11-16, for a change after M5b)

1. An in-page notice for new mail while a MelodyMail page is in the foreground (a toast with the
   sender, the subject and an Open button that hides after a few seconds).
2. While a page is in the foreground, send neither the system notification (Web Push) nor the
   Telegram message. This supersedes M5b ruling 3 ("a card is sent even while a page is open")
   once that change lands; M5b ships with ruling 3 as built. It needs the Hub to know which pages
   are visible (the page reports visibility over its WebSocket).
3. Fix the `build`/`test` race on `web/dist` in `scripts/check.ts` (ruling 2 above).

### Deferred

- Coalescing cards above one per second per chat (429 is recorded, the card is lost). Source:
  the design's limits.
- Deleting the Telegram message with the mail (ruling 5) and editing cards from panel actions
  (ruling 2).
- A Bot API client library once grammY ships Bot API 10.4 types. Source: the design.
- Splitting `worker/test/telegram-webhook.spec.ts` (389 lines after the plain-message buttons,
  over the 242-line p90) into a buttons file. Source: this build; test-only. Waits: a new spec
  file adds a workerd start to a merge gate already near its 12 s limit.
- A card whose sendWidget result was lost (timeout, but Telegram delivered it) has no stored
  message id; the first tap marks it "deleted in MelodyMail". No mail is affected. Source: M5b
  review. Waits: needs Telegram to deliver after our 10 s timeout; the fix would be to answer
  gone without editing the card. The plain message's buttons (ruling 7) already answer that
  way, so it no longer arises while Telegram refuses widgets.
- Two Connects at the same moment from two tabs can leave Telegram and D1 with different webhook
  secrets; every update then gets 401 until Connect runs again. Source: M5b review. Waits: needs
  two simultaneous owner Connects.

### Not verified

- A real bot, a real webhook from Telegram and real taps (owner ruling 1: the coordinator runs
  the tunnel test with the owner); the webhook response carrying `answerWidgetQuery` and
  `sendMessage`; the card's rendering on iOS, Android, Desktop and web clients (only a Chromium
  stand-in, which draws more than Telegram does); whether `navigator.language` in the widget is
  Telegram's interface language; the 1-message-per-second limit under a burst; production CPU.
- `wrangler dev`: the routes ran in workerd through the vitest pool; no token was put in
  `worker/.dev.vars`, which was not read.
- The Microsoft localization style guides are PDFs behind `aka.ms` links; only their index was
  read. The zh-CN and ja-JP copy follows the existing locale files' terms and the repository's
  rules (spacing between CJK and Latin, full-width punctuation in zh-CN).
- WCAG contrast of the new section was not measured; the browser tier and new suites have not
  run in CI (nothing was pushed).

### Screenshots

156 PNG files in the session scratchpad, folder `shots-m5b` (outside the repository): the
Telegram section not set up, needs the deployed address, off, pending with the code, pending
after a reload, connected, connected with a failed send, and the Disconnect dialog, at 390,
1280 and 1920 px, light and dark, en, zh-CN and ja-JP (144); the card at 320 and 430 px with a
light and a dark palette in the three locales (12). `scrollWidth` equalled the viewport width in
all 156. Taken with Playwright against `web/dist` and the in-memory API stand-in. No layout bug
was found; the page keeps the M4b layout (one column of sections; at 1280 and 1920 px the page is
two sections tall).

## M5c: in-page notice and quiet foreground (done 2026-11-16, PR #8, merge `b9149cc`)

Plan: `docs/M5c-foreground.md`. Risk class Medium (when Web Push and Telegram go out, a notice on
the page; no login, secret or stored-data change). Not pushed; waits for review, the owner's look
at the screenshots and the owner's check on local `wrangler dev`.
Since the owner's ruling of 2026-11-16 quiet foreground is a switch, off by default; "Done"
below describes it switched on (see "Review fixes and the owner's switch").

Commits on `39a8302`: `f864d96` the test pool's own assets directory (gate race); `e6562c9` Hub
foreground reports and quiet notify; `051970d` the page's reports and the notice; and the docs
commit after them.

### Durable Objects facts checked (2026-11-16)

Read from `developers.cloudflare.com/durable-objects/best-practices/websockets/` and
`/durable-objects/api/state/` (TinyFish `fetch_content`, both pages in full):

- `serializeAttachment` keeps a structured-clone value with the socket "through hibernation as
  long as the WebSocket remains healthy", at most 16,384 bytes; `deserializeAttachment` returns
  the last value or `null`.
- "When a message arrives, the Durable Object wakes up automatically"; the constructor runs again
  and in-memory state is reset.
- `setWebSocketAutoResponse` answers a matching request "without waking WebSockets in hibernation
  and incurring billable duration charges", so `"ping"` stays free; `"fg"` and `"bg"` wake the Hub.

No fact differs from the plan.

### Done

- **Gate race.** The worker test pool serves `worker/test/assets` (one `index.html`) instead of
  `web/dist` (`miniflare.assets.directory` in `worker/vitest.config.ts`). No worker test reads the
  SPA; the binding, the SPA fallback and `run_worker_first` still come from `wrangler.jsonc`, and
  `wrangler dev` and deploy keep `web/dist`. `scripts/check.ts` is unchanged: its steps are now
  really independent, so they still run at the same time.
- **Hub.** `webSocketMessage` stores `"fg"` or `"bg"` as `{ foreground }` with
  `serializeAttachment` and ignores every other message. `notify` for new mail, when any socket
  reports foreground, sends `{ type, id, quiet: true }` to the pages and skips Web Push and
  Telegram. A socket that never reported counts as background, so a page from before this change
  keeps today's behaviour. `"changed"` events are unchanged.
- **Page.** `MailboxProvider` reports `"fg"` (visible and focused) or `"bg"` when a socket opens
  and on `visibilitychange`, `focus` and `blur`, once per change and again on each new socket.
  New mail in the foreground shows an Astryx toast (`useToast`): "New mail from {sender}:
  {subject}" and an Open button that opens the message; it hides after Astryx's 5 s default. The
  notices take turns in three `uniqueID` slots, so at most three are visible and a fourth replaces
  the oldest. A hidden page skips `notifyWhenHidden` for a quiet event. Copy in en, zh-CN and
  ja-JP (`notification.notice`, `notification.open`).
- README "Notifications" and "Telegram" describe the foreground rule.

Usability references: Outlook on the web shows "a notification at the top of the Outlook Web App
window when a new message arrives"
(https://support.microsoft.com/en-us/outlook/mail-settings), and Outlook.com notifications "pop up
automatically in the app" and "disappear automatically after a brief time"
(https://support.microsoft.com/en-us/outlook/mail-and-calendar-notifications-in-outlook-com).
Divergence: no message text, as everywhere else in MelodyMail.

### Proof

- Worker (`hub.spec.ts`, `push-hub.spec.ts`, `telegram-send.spec.ts`; shared `hub-helpers.ts`):
  the last `"fg"`/`"bg"` is kept, and `"FG"`, `"fg "`, `"\"bg\""`, `"foreground"` and a binary
  frame are ignored while `"ping"` is still auto-answered; a fresh `Hub` built on the same state
  (as after hibernation) marks new mail quiet and leaves `"changed"` alone; a page that reported
  `"bg"` again does not mark it quiet; no push to any device while another session's page is in
  the foreground, and a push once it reports `"bg"`; a Telegram card while the page is in the
  background, none (and no claim row) in the foreground.
- Web, browser tier (`notice.test.ts`): the report sequence over two visibility changes, blur,
  focus, blur, a hidden blurred page (no repeat) and focus, then a new `"fg"` after a reconnect;
  the notice names sender and subject and contains neither the snippet nor the body, is read out
  by a polite live region and not the assertive one, leaves focus on the focused checkbox, and
  Open navigates to `?m=` and removes the notice; no notice on a blurred page; the "(no subject)"
  fallback; four in a row leave three.
- Web, PWA tier (`pwa.test.ts`): a hidden page with push on shows nothing for a quiet event.
- Gate race: the scratchpad's `churn.ts` rewrites files in `web/dist` in a tight loop while the
  worker suite runs. Before `f864d96`: 3 of 3 runs failed with `ENOENT ... web\dist\churn-*.mjs`.
  After: 3 of 3 green (374 tests). The fix has one hunk; this is its failing-without-fix proof.

### Ablation

The scratchpad's `ablate-m5c.ts` applies one mutation at a time, runs the three worker specs or a
rebuild with `notice.test.ts` (`pwa.test.ts` for the quiet branch), and restores the file.
23 hunks, 23 red:

- Hub (7): storing the report, the `"fg"`/`"bg"` filter, the foreground check in `notify`, its
  new-mail-only condition, the `quiet` flag in the event, the early return before push and
  Telegram, `foreground === true`.
- Page reports (9): the report on open, the reset per socket, each of the three listeners, the
  once-per-change check, the send, the notice only in the foreground, the quiet check before
  `notifyWhenHidden`. First pass: the blur listener survived (the next `visibilitychange`
  reported the same `"bg"`); the test now blurs and refocuses without a visibility change.
- Notice (7): the visibility and the focus terms of `inForeground`, the three slots, the sender,
  the no-subject copy, Open's dismiss, Open's navigation.

Not ablated: the notice's `getMessage` failure branch (returns without a notice; no test fails a
fetch there), `worker/test/assets` and the stand-in's report recording (test infrastructure), the
copy.

### Numbers (2026-11-16, dev workstation, Ryzen 9 9950X3D, Bun 1.4.4)

Timed with the scratchpad's `time-gate.ts` and `time-cmd.ts`, CPU load read before each run.

- Gate baseline before touching the race, on `39a8302`: 13.32, 13.30, 13.14 s, CPU load 35–60%
  from other programs on the host. After the race fix, same busy host: 13.76, 16.10, 14.49 s
  (load 29–88%). On a quiet host after M5c: 9.48, 9.36, 9.34 s, CPU load 0–7%; the base
  `39a8302` on the same quiet host: 9.49, 9.75, 9.94 s. Worker suite 8.18 s, 378 tests (374
  before).
- `bun run test:browser`: 29.67, 29.74, 29.67 s at 2% load, 67 tests (64 before); the base
  `39a8302` 26.22, 25.34 s at 4–11% load. At 55–70% load: 30.86, 30.57, 29.85 s, against the same
  tier without `notice.test.ts` at 53–74% load: 27.63, 27.93, 28.77 s. The notice suite adds 3–4
  s, about 1 s of it the reconnect backoff. Open question 1.
- `bun run test:pwa`: 12.35, 12.30, 11.68 s, 11 tests, CPU load 0–1% (limit 15 s).
- Bundle (gzip -6, the scratchpad's `bundle-m5c.ts`, both sides built on this host): total JS +
  CSS 720.3 → 720.4 kB (limit 770); first paint 311.8 → 311.8 kB (limit 370).
- Files above the 242-line p90 after M5c: `worker/test/hub.spec.ts` 256 (was 205),
  `web/test/stub-app.ts` 246 (was 242), `worker/test/telegram-send.spec.ts` 283 (was 275) and
  `web/test/pwa.test.ts` 349 (was 341). Reason: a new worker spec file adds a workerd start to
  the merge gate, and the stand-in and PWA files grew by a few lines each. Test-only.

### Deviations from the plan (decisions taken, open to the owner)

1. **Hidden pages stay quiet too.** The plan skips Web Push and Telegram; the owner's request
   says "send neither the system notification ... nor the Telegram message". A hidden page shows
   the system notification itself (`notifyWhenHidden`), so the Hub marks the event `quiet` and
   hidden pages skip it. Without this, a second tab or a phone with the app open in the
   background would still notify while the owner reads mail elsewhere.
2. **The race fix is in `worker/vitest.config.ts`, not `scripts/check.ts`.** Running `build`
   first would add its 1.5–3 s to the 9–14 s worker step and break the 15 s limit under load; the
   worker suite never needed the SPA.
3. **Three slots instead of dismissing the oldest.** Dismissing the oldest toast by its handle
   lost the race when four notices arrived in one batch (four visible in one browser run at 63%
   load); a slot `uniqueID` lets the viewport replace it.
4. **The same message twice shows twice** (one per slot); the Hub sends each new message once, so
   this needs a repeated queue delivery.

### Open questions for the owner

1. **Browser tier at 29.7 s on a quiet host, 29.9–30.9 s under load (limit 30 s).** Settled by
   M5b owner ruling 1: the two Telegram suites moved into `bun run test:telegram` with
   `.github/workflows/telegram.yml` (nightly, by hand, and, after the review fix, on pull
   requests touching `web/`, the card or the dependencies, as `browser.yml`). Browser tier now 25.4–26.1 s (55 tests), Telegram tier
   6.5–7.0 s (12 tests), CPU load 0–10%. Its limit, 10 s, was approved by the owner on 2026-11-16.
2. **Stale foreground after a crash.** Settled by the review fix below: a report older than 75 s
   counts as background, so a crashed, sleeping or disconnected page stops holding back push and
   Telegram within 75 s.

### Not verified

- Real hibernation: the tests build a fresh `Hub` on the same state, which is what a wake does;
  workerd in the vitest pool was not made to evict the object.
- A real tab or window switch: headless Chromium reports every page visible and focused, so the
  tests override `visibilityState` and `hasFocus` and fire the events. The owner's check on local
  `wrangler dev` covers the real browser (no Telegram traffic needed).
- Real push services and Telegram (both stubbed).
- The browser and PWA tiers have not run in CI (nothing pushed). WCAG contrast of the toast is
  Astryx's own and was not measured.

### Screenshots

18 PNG files in the session scratchpad, folder `shots-m5c` (outside the repository): two notices
(a short and a long subject) over the inbox at 390, 1280 and 1920 px, light and dark, en, zh-CN
and ja-JP. `scrollWidth` equalled the viewport width in all 18. Taken with Playwright against
`web/dist` and the in-memory API stand-in. The long subject wraps inside the toast; Open and the
close button stay on its first line.

### Review fixes and the owner's switch (review "FIX FIRST", owner ruling 2026-11-16)

Commits on `d1cc7b2`: `ab658d8` the Hub forgets a report after 75 s; `89406da` the page re-checks
every second and refreshes `"fg"` every 30 s; `6a39ba1` the Telegram workflow filter; `9e6a927`
the quiet setting in the Worker (migration 0012); `35ca1f4` the switch in Settings >
Notifications; `4848d7b` the PWA check for the new switch and one reload less per notice test;
and the docs commit after them.

**[High] A page could stay "fg" at the Hub indefinitely.** Focus inside the sandboxed reader
frame hides the top window's blur when the owner then leaves the browser; a laptop that sleeps or
loses its network leaves a half-open socket. Fix, as asked:

- The page re-evaluates visibility and focus every second, locally, and sends only on a change;
  while it stays in the foreground it repeats `"fg"` every 30 s.
- The attachment carries the report time; a socket counts as foreground only while its last
  `"fg"` is younger than 75 s (`FOREGROUND_TTL_MS`). An attachment from before this change has no
  time and counts as background until the page reports again.

**[Low] Telegram workflow filter.** Now `web/**`, the card, `package.json`, `bun.lock` and the
workflow itself, as `browser.yml`.

**Owner ruling: a switch, default off.** "Quiet while MelodyMail is open" in Settings >
Notifications, stored in a one-row `settings` table (migration 0012, `CREATE TABLE IF NOT
EXISTS`; no row means off), `GET`/`PUT /api/settings/quiet` with a normal session. Off: the Hub
notifies exactly as in M5b and sends no `quiet`. On: the behaviour above. The in-page notice
shows in both modes. The page keeps reporting `"fg"`/`"bg"` with the switch off: it does not
know the setting, and the reports are cheap (below). `docs/M5c-foreground.md` has the ruling.

Durable Objects cost (developers.cloudflare.com/durable-objects/platform/pricing/, read
2026-11-16): Workers Free allows 100,000 requests and 13,000 GB-s a day; incoming WebSocket
messages are billed as requests at 20:1; an object that is idle and eligible for hibernation is
not billed for duration. A page in the foreground all day sends 2,880 refreshes, 144 billed
requests, plus one message per tab or window switch; each wakes the Hub for one
`serializeAttachment`. The setting costs one D1 row read per new mail, and only while a fresh
`"fg"` exists (Workers Free: 5 million row reads a day).

Proof:

- Worker: a report aged by 74 s still quiets new mail, one aged past 75 s does not, and a
  repeated `"fg"` makes it fresh again; with the setting off a foreground page changes nothing
  (`hub.spec.ts`); push goes out while a page reports `"fg"` with the setting off, not with it
  on, and again once the report is 75 s old (`push-hub.spec.ts`); the same for the Telegram card
  (`telegram-send.spec.ts`); the setting is off by default, changes with a session that has no
  fresh passkey, refuses anything but a boolean, and a failed read notifies as usual with a
  `quiet_setting_failed` warning (`quiet.spec.ts`); both routes are in the authz route walk.
- Browser: focus moves into the reader's frame, then `hasFocus()` turns false with no top-level
  event, and `"bg"` arrives; on Playwright's clock nothing is repeated at 29 s, `"fg"` is repeated
  at 30.5 s, and a background page repeats nothing; the switch starts off, stores the change and
  shows it after a reload. Tests that move the clock run in a context of their own (Playwright's
  clock is context-wide; the first try froze the later tests).
- Migration 0012 applied to the local D1 holding 20 messages; a second `db:migrate:local`
  reported nothing to apply; the file run again by hand succeeded.

Ablation (`ablate-m5c.ts` with `ablate-quiet-extra.ts`, scratchpad): 37 hunks, 37 red. New ones:
the 75 s check, the report time, the 1 s re-check, the refresh, refresh only in the foreground,
the refresh time, reading the setting, a failed read counting as off, the default off, the
boolean check, storing off, the page storing the switch; the reworked foreground condition and
its new-mail-only term again. Not ablated: the error banner of the switch section, the copy.

Numbers (dev workstation, Ryzen 9 9950X3D, Bun 1.4.4, CPU load read before each run):

- `bun run check`: 9.59, 9.62, 9.56 s at 0–2% load; 383 worker tests (378 before). Earlier the
  same day the host ran slower: 10.2–12.0 s, and `d1cc7b2` (before these fixes) measured 10.8 s
  for the worker suite alone then, against 10.3 s for these fixes, so that was the host.
- `bun run test:browser`: 26.22, 26.27, 26.25 s at 0–2% load, 58 tests. Before `4848d7b` it took
  29.0–30.9 s; the notice tests now install their stand-ins before the first navigation instead
  of loading the inbox twice.
- `bun run test:pwa`: 12.20, 12.37, 11.73 s at 1–5% load, 11 tests.
- `bun run test:telegram`: 6.05, 6.04, 6.03 s at 0–5% load, 12 tests.
- `bun run test:send`: 13.50 s at 2% load, 9 tests (one run).
- Bundle (gzip -6): total 720.4 → 720.9 kB (limit 770), first paint 311.8 kB unchanged.
- Files above the 242-line p90: `hub.spec.ts` 280, `push-hub.spec.ts` 245, `telegram-send.spec.ts`
  295, `stub-app.ts` 254, `pwa.test.ts` 349, `schema.ts` 402 (+13, the table). Same reasons as
  above; the setting's route tests went into a new `quiet.spec.ts` instead.

Screenshots: 18 more PNG files in `shots-m5c`, `quiet-<locale>-<mode>-<width>-<on|off>.png`:
Settings > Notifications at 390, 1280 and 1920 px, light and dark, en, zh-CN and ja-JP, the switch
on at 390 and 1920 px and off at 1280 px. `scrollWidth` equalled the viewport width in all 18.
The section keeps the page's two-column layout and stacks at 390 px.

Deferred (owner decides after release):

- The Hub's quiet decision can race a blur by milliseconds: mail that arrives as the owner
  leaves the page may be held back once. Source: M5c reviews. Waits: the window is up to 1 s
  (the local re-check, when focus leaves from inside the reader frame) plus a round trip; with
  the switch on, mail in it gets no notice, no push and no Telegram; the switch is off by
  default.
- A focused, visible, unattended desktop holds back remote notifications for as long as it stays
  so, by the owner's rule (the walk-away case). Source: M5c review. Waits: an idle timeout would
  change the rule; the owner decides.

Not verified: the real iframe case in a headed browser (the review's repro scripts were not
rerun; the browser test reproduces the missing top-level event with the focus stand-in); real
sleep or network loss; the switch against the deployed Worker; CI.

### Owner UI rulings after the re-review (2026-11-16)

Commits: `569d432` the mail card; `fa152b3` the Telegram tier limit; `bd3f2bf` the app's mark in
the header and on the sign-in page; `8114ff6` Figtree loaded from the app entry; and the docs
commit after them.

**The notice is a mail card.** The owner ruled that the new-mail notice must look different from
the ordinary toasts ("Setting saved." and errors stay inverted).

- The app now runs a local Astryx theme, `melody` (`web/src/themes/melody/melodyTheme.ts`), which
  extends neutral and adds one toast type, `mail`: `--color-background-card`, the primary text
  colour, a `--color-border-emphasized` border and `--shadow-high`. `astryx theme build`, `theme
  add melody`, `theme use melody` and `theme remove neutral` regenerated `astryx-themes.ts`. The
  toast measures its painted surface (MediaTheme auto), so the card's content takes the page's
  light or dark tokens. Every other token and component renders as with neutral: 324 custom
  properties and 80 sampled elements of the inbox compared equal in both palettes.
- `notice.tsx` passes `type: "mail"` and Toast's `renderContent`: an envelope icon, the sender in
  bold and the subject on one line (`maxLines={1}`, full value in its tooltip), then Open and a
  Close button that calls `dismiss`. The viewport keeps the bottom-right position, auto-hide,
  swipe and the polite announcement; with `renderContent` it announces the card's own text, so a
  visually hidden "New mail" names it ("New mail Sender Subject"). Three slots as before; no
  body; focus stays where it was.
- Toast's `type` is a closed union and `theme build` emits no augmentation for it, so the code
  casts `"mail"`. `isAutoHide: true` is redundant today (the viewport auto-hides every type but
  `"error"`, ToastViewport.tsx:294) and kept as a guard against a changed default.
- Deferred (M5c review hypothesis): with several cards on screen, their Open and Close buttons
  share accessible names; naming them with the sender would help screen-reader users. Waits: not
  checked with a screen reader.
- Generated theme files are excluded from Biome, as `astryx-themes.ts` already was.
- Found by the browser tier after the switch: the neutral module had been what imported Figtree
  (`fonts.css`, aliased to the self-hosted `src/fonts.css`). `src/main.tsx` now imports
  `src/fonts.css` itself; the alias stays as a guard. The token comparison above could not see
  this, because the computed font-family string does not change when the font is missing.

Contrast (WCAG 2.2, measured in Chromium from computed colours, 2026-11-16):

| Pair | Light | Dark | Needed |
| --- | --- | --- | --- |
| Sender on the card | 21.0 | 17.2 | 4.5 |
| Subject (supporting) on the card | 9.29 | 6.43 | 4.5 |
| Envelope icon on the card | 5.41 | 6.43 | 3 |
| Close icon on the card | 21.0 | 17.2 | 3 |
| Open label on its button | 18.4 | 12.9 | 4.5 |
| Card border against the page under it | 1.31 | 2.20 | see below |

The card's edge does not reach 3:1 against the page (card `#fff` on `#f1f1f1` in light, `#1b1b1b`
on `#1b1b1b` in dark; the border and the high shadow mark it). WCAG 1.4.11 asks 3:1 for what is
needed to identify a control; the card's controls (Open, Close) and its text each pass on their
own, so the edge is not counted as required. Listed for the owner below.

**Telegram tier limit.** The owner approved 10 s for `bun run test:telegram`
(`REQUIREMENTS.md`); open question 1 above records it.

**The header mark is the app's logo.** The header and the sign-in frame drew Astryx's generic
envelope since M0, while the favicon and the PWA icons come from `web/public/logo.svg` (M4b).
`AppLogo` renders that file as a decorative `img` (`alt=""`; the app name stands beside it) at
`--size-element-md` (32 px, the size the `NavIcon` took) in the header and `--size-element-lg`
(36 px) above the sign-in card. In dark mode the logo's own dark tile merges with the header and
the white mark stands alone, as the favicon does on a dark tab strip.

Proof: `notice.test.ts` checks the card's type and its two lines (sender, subject), the
announcement "New mail Sender Lunch on Friday?" in the polite region and nothing in the assertive
one, Open, the Close button, the three-slot cap, the "(no subject)" fallback, and that the mail
card is light while "Setting saved." beside it stays dark. The browser tier's existing font check
found the Figtree regression.

Ablation (`ablate-card.ts`, scratchpad): 9 hunks, 9 red: the theme rule for `mail`, the `mail`
type, Close's dismiss, the hidden "New mail", the sender, the no-subject copy, Open's dismiss,
Open's navigation, the three slots. Not ablated: `isAutoHide: true` (the 5 s auto-hide is not
waited for in the suite), the `StackItem` that keeps Open and Close from shrinking (checked in
the screenshots: the first try cut Open to "O.." beside a long subject), `AppLogo` (visual,
checked in the screenshots; no test asserts the mark), the Figtree import (one hunk; the existing
font check fails without it).

Numbers (dev workstation, Ryzen 9 9950X3D, Bun 1.4.4):

- Bundle (gzip -6, the scratchpad's `bundle-entry.ts`, each commit built on this host): entry plus
  preloaded JS 263.1 → 266.4 kB (limit 270), first paint 311.8 → 315.2 kB (limit 370), total 720.9
  → 724.7 kB (limit 770); `logo.svg` adds one 413-byte (gzip) request. The 3.3 kB on the entry
  is the generated theme module, which imports neutral for its icons and carries its own token
  map; the same build with the neutral module measured 263.0 kB. 3.6 kB of entry headroom is
  left.
- `bun run check`: 12.85, 12.26, 12.01 s at 6–17% load (limit 15 s). `bun run test:browser`: 28.28,
  26.31, 27.46 s at 3–24% load, 58 tests (limit 30 s). `test:pwa` 12.65 s, `test:telegram` 6.56 s,
  `test:send` 14.46 s, one run each at 0–2% load.

Screenshots (`shots-m5c`): `notice-<locale>-<mode>-<width>.png` replaced (18: 390, 1280 and 1920
px, light and dark, three locales; two mail cards, one with a long subject);
`notice-with-toast-en-<mode>-1280.png` (2: "Setting saved." above a mail card);
`header-en-<mode>-<width>.png` and `signin-en-<mode>-<width>.png` (8: 390 and 1280 px, light and
dark). `scrollWidth` equalled the viewport width in all of them. Every shot listed here was taken
after the Figtree fix.

Deferred (owner decides after release):

- The card's edge against the page is 1.31:1 (light) and 2.20:1 (dark), under 3:1; the text and
  the controls pass. A stronger border token (text-secondary) would pass at the cost of a heavier
  outline. Source: this round's measurement.
- The generated theme module duplicates neutral's token map (+3.3 kB gzip on the entry). Source:
  this round. Waits: an Astryx build option or a slimmer theme; within the limit today.
- The truncated subject shows its full value in the Text tooltip on hover only; the Open button
  gives the full message on touch. Source: web/AGENTS.md "Values never break". Waits: the notice
  is transient and Open covers it.

Not verified: the card with a screen reader (only the live region's text was read); the notice
in Safari and Firefox; the logo's 32 px rendering on a high-density display (headless at 1x).

## Text selection limited to content (done 2026-11-16, PR #9, merge `490dd64`)

A drag selects only content. `web/src/selection.ts` turns selection off on the document element
(portals included) from the root layout, and exports `SELECTABLE` for the regions that opt back in.

- Selectable through the `SELECTABLE` style: the reader subject, sender row and header rows
  (`reader/Reader.tsx`, `reader/MessageView.tsx`), the plain-text body (`reader/PlainText.tsx`),
  DNS record values and every `Value` cell, which also covers addresses and domains
  (`pages/DomainDnsPage.tsx`, `components/DataTable.tsx`).
- Selectable through the melody theme (`themes/melody/melodyTheme.ts`, rebuilt with
  `astryx theme build`): Banner (error and warning messages), Code (the Telegram `/start`
  command, the recovery key, the TOTP secret), TextInput, TextArea and Tokenizer (compose).
- The HTML body is a sandboxed frame with its own document and is not affected.
- Not selectable: navigation, top bar, toolbars, buttons, headings, list rows, settings copy,
  menus, dialogs, toasts.

Tests: `test/mailbox.test.ts` (computed `user-select` on a nav link, a row, a button, the search
input, the reader header and body, a DNS value), `test/telegram.test.ts` (the command),
`test/compose.test.ts` (subject, body, recipients).

Not verified: Safari and Firefox; iOS long-press in inputs; a drag over the page by hand (the
owner checks on `wrangler dev`). No test asserts the Banner opt-in. No screenshots (owner's call).

Timing of `bun run test:browser` (total, with the build), same session, interleaved, CPU load read
just before each run. Base is main at ae10a10 (58 tests), new is this branch (59 tests, the
selection assertions folded into the first and the dark-reading tests of `test/mailbox.test.ts`):
base 28 s (29%), 27 s (28%), 30 s (28%); new 28 s (28%), 28 s (53%), 27 s (47%). Before the fold, a
separate test measured 30 to 32 s.

## M6: rules, API keys, REST API v1 (done 2026-11-17, PR #10, merge `f144d82`)

Design: `docs/M6-rules-api.md` with its owner rulings of 2026-11-16. Risk class High. Phase A is
rules; phase B (API keys, REST API v1, the OpenAPI document) is a separate run. Branch
`m6-rules-api`, from main at `4c30208`. Not pushed, not deployed.

### Migration split

0013 (`0013_rules.sql`) holds only `rules` and `rule_forwards`. `api_keys` arrives in phase B as
migration 0014. The design's "migration (0013)" covered both; nothing in phase A depends on
`api_keys`.

### Done (phase A)

- `12cc1da` migration 0013 and the drizzle schema; `IF NOT EXISTS`, as 0011 and 0012.
- `f7ea011` evaluation in `email()` (`worker/src/rules/evaluate.ts`, `worker/src/mail/inbound.ts`):
  one rule query after the address lookup; fields `from`, `to` (To and Cc), `recipient`, `tag`,
  `subject`, `header`; operators contains, not_contains, equals, starts_with, ends_with; lowercase,
  white space collapsed, each header value cut to 2,000 characters and unfolded, encoded words
  decoded and addresses split with postal-mime; accumulate, stop, Trash wins; flags in the
  INSERT; rule targets after the defaults, deduplicated, at most 10, audit `mail_forward_capped`;
  the loop guard, forward-only and the storage fallback use the same list. The consumer sends
  `changed` for read, archived or trashed mail and `message` otherwise. `bench:rules`.
- `5a3ea33` session routes (`worker/src/rules/routes.ts`, `validate.ts`): `GET|POST /api/rules`,
  `PUT|DELETE /api/rules/:id`, `PUT /api/rules/order`, `POST /api/rules/test`; the forward-target
  delete counts rule users (409 `target_in_use`; `detach=1` disables rules left without action);
  `GET /api/forward-targets` adds `ruleCount`; all six routes are in the authz route walk.
- `20dc28e` the test route ignores the rule name (the editor tests unnamed rules).
- `df9143a` Settings > Rules (`web/src/pages/RulesPage.tsx`, `web/src/rules/`), the side
  navigation entry, a lazy `rules` namespace in zh-CN, en and ja-JP, and Settings > Forwarding
  naming the rules a removal touches. Browser suite `web/test/rules.test.ts` with
  `web/test/stub-rules.ts`.
- `ca6a179` tests for ablation survivors; the redundant duplicate check in reorder is removed.
- README section "Rules" and this section (the docs commit).

### Proof (worker suite, real D1, R2 and Queues in workerd)

- `test/rules.spec.ts` (22 tests): every field with every operator, with negatives that only a
  wrong operator passes; case and white space; encoded words (UTF-8, ISO-2022-JP, a Q-encoded
  display name); folded and repeated headers; missing From; tag present and absent; the
  2,000-character cut; all and any; accumulation with target order and dedupe; stop matched and
  not matched; Trash over archive; two header names in one rule. Routes: create, list, replace,
  delete, 404s, audit rows with rule ids only; every validation code; the 50-rule cap with no
  stray link; reorder with missing, extra, repeated and unknown ids; creating, editing and
  deleting rules changes no stored row; forward-target 409 and detach disabling only the rule
  left without action; the test route against what `email()` stored and forwarded for the same
  raw message, per-condition results, nothing written (rows and audit count unchanged), 409
  `no_raw` for an outbound row and for a missing object, 404, `unknown_target`.
- `test/inbound.spec.ts` (8 new): flags in the INSERT, a target that is both default and rule
  target forwarded once, a disabled rule ignored; rules changing between two messages; a
  recipient condition on a tagged recipient; the loop header with rule targets; forward-only
  with rule targets stores nothing; forward-only with every forward failing stores with the
  flags; the storage fallback forwards to rule targets; 13 distinct targets cut to 10 with the
  audit row; a rejected recipient prepares no rule query; an unreadable rules table logs
  `rules_load_failed` and stores without flags.
- `test/consumer.spec.ts` (2 new): `changed` for read, archived, trashed; `message` for starred
  and unflagged mail; `email()` with a Trash rule followed by the consumer gives `changed`.
- Migration: `bun run db:migrate:local` applied 0013 on the local database holding 22 messages
  and 3 addresses; a second run reported "No migrations to apply"; running `0013_rules.sql` again
  with `wrangler d1 execute --local --file` succeeded.

### Browser suite

`bun test --timeout 20000 ./test/rules.test.ts` in `web/` after `bun --bun vite build`: 3 tests,
2.6 s alone. Create through the dialog (field, operator, value, a forward target, Archive);
"Test rule" shows the match and the actions while the stand-in still holds no rule; saving shows
the summary line. Move down, the on switch and Delete with its confirmation by keyboard alone. At
390 px in zh-CN the table stacks with no sideways scroll, and the summary is not selectable (list
text, `web/src/selection.ts`).

### Numbers (2026-11-17, dev workstation, Ryzen 9 9950X3D, Bun 1.4.4)

| Item | Result | CPU load |
| --- | --- | --- |
| `bun run check` at `ca6a179` | 15.2, 14.5, 14.7 s (413 worker tests; worker suite 13.0–13.8 s) | 76%, 70%, 48% |
| `bun run check` at `4c30208` (base) | 13.5 s (383 tests; worker suite 12.2 s) | 51% |
| `bun run test:browser` with the Rules suite | 37.6, 31.0, 33.0 s (61 tests) | 50%, 53%, 33% |
| The same tier without it | 28.4, 28.3 s (58 tests) | 45%, 76% |
| `bun run bench:rules`, worst p95 | 0.64–0.80 ms (limit 1 ms); plain headers 0.22–0.30 ms | 54–70% |
| The bench with a planted slow input (40 times the rules) | p95 9.46 ms, exit 1 | about 50% |
| First paint (vite build, gzip -6) | 315.7 kB (315.6 kB without the change; limit 370) | |
| Total JS + CSS | 738.8 kB (730.2 kB without; limit 770) | |

The host carried other work during the whole session (33–81% load; free memory about 5.5 GB,
and low enough once for the memory guard to stop background jobs). The merge gate went over
15 s in one of three runs. The worker suite (13.0–13.8 s) is over the 10.8 s "Slowest test
package" limit, as the base (12.2 s) already was at this load. The new rule spec costs nothing
measurable: 12.83 and 12.22 s with it, 12.71 and 12.32 s without, at 41–76% load.

### Ablation

`m6-ablate.ts` (session scratchpad, not committed) applied one mutation at a time to the worker
and ran the rule, inbound, consumer, authz and forward-target specs. 61 of 67 planned hunks ran
before the host's low-memory guard stopped the run; the guard asks not to restart it unasked.

- 61 run: 52 red; 9 survived. 5 survivors got tests in `ca6a179` and are red now: starts_with
  and ends_with replaced by `includes`, the per-name header cache key, the recipient without its
  tag, and the `changes() = 1` guard on a refused rule's links.
- Survivors kept, with reasons:
  - unfolding in `headerValue`: the white-space collapse already turns CRLF plus space into one
    space, and workerd's `Headers` refuses CR and LF, so no input tells them apart; kept because
    the design asks for it and the address parser should see an unfolded value;
  - a missing tag as an empty list instead of `[""]`: a condition value is never empty, so both
    answer the same for every operator;
  - skipping evaluation when no rule is enabled: an optimisation with the same result;
  - reorder's count check and its `changes` comparison: each is redundant with the other plus the
    set check; kept as the statement's own guard.
- Removed instead of kept: the JS duplicate check in reorder (the SQL refuses a repeated id).
- Not run: the five forward-target delete hunks (rule users in the DELETE, the detach disable,
  its "no action left" and "no other target" conditions, `ruleCount`). The forward-target test
  in `rules.spec.ts` asserts the 409, the disabled rule, the two rules that stay on and
  `ruleCount`, but no ablation proves each condition.
- Web (`m6-ablate-web.ts`, a rebuild per mutation, the Rules browser suite): 3 of 7 ran, all red
  (reorder by one, the switch sending `enabled`, the summary's actions). Not run: the body keeping
  `targetIds`, the test sending the draft, the operator change, the test result listing actions.

### Deviations from the design (decisions taken, open to the owner)

1. Trash wins over archive by writing `archived = 0` when a rule trashes, so restoring from Trash
   returns the message to the Inbox, not to Archive.
2. "Stop processing more rules" counts as an action: a stop-only rule is valid (Outlook allows
   it), and detach leaves a rule with stop enabled.
3. A failed rule read in `email()` is logged at error (`rules_load_failed`), and the message is
   stored and forwarded as if no rule matched instead of throwing (which would bounce it).
4. The test route reads the raw header block (UTF-8) into a case-insensitive lookup that joins
   repeats with ", " as `Headers.get` does, instead of a `Headers` object, which refuses values
   outside Latin-1. Since the review fix it refuses the same header names as create and update,
   so it cannot report a match on a name `email()` would throw on. Hypothesis, not verified: for a
   raw 8-bit (unencoded UTF-8) header value, workerd's `message.headers` may hold the bytes as
   Latin-1 characters, while the test route decodes them as UTF-8; a condition on such a value
   (for example a raw Chinese subject) could then match in the test and not in `email()`, or the
   reverse. Encoded words and ASCII behave the same in both.
8. Header names are HTTP tokens (RFC 9110), not RFC 5322 `ftext`, and the enabled rules may name
   at most 20 distinct headers (review fixes below).
5. Validation is by hand (`worker/src/rules/validate.ts`), not zod: owner ruling 2 adds no schema
   library to the Worker, and the existing routes validate by hand.
6. The test dialog lists the 20 newest Inbox messages (`GET /api/messages?folder=inbox&limit=20`,
   an indexed query), not the 20 newest inbound messages of any folder, which needs a new route
   and a scan.
7. The Rules browser suite is outside `bun run test:browser` (open question 1).

### Open questions for the owner

1. **Where the Rules browser suite runs.** With it, `bun run test:browser` took 31–38 s at
   33–53% load, over its 30 s limit; without it 28.4 s. It is excluded from that tier and runs
   with `bun test ./test/rules.test.ts`, so CI does not run it yet. No limit was raised.
   Recommended: add it to `bun run test:telegram` (6.0 s base, 10 s limit, about 3 s more),
   whose workflow already runs on pull requests that touch `web/`; or to `test:send` (14.3 s
   base, 18 s limit).
   On a quiet host after the review fixes (0–7% load): 33.2 and 28.4 s with the suite, 27.1 and
   26.7 s without. The suite is still excluded; the owner decides the tier.
2. **Merge gate under load.** 14.5–15.2 s at 48–76% load; re-measured after the review fixes on
   a quiet host: 11.9, 11.8, 12.1 s at 0–4% load (worker suite 10.7–11.0 s), under the 15 s
   limit. The worker suite is still at or just over the 10.8 s "Slowest test package" limit.
   Recommended: no change; watch it in phase B.
3. (Resolved: the ablation the memory guard stopped was run after the review, below.)

### Not verified

- Real Email Routing delivery with rule targets; `forward()` to a verified destination; whether
  `forward()` counts as a subrequest; whether `message.headers` unfolds; production `cpuTime` of
  `email()` with 50 rules.
- How workerd's `message.headers` presents raw 8-bit header bytes; the tests use ASCII and
  encoded words.
- The Rules page in Firefox and Safari, dark-mode contrast, and screenshots (the owner checks on
  local `wrangler dev`; it was not started in this session).
- An independent review by a different model family.

### Review of `7d087e2` ("FIX FIRST")

1. **One saved rule bounced every message (High, reproduced by the reviewer)** — `0f39b61`.
   Header names were checked against RFC 5322 `ftext`, which allows `a/b`, `X-Spam(Score)`,
   `a@b`, `a=b`, `a;b`, `a[b`, `a,b`; workerd's `Headers.get` throws "Invalid header name" on
   them, and `decide()` caught only the rule read, so `handleEmail` threw before storage and
   forwarding. Fixes: (a) header names are HTTP tokens (`/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,64}$/`)
   on create, update and test; (b) `decide()` also contains evaluation, logging
   `rules_eval_failed` at error and storing the message in the Inbox with the default forwards.
   Tests, each red without its fix (run one at a time): (a) the route refuses the eight names and
   the test route refuses `a/b` (`rules.spec.ts`, 1 failed, 2.6 s, CPU load 68%); (b) a rule
   with `a/b` written straight to D1 still lets the message be stored and forwarded to the
   defaults (`inbound.spec.ts`, 1 failed, 2.8 s, load 58%).
2. **bench:rules missed the worst case (Medium)** — `725bf91`. Cost grows with distinct header
   names; the reviewer measured 9.3–10.9 ms p95 over 500 names. The enabled rules may now name at
   most 20 distinct headers (case-insensitive); create, replace or enable over that answers 409
   `too_many_header_names` (message in three locales, `580d34b`). The cap is in the design
   ("Limits", benchmark inputs), the README and REQUIREMENTS. New bench inputs: 20 names each
   with a 2,000-character value dense with white space, never matching and all matching: p95
   0.42–0.50 ms; worst p95 over all 6 inputs 0.67–0.74 ms; 3 runs at CPU load 56–62%. Ablation,
   one at a time at load 1–6%: the comparison, the replaced rule's own names, case folding,
   disabled rules not counting, the check on update: 5 red.
3. **Target-delete test (Low)** — `2a788d1`: the rules are asserted right after the 409, and the
   "no action left" condition is covered for mark read, star, archive, Trash and stop.
4. **List separators (Low)** — `580d34b`: targets and actions join with `summary.listSeparator`
   in the summary and the test panel; the test result is one line per condition plus one for the
   actions. Red without it: the zh-CN summary with two targets.
5. **Stale test result (Low)** — `580d34b`: cleared whenever the draft changes. Red without it.
6. **Stale comment (Low)** — `580d34b`, `web/src/mailbox/MailboxContext.tsx`.

Ablation finished after the review (one mutation at a time, CPU load 1–6%):

- the five forward-target hunks left by the memory guard, the per-column "no action left"
  conditions and `ruleCount`: 9 red;
- `rules_eval_failed` containment: red;
- web, a rebuild per mutation: the body keeping `targetIds`, the test sending the draft, the
  operator change, the test result listing actions, the stale-result reset: 5 red; the summary's
  target separator survived until the zh-CN test used two targets, then red.
- Not ablated: the separator in the test panel's forward line (the stand-in answers no targets).

Gate after the fixes (`580d34b`): `bun run check` 11.9, 11.8, 12.1 s at 0–4% load, 415 worker
tests; earlier the same day, under load, 14.0 s (61%) at `0f39b61` and 12.3 s (0%) at `2a788d1`.

### Owner rulings (2026-11-17)

1. Rule evaluation reads at most the first 50 addresses of each of From, To and Cc; the 1 ms p95
   budget stays. The bench gets 100-address From, To and Cc and one input combining them with the
   20 capped header names and the encoded subject; every input under 1 ms p95, or stop and report.
2. The Rules browser suite joins the Telegram tier, renamed `test:settings`; the limit stays
   10 s, or stop and report.
3. "Slowest test package" limit 13 s (was 10.8 s); in REQUIREMENTS.md.

### Re-review of `f389bad` and the rulings

Done:

- `04555c7`: the header-name cap test's last replace uses X-Other, so counting the disabled
  rule's X-New would give 21 names; red without `enabled = 1` (2.8 s, CPU load 57%). The
  `headersFromRaw` doc comment is back above its function.
- `d061390`: ruling 1's 50-address cap (`ADDRESSES_MAX`), in the design and README. Test: the
  51st address of a To does not match, the 50th does; red without the cap (3.1 s, load 57%).
- `5cc5211`: a condition is matched with one search over the field's values joined by line
  breaks, instead of one comparison per value. 500 conditions over To and Cc of 50 addresses each
  went from about 1.15 ms to 0.45 ms mean (Bun, load 13%). Ablation, one at a time at load
  45–64%: equals, starts_with and ends_with each turned into a plain substring search: red; a
  removed null guard: red; the separate "no value" case survived (an empty field's string never
  matches a non-empty value) and was removed.
- `c4c32b8`: `errors.invalid_condition` names what a header name may not hold (spaces,
  brackets, symbols such as / @ : = and commas) in zh-CN, en and ja-JP.
- Ruling 3: REQUIREMENTS "Slowest test package" 13 s (docs commit).

Stopped and reported in that round, then settled by the owner rulings below:

- **Ruling 1, benchmark.** With the new inputs the bench exits 1. Worst p95 per input, 3 runs of
  200, after `5cc5211`, CPU load 8–14% (the quietest the host was):

  | Input | p95 |
  | --- | --- |
  | worst headers (From, To, Cc of 100 addresses, encoded subject, repeated header), no match / all match | 1.38–1.51 / 1.21–1.45 ms |
  | worst headers and the 20 capped names, no match / all match | 1.44–1.64 / 1.41–1.77 ms |
  | 20 capped names alone | 0.47–1.05 ms |
  | plain headers | 0.22–0.34 ms |

  Before `5cc5211`, at load 52–71%, the combined input measured 1.80–2.12 ms p95. Breakdown of
  the worst-headers input (Bun, single run): reading From, To, Cc and the subject 0.40 ms median,
  0.74 ms p95, most of it postal-mime's `addressParser` over three 2,000-character lists
  (0.11 ms each); evaluating 50 parsed rules 0.35 ms median, 0.99 ms p95; `JSON.parse` of the
  rows 0.07 ms. The bench additions are kept outside the repository as
  `m6-bench-ruling1.patch` in the session scratchpad. Options for the owner: parse fewer
  characters of each address header (cut the list at the 50th top-level comma before
  `addressParser`, which saves little for long lists of short addresses), a smaller character
  cut for address headers only, or a budget for the combined worst case; the p95 is also wide
  against the median (0.6 ms), which points at garbage collection under Bun.
- **Ruling 2, tier.** `bun run test:settings` (Telegram suites plus Rules, 15 tests) ran 13.1,
  11.1, 10.6, 10.9 and 10.5 s at CPU load 61–68%, over the 10 s limit; the Telegram suites alone
  ran 8.0 and 7.8 s at 57–62% (6.0 s baseline at 0–5%). The rename (scripts, `settings.yml`,
  REQUIREMENTS row) is kept outside the repository as `m6-settings-tier.patch`; the Rules suite
  stays outside every tier.

### Owner rulings on the stopped items (2026-11-17) and their result

1. **Rule budget.** The adversarial inputs (100-address From, To and Cc with the encoded subject
   and the repeated header, alone or with the 20 capped header names) have a 2 ms p95 budget;
   every other input keeps 1 ms. `605ce27`: `bench:rules` checks each input against its own
   budget and exits 1 when any input reaches it; the design and the REQUIREMENTS row state both.
   Three runs of 200 at CPU load 5–10%: adversarial inputs p95 1.17–1.48 ms (budget 2 ms);
   plain headers 0.23–0.31 ms and the 20 capped names 0.43–0.62 ms (budget 1 ms); exit 0 each
   run. Three more runs at load 67–77%: adversarial 1.06–1.74 ms, others 0.25–0.78 ms, exit 0.
   A planted slow input (ten times the rules, budget 1 ms) gave p95 2.26 ms and exit 1 at load 4%.
2. **Settings tier.** `7430082`: `test:telegram` is now `test:settings` (root and web scripts,
   `.github/workflows/settings.yml` with its name, job and concurrency group renamed and the same
   path filter) and runs the Telegram suites and the Rules suite; limit 13 s (owner approval
   2026-11-17). Three runs: 10.90, 10.79, 10.51 s, 15 tests, all passing, CPU load 64–69%. The
   coordinator measured 11.22, 11.14 and 10.44 s at about 21%. `test:browser` still excludes the
   Rules suite, so no suite runs twice.

### Deferred (added)

- The header-name cap check and the rule write are two statements, so two saves at once can pass
  20 names. Source: re-review of `f389bad`. It waits because only the owner saves rules, the cost
  is the owner's own CPU time in `email()`, and no mail is lost.

### Not verified (added)

- workerd's `Headers.get` joining thousands of copies of a repeated header before the
  2,000-character slice: the native join's CPU time is not measured.
- Bun (JavaScriptCore) against production V8 for `includes` on repetitive values: the benchmark
  numbers are Bun's.

### Third review of `035d74a` (one Medium, two Lows)

1. **The 50-address cap did not bound the parse (Medium)** — `83666bd`. `addressParser` parsed
   the whole header and the first 50 were taken afterwards; 2,000 characters of short addresses
   (about 300 per header) or of groups cost the parse almost twice the bench's adversarial case.
   `cutAddressList` now cuts the raw value before its 50th top-level comma or semicolon (outside
   quoted strings with backslash escapes, nested comments and angle brackets; commas inside a group
   count, so a group cannot hide addresses), then parses. The slice after parsing was removed then,
   on the claim that the parser cannot return more than 50 after the cut. That claim was false
   (fourth review below: a group's unclosed `<`); the slice is back as a backstop. The design describes the cut; bench comments are corrected and the "Headers as
   Headers.get reads them" JSDoc is back above `worstHeaders`.
   - Tests in `rules.spec.ts`: 60 short addresses, the 50th matches and the 51st does not; the
     scanner with a plain list, a comma inside quotes, an escaped quote, nested comments, angle
     brackets with a source route, a group, and a list under the cap.
   - Mutations, one at a time, CPU load 7–10%: the cut not wired before the parse, the quoted
     string, the escape, nested comments (red after the test used `(Doe (J), K)`; the first form
     `(Doe, (J, K))` could not tell), the comment end, the comment start, angle brackets, the
     semicolon: all red, 2.3–2.4 s each.
   - Bench without the cut (load 16%): short addresses p95 2.02–2.44 ms, groups 2.11–2.25 ms,
     exit 1.
2. **Bench JSDoc placement (Low)** — `83666bd`.
3. **No line break in a normalized value (Low)** — `790affc`: `=?UTF-8?Q?x=0Aevil_y?=` does not
   satisfy equals or starts_with "evil" and satisfies equals "x evil y". Red when `normalize`
   collapses only spaces (2 failed, 2.3 s, load 7%).

Bench after the fix, 12 inputs, 3 runs of 200, CPU load 37%, 9%, 5%, exit 0 each run:

| Input | p95 | Budget |
| --- | --- | --- |
| 100 addresses in From, To and Cc, no match / all match | 1.10–1.16 / 1.12–1.21 ms | 2 ms |
| the same with the 20 capped names, no match / all match | 1.25–1.49 / 1.20–1.23 ms | 2 ms |
| short addresses, no match / all match | 0.88–0.99 / 0.63–0.76 ms | 2 ms |
| address groups, no match / all match | 0.94–1.03 / 0.91–0.94 ms | 2 ms |
| plain headers | 0.18–0.23 ms | 1 ms |
| 20 capped header names | 0.38–0.72 ms | 1 ms |

Gate: 14.3 s at `83666bd` (CPU load 67%), 14.6 s at `790affc` (84%).

### Fourth review of `08f44d0` (one Medium)

**A group's unclosed `<` got past the cut (Medium)** — `4a908a6`. postal-mime's tokenizer ends an
open angle-addr at a group's `;` (`node_modules/postal-mime/src/address-parser.ts`, 4.2.1,
`checkChar`, line 1326: `if (!nested && chr === ';' && this.inGroup)`); the scanner kept the angle
open until `>` and counted nothing after it. `To: g:<;` followed by 60 short addresses let a rule
on the 60th address match, and the parser saw about 300 addresses in a 2,000-character header.

- Fix: in `cutAddressList` a `;` inside an open angle bracket counts as a separator and ends the
  angle, in or out of a group (outside a group the parser keeps the angle open, so the scanner
  only cuts earlier there). `.slice(0, ADDRESSES_MAX)` after parsing is back as a backstop, so no
  address after the 50th is read even where the scanner and the tokenizer disagree elsewhere.
- Tests, red before the fix and green after (`rules.spec.ts`):
  - `cutAddressList("g:<;a@x,b@x,c@x", 2)` parses to at most 2 addresses: red before (4);
  - a seeded differential fuzz: 3,000 header values of up to 60 tokens (addresses, `,`, `;`,
    `g:`, `<`, `>`, quoted strings with commas and escapes, nested comments with commas, domain
    literals, `[`, `]`, `\`, `:`, `@`), cut at 5, `addressParser` must find at most 5: red before
    (6 addresses in a value holding `<;`), green after, 63 ms;
  - a To of `g:<;` and 60 short addresses no longer matches `a60@x.io`.
- The backstop slice has no test of its own that fails without it: with the scanner fixed, the
  fuzz finds no input where it matters. It stays as the owner's "never after the 50th" guarantee.
- Bench: new adversarial inputs, the short-address list behind `g:<;` (2 ms budget). Before the
  fix (previous code, load 62%): p95 2.35 ms no match, 1.92 ms all match, exit 1. After, 3 runs of
  200, CPU load 70%, 81%, 36% (the lowest available this round), exit 0 each run:

  | Input | p95 | Budget |
  | --- | --- | --- |
  | 100 addresses in From, To and Cc, no match / all match | 1.39–1.47 / 1.16–1.23 ms | 2 ms |
  | the same with the 20 capped names, no match / all match | 1.36–1.50 / 1.31–1.42 ms | 2 ms |
  | short addresses, no match / all match | 1.06–1.11 / 0.49–0.62 ms | 2 ms |
  | address groups, no match / all match | 1.00–1.06 / 0.89–0.95 ms | 2 ms |
  | `g:<;` short addresses, no match / all match | 0.96–1.05 / 0.64–0.88 ms | 2 ms |
  | plain headers | 0.26–0.33 ms | 1 ms |
  | 20 capped header names | 0.49–0.75 ms | 1 ms |

- Accepted (already in the design, "Matching rules"): with RFC-form groups the cut can keep fewer
  than 50 addresses, because a group's commas and its `;` all count. What is read is always a
  prefix of what would be read without the cut.

### Fifth review of `7c1fe84` (coordinator's decision)

The scanner still disagreed with postal-mime on a domain literal inside an angle-addr:
`<a@[(]>,` followed by 2,000 characters of short addresses kept the whole value and the parser
read about 300 addresses (the backstop slice kept the rule result right; the harm was CPU over the
2 ms budget). Decision (coordinator, within owner ruling 1): stop mirroring the tokenizer.

- `866cb6e`: `cutAddressList` cuts before the 50th raw `,` or `;`, counting every one, inside
  quoted strings, comments, angle brackets and domain literals too. The tokenizer starts a new
  address only at one of these two characters, so the cut can never come later than its 50th
  address (stated in the code comment and the design). The scanner state and its quoting tests
  are gone; a raw-count test replaces them. The `.slice(0, 50)` backstop stays.
- **Accepted:** a display name or group holding `,` or `;` makes a header keep fewer than 50
  addresses; the entries before the cut match the full parse, and the last one may be a fragment
  of the entry the cut splits (sixth review, Low, wording corrected). This replaces the narrower
  "RFC-form groups" note above.
- Red before (`7c1fe84`), green after:
  - the seeded fuzz in `rules.spec.ts` with the added tokens `@[`, `@ [`, `@ [`, `@\r[`,
    `@(c)[`, `@"q"[`, `<a@[`: red before (6 addresses where at most 5 were allowed), green after
    (44 ms);
  - the reviewer's fuzz (`scratchpad/r5/fuzz2.ts`, 4 seeds of 250,000 values, cut at 1 to 6,
    extra tokens including control characters and IPv6 literals) against the new cut: 0 failures
    for every seed;
  - bench input `<a@[(]>,` short addresses: p95 1.89 ms no match, 2.02 ms all match, exit 1
    before (load 51%); 0.63–1.29 ms after.
  - The integration test (no address past the 50th behind `g:<;` and `<a@[(]>,`) passes before and
    after: the backstop holds the rule result either way.
- Bench after `866cb6e`, 16 inputs, 3 runs of 200, CPU load 60%, 65%, 78% (the lowest available
  this round), exit 0 each run:

  | Input | p95 | Budget |
  | --- | --- | --- |
  | 100 addresses in From, To and Cc, no match / all match | 1.29–1.55 / 0.97–1.28 ms | 2 ms |
  | the same with the 20 capped names, no match / all match | 1.46–1.49 / 1.38–1.42 ms | 2 ms |
  | short addresses | 0.76–0.86 / 0.66–0.79 ms | 2 ms |
  | address groups | 0.76–1.14 / 0.61–0.68 ms | 2 ms |
  | `g:<;` short addresses | 0.85–1.17 / 0.77–0.86 ms | 2 ms |
  | `<a@[(]>,` short addresses | 0.85–1.29 / 0.63–0.71 ms | 2 ms |
  | plain headers | 0.27–0.32 ms | 1 ms |
  | 20 capped header names | 0.55–0.79 ms | 1 ms |

- Gate at `866cb6e`: 15.1 s at CPU load 65% (15 s limit; the host was loaded by other work).

### Phase B: API keys, REST API v1, the OpenAPI document (done 2026-11-17, not merged)

Branch `m6-rules-api`, from `af76039` (phase A approved). Risk class High. Not pushed, not
deployed. No screenshots (the owner checks the page on local `wrangler dev`).

#### Done (phase B)

- `48fa680` migration 0014 `api_keys` (`IF NOT EXISTS`), drizzle schema; `expires_at` nullable
  for "never".
- `71d69e5` refactor without behaviour change: the mailbox handlers become named functions and the
  send flow `sendMessage()`, so `/api/v1/` calls the same code as the session routes.
- `e9f82e7` API keys and the REST API (`worker/src/api/keys.ts`, `v1.ts`, `openapi.json`,
  `worker/src/routing.ts`):
  - route kind `apiRoute(scopes)`: Bearer key only, never the cookie; session routes never read a
    key; the CSRF guard skips only `apiRoute` handlers;
  - order per request: `API_LIMITER` (120 per 60 s per IP, 429 with `Retry-After: 60`), the
    format regex, both before any D1 read; then the SHA-256 lookup, expiry (`key_expired`), scope
    (403 `insufficient_scope`); 401 answers carry `WWW-Authenticate: Bearer`;
  - last used written at most once an hour, guarded in JS (no write) and in the UPDATE (a race);
  - `GET|POST /api/keys`, `DELETE /api/keys/:id`, `GET /api/openapi.json` (session); creation
    behind `requireFreshAuth`, at most 20 keys (in the INSERT), audit `api_key_created`
    (public id, scopes, expiry) and `api_key_revoked` (public id);
  - recovery deletes every key in its batch, with `api_keys_revoked` and the count;
  - 9 v1 routes: messages list, get, thread, raw, search, addresses, flags single and bulk, send
    with a required `Idempotency-Key` header and the M5 idempotency;
  - the hand-written OpenAPI 3.1 document, 9 operations.
- `305dd36` Settings > API keys (`web/src/pages/ApiKeysPage.tsx`, `web/src/apiKeys/`): list,
  create through `withReauth`, the key shown once in the recovery key panel, revoke with
  confirmation, the OpenAPI link; side navigation entry after Rules; lazy `apiKeys` namespace in
  zh-CN, en and ja-JP; `web/test/api-keys.test.ts` in `test:settings`.
- `b634e70` tests for the three ablation survivors (below).
- README "REST API", `REQUIREMENTS.md` (an "Exceptions" row for `/api/v1/*`, new baselines), this
  section (the docs commit).

#### Proof (worker suite, real D1, R2 and Queues in workerd; Resend stubbed)

- `test/api-keys.spec.ts` (13): stale session 403 `reauth_required`, fresh 201; the key matches
  the pattern, starts with its public id, its SHA-256 is stored, and neither the key nor its
  secret is in any D1 table (all tables dumped); the list never holds it; scopes normalised;
  expiry 30, 90 (default), 365 and never, and 7 bad bodies refused; the 20-key cap with one audit
  row; revoke on a stale session, 404 answers, audit, the key then 401; 5 malformed keys answer
  401 `invalid_key` with a D1 stand-in that fails on any use; a key in `?key=`, `?access_token=`
  or a `Basic` header is not read; unknown, expired and never-expiring keys; last used once an
  hour (same hour, 5 s before, 1 ms after); no D1 write inside the hour, and the UPDATE losing a
  race; the limiter called with the client IP before D1 (stub limiter, failing D1); the real
  binding answers 429 at the 121st request from one IP; a foreign `Origin` passes on v1 and a
  session POST with it answers `bad_origin`; recovery deletes both keys with `api_keys_revoked`
  "2"; the OpenAPI document served to a session.
- `test/api-v1.spec.ts` (8): list (three folder and address filters), message, thread and search
  equal the session routes' JSON; raw bytes and content type; 404 and 400; pagination with
  `limit=2` until `nextCursor` is null; addresses with `canSend` for a send-only key; flags single
  and bulk, too many ids, a bad flag; send needs `Idempotency-Key` (400
  `idempotency_key_required`), 6 typed-field refusals with `path` (`to.1`, `uploadIds`), a
  malformed key header, `unknown_address`, 503 without `RESEND_API_KEY`; repeated and concurrent
  sends under one key make one Resend call, the key reaches Resend, `replyTo` threads the reply.
  OpenAPI: routes and operations equal in both directions with their scopes; the checker flags an
  undocumented field, a missing field, a wrong type, a null and an item error.
- Every v1 response in these suites, the authz matrix and the redaction test goes through
  `expectDocumented` (`test/openapi-check.ts`): the status must be documented and the JSON body
  must pass the operation's schema.
- `test/authz.spec.ts` (+2, extended): every route in exactly one kind; the `apiRoute` list with
  scopes equals the expected table and covers every `/api/v1/` path; every session route answers
  401 to a key with all scopes; every v1 route answers 401 to a valid session cookie (with and
  without `Origin`), 403 to a key with the other scopes, and neither to each of its own scopes
  without an `Origin` header.
- `test/log-redaction.spec.ts` (+1): a key through all 9 v1 routes (a send that succeeds and one
  that fails, so `send_ok` and `send_failed` are logged), a failing key and a key on a session
  route; no log line holds the key, its secret, "Bearer" or "authorization"; no D1 table holds the
  secret.
- Browser (`test:settings`, `web/test/api-keys.test.ts`, 2): an empty name is refused in the form;
  create with Send mail and Never runs re-authentication (the stand-in answers `reauth_required`,
  a CDP virtual authenticator signs), the body is exact, the key is shown with `user-select` not
  `none`, Done stays disabled until "I have copied the key", then the list shows the prefix, the
  access names and "Never"; revoke by keyboard through the confirmation; at 390 px in zh-CN the
  list stacks with no sideways scroll and shows "已过期" and the IPv6 last-used address.
- Migration: `bun run db:migrate:local` applied 0014 on the local database with 22 messages; a
  second run reported "No migrations to apply"; `wrangler d1 execute --local --file
  migrations/0014_api_keys.sql` ran again without error.

#### Numbers (2026-11-17, dev workstation, Ryzen 9 9950X3D, Bun 1.4.4)

| Item | Result | CPU load |
| --- | --- | --- |
| `bun run check` at `b634e70` | 10.0, 10.3, 10.0 s (445 worker tests; worker suite 9.00–9.41 s) | 3%, 4%, 3% |
| `bun run check` at `af76039` (base) | 9.9 s (420 tests; worker suite 8.96 s) | 8% |
| `bun run check` at `8d150dc` (docs only since `b634e70`), later in the session | 12.9, 12.1, 12.8 s (worker suite 11.1–11.7 s) | 6%, 3%, 2% (sampled at the start; the host varied) |
| `bun run test:settings` with the API keys suite | 10.01, 10.35, 9.89 s (17 tests) | 8%, 3%, 3% |
| The same before reduced motion in the new suite | 12.0, 13.25, 11.24 s (one run over 13 s) | 1–2% |
| The three earlier suites alone (`bun test` part) | 8.08, 7.46 s | 7%, 4% |
| `bun run test:browser` (unchanged tier) | 30.8, 26.3, 26.3 s (58 tests; the first run an outlier) | 9%, 2%, 7% |
| First paint (vite build, gzip -6) | 315.9 kB (315.7 kB at the base; limit 370) | |
| Total JS + CSS | 746.4 kB (739.1 kB at the base; limit 770) | |
| Worker bundle (`wrangler deploy --dry-run`) | 1,364.55 KiB, 285.82 KiB gzip (1,328.04 and 278.90 at the base; most of the growth is the 30 kB OpenAPI document) | |

#### Ablation

`ablate.ts` (session scratchpad, not committed) applied one mutation at a time to the worker and
ran the affected specs, sequentially, at CPU load 3%. 56 mutations, all red after `b634e70`:

- keys: unknown or empty scope accepted, any expiry, default 365, empty or long label, no cap,
  audit without `changes()`, no fresh auth, no revoke audit, limiter ignored, a D1 read before
  the limiter, one limiter key for all IPs, no `Retry-After`, any auth scheme, a key read from
  the query, no format check, expiry ignored, never-expiring keys refused, scope ignored, all
  scopes required, last used never written, the key stored in clear, the key logged, no
  `WWW-Authenticate`;
- routing: v1 decided by the session, a session route taking a key, the CSRF guard on v1, the
  CSRF guard off everywhere, the handler not wrapped (session routes become key routes);
- recovery: keys kept, no audit row;
- v1: unknown fields accepted, `from`, list and list-item types, `text`, optional strings,
  `Idempotency-Key` optional or unchecked, a key changed per request, `replyTo` and `html`
  dropped, `canSend` and `enabled` as integers, addresses closed to `mail:send`, no
  `send_not_configured`;
- OpenAPI: the document route missing; an undocumented response field (`domain` on an address);
  an undocumented route (`GET /extra`); an operation missing from the document.

First run: 53 of 56 red. Survivors, red since `b634e70`: the JS hourly check (each request
wrote; harmless because of the SQL guard), the SQL guard (harmless because of the JS check), and
`send_not_configured` on v1 (no test ran without `RESEND_API_KEY`).

Web (`ablate-web.ts`, a rebuild per mutation, the API keys browser suite, load 1%): 10 of 10 red
(never sent as 90 days, no re-auth wrapper, an empty name submitted, the key shown with spaces,
revoke without confirmation, an expired key shown as a date, the last-used IP hidden, scope ids
instead of names, the panel closing without the confirmation, the key not shown).

#### Deviations from the design (decisions taken, open to the owner)

1. `api_keys.expires_at` is nullable: NULL is "never" (owner ruling 3 came after the design's
   "not null").
2. `GET /api/v1/addresses` takes `mail:read` or `mail:send`. The routes table puts it under
   `mail:read`; the scopes table lets `mail:send` "list the addresses that may send". A route
   records a list of scopes, any one of which suffices, and the document lists both as
   alternative security requirements.
3. `path` on 400 `bad_request` comes only from the v1 send body and the `Idempotency-Key` header.
   The reused M4 handlers (query parameters, flags) answer `bad_request` without `path`, and the
   M5 codes (`invalid_recipient`, `unknown_address`) stay as they are.
4. A request without `Authorization: Bearer` answers 401 `unauthorized` (also with only a session
   cookie); `invalid_key` is for a value that is malformed or unknown.
5. The v1 send body refuses unknown fields (`path` names the field), so `uploadIds` or a typo
   fails; `text` is required.
6. The checker supports the ruling's subset with OpenAPI 3.1's spelling of nullable (a type list
   with `"null"`; 3.1 has no `nullable` keyword), plus local `$ref`, `allOf` and
   `additionalProperties: false`, which every response object in the document sets, so an
   undocumented field fails.
7. The shown API key may break anywhere (`overflow-wrap: anywhere`) to fit 390 px; "values never
   break" cannot hold for a 56-character token. It is an inline style, which `astryx doctor`
   lists with its existing style warnings.
8. The show-once panel reuses `RecoveryKeyPanel` with two optional props instead of a second
   component.
9. `api_keys_revoked` is written only when a recovery deleted at least one key.
10. The new browser suite emulates reduced motion; without it the tier ran over 13 s once.
11. No `wrangler check startup` profile: the design asked for it around a dependency, and ruling 2
    removed the dependency. The bundle grew 36.5 KiB raw, 6.9 KiB gzip.

#### Open questions for the owner

1. **`path` on every validation error.** Today only the send body has it. Recommended: leave it;
   adding it to the M4 handlers changes the session routes' answers too.
2. **Raw download of a sent message.** `GET /api/v1/messages/{id}/raw` returns the stored JSON
   copy for outbound mail, as M4 does, under `application/octet-stream`. Recommended: keep it; the
   document says so, and a client tells them apart by `direction`.

#### Not verified

- The rate limit on Cloudflare (approximate, per location); only Miniflare's binding and a stub
  were exercised.
- Production behaviour, `cpuTime` of a v1 request, and a real Resend send through the API (every
  Resend call is stubbed).
- The page in Firefox and Safari, dark mode contrast, and screenshots; local `wrangler dev` was
  not started.
- An independent review by a different model family.

#### Review of `4dba83c` ("FIX FIRST": one Medium, three Lows, one pass-bar item)

The review found authentication separation, the key checks and secret handling sound under every
probe. Fixes:

- Medium, `c405097`: "Download the OpenAPI document" never downloaded. Astryx links render
  through `RouterLink` (a TanStack Router link), whose click handler cancels the navigation and
  ignores `download`; the router showed Not Found and made no request. `RouterLink` now renders
  a plain anchor for a link with `download` or an href under `/api/`; no other link in the app
  points under `/api/` (raw and attachment downloads use `fetch`). The browser test clicks the
  link and waits for the download (URL and file name). Red without the fix: the download event
  never fires (0 of 2 pass, the suite's browser closes on the timeout).
- Low, `ae2f5c1`: the OpenAPI route test flattened security scopes, so a document requiring
  `mail:read` and `mail:send` together for `/addresses` passed. It now compares one scope list
  per requirement object, one object per scope of the route. Planted `[{"apiKey": ["mail:read",
  "mail:send"]}]`: red (1 of 8 failed).
- Low, `e31893f`: `PATCH /api/v1/messages` and `/api/v1/messages/:id` now send one Hub
  `changed` event after a successful change, so open pages refresh; the session routes are
  unchanged. One event per request, also for 100 ids (pages refresh whole lists on any
  `changed`). Red without it: the single and the bulk notify each removed alone, 1 of 8 failed
  each.
- Pass bar, `16ab2c4`: `worker/test/api-keys.spec.ts` (313 lines) is split into management
  (172 lines) and `api-key-auth.spec.ts` (151 lines), tests unchanged.
- Pass bar, recorded: `worker/src/mail/routes.ts` grew from 304 to 316 lines (p90 242, over it
  before phase B too). The 12 lines are the named handler functions that the session routes and
  `/api/v1/` share (`71d69e5`); splitting the mailbox API across files to stay under p90 would
  separate the queries from the cursor and flag helpers they use.

Timings (dev workstation, the host carrying other work):

| Item | Result | CPU load at start |
| --- | --- | --- |
| `bun run check` before `c405097` | 14.6 s (worker suite 13.33 s) | 32% |
| before `ae2f5c1` | 13.8 s (worker suite 12.63 s) | 26% |
| before `e31893f` | 13.5 s (worker suite 12.38 s) | 12% |
| before `16ab2c4` | 13.8 s (worker suite 12.63 s, 445 tests) | 12% |
| `bun run test:settings` | 10.81, 10.68, 11.31 s (17 tests) | 14%, 37%, 20% |

The first gate run had the worker suite at 13.33 s, over the 13 s "Slowest test package" limit,
at 32% load; at 12% it ran 12.4–12.6 s, and at 3–4% earlier in the session 9.0–9.4 s.

Deferred (added):

- A state-changing request to an `/api/v1/` path that matches no route (for example a trailing
  slash) answers 403 `bad_origin` instead of 404: the CSRF guard runs before routing finds no
  handler. Source: review of phase B (Low). It reveals nothing and changes nothing.

Not verified (added, the reviewer's hypotheses):

- Whether Workers Logs record the `Authorization` header of a request: the Worker never logs it,
  but the platform's request logging was not checked. Check with `wrangler tail` at the first
  deploy.
- `API_LIMITER` is keyed by the full client IP; an IPv6 client can rotate addresses within its
  /64 and multiply its allowance.

## After M6 (owner rulings 2026-11-17)

- M6 merged as PR #10 (`f144d82`) on the owner's go. CI: merge-gate 55 s, browser 43 s, send 38 s,
  settings 34 s (first run of `settings.yml`).
- Limits raised by the owner: merge gate 15 s → 18 s, slowest test package 13 s → 16 s. The
  worker suite ran 12.6–13.1 s at 10–15% load (9–10 s at 3%); 83% of it is vitest transform.
- Next: M7 (operations, backups, deployment docs, three-language README, first deploy; needs the
  owner's `wrangler login` and an explicit go for every production step).


## Settings navigation (owner request 2026-11-17)

- The side navigation is split by view. The mailbox view shows the folders, "Receiving addresses"
  (the per-address filters, renamed from "Addresses"; zh-CN 收件地址, ja-JP 受信アドレス) and one
  "Settings" entry (gear) at the foot. Every `/settings/...` page replaces it with a settings
  navigation: "Back to mailbox", then Mail (Domains, Addresses, Forwarding, Rules), Notifications
  and Account (Security, API keys). The phone menu shows the navigation of the current view.
- `/settings` redirects to `/settings/domains`. No URL changed. The search field stays in the app
  bar on settings pages: removing it would change the app bar, and a search from there opens
  `/search` as before.
- Tests: two cases in `web/test/mailbox.test.ts` (the two navigations, the redirect, the phone
  menu). Ablation: dropping the Settings entry, the view switch, the redirect or the Back target
  turns them red; the English section title turns one assertion red.
- Not verified: the layout by screenshot (the owner checks on local `wrangler dev`).


## M7: backups, Trash clean-up, production config (code and docs done 2026-11-17, PR #12, merge `bfeeaee`; the from-zero deploy is next)

Design: `docs/M7-ops.md` with its owner rulings of 2026-11-17. Risk class High. Phase A is code;
phase B (the three READMEs, `docs/REFERENCE.md`, `docs/RUNBOOK.md`, the README sync check) is a
separate run. Branch `m7-ops` from main at `3e30ed6`. Not pushed, not deployed; no command touched
a Cloudflare account.

### Done (phase A)

- `c2abe35` migration 0015: `backup_exports` (the design's columns plus `parts_json`,
  `alerted_at`, `pruned_at`), `messages.trashed_at` with a partial index; rows already in Trash
  count from the migration.
- `678234f` Trash clean-up (ruling 3): the cron deletes up to 100 messages a run that have been in
  Trash for 30 days, oldest first, through `deleteFromTrash` (`worker/src/mail/trash.ts`), the
  function the manual permanent delete now uses; logs `trash_expired` with a count and writes one
  `trash_expired` audit row. `trashed_at` is set on entering Trash, kept while there, cleared on
  leaving; a Trash rule sets it in the INSERT; a Trash row without a time starts its 30 days at the
  next run. The Trash folder's toolbar says so in three locales (`mail.trashNote`).
- `7378c85` `email()` writes `addressId`, `envelopeFrom`, `envelopeTo`, `receivedAt` as R2 custom
  metadata (addresses cut to 256 characters).
- `c75538a` the daily export (`worker/src/backup/`): the cron's last job; starts at the first run
  after 03:00 UTC; per run at most 1 MiB of SQL or 30 D1/R2 calls; SQL built by D1 with `quote()`;
  `messages_fts` with explicit rowid; oversized rows split by D1 into an INSERT plus UPDATEs of
  16,000 characters, written only as a run's first page; manifest last with sizes, R2 MD5s, row
  counts, highest rowid and the migration name; retention 14 newest plus each month's first for 6
  months, incomplete exports removed after 2 days; pruning once per completed export; alerts
  (`backup_export_failed`, `backup_stale`, one Telegram message a day at most). Bench
  `worker/bench/backup.ts`.
- `fc7805c` `worker/scripts/prod-config.ts`, `worker/deploy.example.jsonc`, `.gitignore` entries,
  `prod-config`, `migrate:prod`, `deploy:prod`, `backup-restore` scripts in `worker/package.json`;
  `worker/scripts/backup-restore.ts` (fetch, verify).
- `801e17c` `scripts/release.ts` (`bun run release <exportId>`) and the REQUIREMENTS rows.
- `0ac6162` tests for the ablation survivors; a redundant cursor move removed.

### Proof (worker suite, real D1 and R2 in workerd)

- `test/backup.spec.ts` (8): coverage of every table and column, red on a planted table and a
  planted column; an export over several runs with no manifest before completion, counts, part
  keys, sizes and R2 MD5s matching, no statement over 90,000 bytes, the 512 K-character draft split
  into UPDATEs (a surrogate pair at a piece boundary), no planted secret and no left-out table in
  any part, the load into a second D1 (`RESTORE_DB`) migrated from scratch equal row for row for
  every exported table, CJK search on the restored FTS rows, `foreign_key_check` empty; a page whose
  cursor update is lost (thrown after the put) repeats without duplicate rows; the byte budget; the
  call budget; an oversized row deferred to the next run with the cursor kept; daily start at
  03:00 UTC and the 48-hour replacement; nothing before migration 0015.
- `test/backup-ops.spec.ts` (4): retention over nine months of daily exports; pruning once per
  completed export, a locked export logged and skipped, the next run not listing again; a failing
  export leaves the other cron jobs running, logs `backup_export_failed` and `cron_job_failed`,
  sends one Telegram message (zh-CN text) and no second one that day; `backup_stale` once a day.
- `test/trash.spec.ts` (5): exactly 30 days deleted, 30 days minus 1 ms and 29 days kept, R2
  object, row and FTS row removed, non-Trash untouched, audit and log; 101 due, 100 deleted oldest
  first; an untimed row stamped; a row restored between select and delete kept; the clock set,
  kept, cleared and set again through the session routes; a Trash rule sets it on arrival.
- `test/inbound.spec.ts` (2 new): the four metadata fields; a 400-character envelope sender cut in
  the metadata, the row keeps it whole.
- `scripts/prod-config.test.ts` (5, `bun run test:scripts`): refusal on another branch, a dirty
  tree, HEAD not at `origin/main`, unknown `origin/main`, no git; the merge; refusal of an unknown
  key, a malformed id, no route, `workers_dev` on, no DB binding.
- Browser: `web/test/mailbox.test.ts` "says in Trash, and only there…" (390 px, no sideways
  scroll); `bun test ./test/mailbox.test.ts` 11 tests green after `vite build`.
- Dry run: `bun scripts/prod-config.ts --local <scratch fake> --print` on `m7-ops` refused with
  exit 1 ("the branch is m7-ops, not main"); without a local file exit 2. `migrate:prod` and
  `deploy:prod` were never run. `bun scripts/release.ts` without or with a bad id: exit 2.

### Local restore drill (2026-11-17, wrangler 4.162 local, CPU load 0%)

Script in the session scratchpad (`m7a/drill.ts`, not committed): a copy of `wrangler.jsonc` with
absolute paths (so no `.dev.vars` was loaded), all state under the scratchpad, metrics and the cf
fetch off (`WRANGLER_SEND_METRICS=false`, `CLOUDFLARE_CF_FETCH_ENABLED=false`), no `--remote`.

- Source: migrations, then every exported table seeded (a 449,388-character draft, CJK, planted
  values in `owner`, `sessions`, `push_subscriptions`, `api_keys`), `wrangler dev --test-scheduled`
  on port 8799, 15 fixtures through `/cdn-cgi/local/email` (the real `email()` and consumer), then
  25 cron runs.
- Export `2026-11-16T1859Z`: complete, 1,218,917 bytes in 13 parts. `backup-restore.ts fetch`
  (local) 12.7 s; `restore.sql` 1,219,412 bytes, longest statement 42,734 bytes, no planted value.
- A dangling `telegram_cards` row planted after the PRAGMA: the import into a fresh database
  (`--persist-to` a second scratch directory, all migrations) took 1.1 s and succeeded, so the
  local `--file` import honours `defer_foreign_keys`, and the clean-up removed the row.
- `backup-restore.ts verify` passed (counts, foreign keys, 15 sampled raw objects); all 14 exported
  tables compared equal row for row; FTS search answered on the restored copy; left-out tables
  empty. Total 99 s.
- Finding: `GET /__scheduled` (the design's drill step 2) returned the SPA, because the assets
  layer answers requests with `Sec-Fetch-Mode: navigate`, which Bun's `fetch` sends. The route
  `/cdn-cgi/handler/scheduled?cron=*/15+*+*+*+*` triggered the cron.

### Numbers (2026-11-17, dev workstation, Ryzen 9 9950X3D, Bun 1.4.4)

| Item | Result | CPU load |
| --- | --- | --- |
| `bun run check` after phase A | 15.2, 15.6, 14.6 s (463 worker tests) | 26%, 23%, 1% |
| `bun run check` at each commit | 12.6, 13.0, 13.4, 14.1, 13.8, 13.7 s | 0–3% |
| Worker suite alone (vitest Duration) | 12.8 s | about 1% |
| `bun worker/bench/backup.ts`, 3 runs | 256 KB messages page p95 0.41–0.54 ms; FTS page 0.08–0.10 ms; 512 K-character draft 1.41–1.58 ms; manifest 0.08–0.09 ms; R2 metadata 0.001 ms | 0–2% |
| The same bench before the D1-side split (JS split) | draft p95 2.4–3.5 ms; 512 KB pages p95 0.6–1.2 ms | 0–2% |
| `bun test ./test/mailbox.test.ts` (web) | 11 tests, 11.2 s | about 2% |

The `email()` addition is one object of four strings, 0.001 ms p95 in the bench; no `email()` CPU
benchmark existed before, and the parse and rules benches are unchanged.

### Ablation

`m7a/ablate.ts` (scratchpad, not committed) applied 56 mutations one at a time, sequentially, to
the worker and ran the backup, backup-ops, trash, inbound and mailbox specs (4.1–5.6 s each, CPU load
0–27% recorded per run); `git status` clean afterwards. 49 red at once; 7 survived. Six got tests in
`0ac6162`, all red on the rerun: the call budget, the stop after a deferred oversized row, keeping
the cursor after empty tables (two hunks), an oversized row under a page after a short row, and a
flag change that does not touch Trash. One survivor was redundant and removed instead (the cursor
move past a vanished oversized row). Web: removing the Trash note turns the browser test red.

Not ablated: the migration's backfill `UPDATE` (the tests migrate an empty database; the cron's
backfill, which is ablated, covers the same rows), the Telegram copy texts, the scripts' main()
file and process handling (their pure parts are tested), `scripts/release.ts`.

### Deviations from the design (decisions taken, open to the owner)

1. Pages of 256 KB and 1 MiB per run (design: 512 KB and 2 MB), from the benchmark: 512 KB pages
   measured 1.2 ms p95. Daily capacity is 96 MiB of SQL; with the 48-hour limit an export can be
   about 190 MiB.
2. A running export is not replaced at the next day's start; it continues and is marked failed and
   replaced only after 48 hours (design text said both "replaced at the next day's start" and
   "a larger database finishes in more than one day").
3. Oversized rows are split by D1 (a recursive CTE with `substr`, which counts characters), not by
   the Worker; pieces of 16,000 characters (at most 64,000 bytes). The JS split cost 2.4–3.5 ms.
   Such a row is written only as a run's first page.
4. The call budget is counted in code (30 per run); the alert and the other jobs are outside it.
5. `backup_exports` adds `parts_json`, `alerted_at` and `pruned_at`; the alert claim lives on the
   rows, and `backup_stale` is logged once a day rather than on every run.
6. Pruning removes only exports that have a row, so after a restore into a fresh database the
   exports already in R2 are never pruned automatically.
7. The cron writes one `trash_expired` audit row per run with the count; `mail_raw_delete_failed`
   now logs a count instead of the message id (it is shared with the cron).
8. `prod-config.ts` compares HEAD with the local `origin/main` ref and fetches nothing.
9. `prod-config.ts` and `backup-restore.ts` are left out of the worker typecheck (no Bun types),
   like the root scripts.
10. The ALTER in 0015 cannot be rerun by hand, as with 0006 and 0010.
11. `settings` joined the test clean-up list (it leaked between tests in one file).
12. The gap tool (rebuild rows from R2 metadata) is not built: the phase A brief listed only the
    metadata write.

### Open questions for the owner

All four were answered by the owner rulings of 2026-11-17 in the review section below.

1. **Approve the proposed numbers**: export page 1 ms p95 (256 KB) and 2 ms p95 (one oversized
   row), 1 MiB or one oversized row and 30 calls per run, 96 MiB a day. Recommended: approve; revisit
   with production `cpuTime` (checklist item 8).
2. **Replacing a stuck export** after 48 hours instead of at the next day's start (deviation 2).
   Recommended: keep.
3. **The gap tool**: the design's proof includes "the gap tool's SQL rebuilds stored rows".
   Recommended: build it before the M7 review (small: list `raw/` after T, skip keys with a row,
   print INSERTs of `stored` rows), in phase B or a short phase A2.
4. **Live pages after the clean-up**: a deleted message stays in an open Trash list until it
   refreshes; the cron does not notify the Hub. Recommended: leave as is.

### Not verified

- Anything on Cloudflare: production `cpuTime` of the cron with an export, R2 `checksums.md5` on a
  string put in production (workerd provides it), D1's compound-select and recursive-CTE limits and
  `json_each` in production D1, the 100,000-byte statement limit and `defer_foreign_keys` in a
  `--remote` import, R2 custom metadata limits with non-ASCII envelope addresses, the Telegram
  alert against the real Bot API.
- Bucket lock: nothing configured; whether R2 bucket locks exist on Workers Free is unverified.
- The success path of `prod-config.ts` main() (write on a clean main), `migrate:prod`,
  `deploy:prod` and `bun run release` were never run; the release's at-export migrations step is
  untested.
- The full browser tiers were not rerun (only `mailbox.test.ts`); no screenshots of the Trash note.
- Restore of an export into a database at an older schema than the export (the export names its
  own columns, so the restore needs the export's migration or later).

### Notes for phase B (documentation)

- RUNBOOK: the drill route is `/cdn-cgi/handler/scheduled?cron=…` (not `/__scheduled`, see the
  drill); run the drill with a copy of the config outside `worker/` or with `--persist-to`, so the
  default local state is untouched; set `WRANGLER_SEND_METRICS=false` and
  `CLOUDFLARE_CF_FETCH_ENABLED=false` for a fully offline drill.
- RUNBOOK: `bun run backup-restore fetch|verify` usage (`--local`/`--remote`, `--persist-to`,
  `--r2-local`/`--r2-remote`, `--r2-persist-to`, `--config`); exit codes 0/1/2; restore B steps use
  it; after a restore into a fresh database, old exports in R2 are not pruned automatically.
- RUNBOOK: `bun run release <exportId>` (owner, signed in, on main).
- README deploy: `cp worker/deploy.example.jsonc worker/deploy.local.jsonc`, fill `database_id`
  and the route; `git pull` before `migrate:prod`/`deploy:prod` (the check uses the local
  `origin/main`); exit 1 means refused.
- Bucket lock (owner, after the first export, only if Free allows it):
  `bun run wrangler r2 bucket lock add melodymail-mail …` with prefix `backups/` and 7 days.
  Incomplete exports younger than the lock then stay until it expires (the prune logs
  `backup_prune_failed` and retries after the next completed export). Never on `raw/`.
- REFERENCE: Trash deletes after 30 days (Time Travel can bring back rows for 7 days, not the raw
  object); events `backup_export_started`, `backup_export_complete`, `backup_pruned` (info),
  `backup_prune_failed` (warn), `backup_export_failed`, `backup_stale` (error), `trash_expired`
  (info); the Telegram alert texts.
- REQUIREMENTS: the README check row under "Enforcement" ("AGENTS.md: Documentation") is phase B.
- `docs/M3-inbound.md` still promises the orphan sweep and Trash clean-up for M7 (design open
  question 3); the comments in code were fixed.

### Review of `f49cbcb` ("FIX FIRST") and owner rulings (2026-11-17)

Owner rulings:

1. The export budgets are approved: pages and the manifest 1 ms p95, the oversized-row page 2 ms
   p95, 1 MiB or one oversized row and 30 calls per run; revisit with production `cpuTime`.
   Recorded in `REQUIREMENTS.md`, "Numbers".
2. Build the gap tool before release (owner-run, local first, a dry run and a report, tested on
   local state). Done, below.
3. Replacing a stuck export after 48 hours is accepted.
4. The cron does not notify open pages after deleting Trash mail.

Fixes (each gate green before its commit):

- Commits `7bc8970` (High), `01c2520` (Medium), `9366865` (Low), `e2ab9f3` (metadata),
  `c3ed905` (gap tool):
  - High: `splitQuery` read the oversized row with `SELECT *`, which leaves out an FTS5 rowid; an
    FTS row over 90,000 bytes (a sent message keeps its whole body as search text) failed with
    `no such column: one.rowid` and stopped every export. Now `SELECT rowid AS "rowid", *`. The
    round trip seeds a 50,000-character FTS body; without the fix it fails with that error.
  - Medium: pruning ran only after a completed export, so failed exports piled up while exports
    kept failing. Marking a stuck export failed now runs a pruning pass in the same run; the next
    run starts the new export. The timeout test checks the parts are gone; it fails without the
    pass, and also when the new export starts in the same run.
  - Low: `deploy` and `db:migrate:remote` in `worker/package.json` now print a refusal naming
    `deploy:prod` / `migrate:prod` and exit 1 without running wrangler (`bun run deploy` at the
    root forwards and refuses). Checked by running all three: exit 1.
  - Hypothesis (a), settled by removing the risk: envelope addresses in the R2 metadata are
    percent-encoded ASCII, cut at a whole character to at most 512 characters. Test with
    `ü@例え.jp` and 200 CJK characters (56 kept); both fail without the change. Bench: 0.002–0.005
    ms p95.
  - Gap tool (`worker/scripts/backup-gap.ts`, `worker/scripts/gap-worker.ts`,
    `worker/src/backup/gap.ts`, `bun run --cwd worker backup-gap`): see the commit message for the
    design. Proof: `test/gap.spec.ts` (a lost row with the sender `o'brien.ü@例え.jp` and a tag
    rebuilt, an object without metadata skipped, a present row skipped, the SQL applied twice
    stores one row, the real consumer parses it); ablation of 8 hunks all red (one after adding the
    apostrophe to the test address). Local drill (`m7a/gapdrill.ts`): 3 late messages into the
    source after export `2026-11-16T1859Z`, a restored copy (restored D1 plus the source's R2)
    had 15 rows; the dry run reported 18 listed, 15 present, 3 to store, in 1.4 s; the SQL
    applied with `wrangler d1 execute --local --file`; a second dry run reported 0. All local,
    metrics and the cf fetch off, temp files in the scratchpad.
- Hypothesis (b), measured, no change: `bun:sqlite` (SQLite in Bun, not D1) with 200
  `messages_fts` rows of 400,008 characters each (trigram index): the page query took 345–369 ms
  and the process peaked at 45 MB (27 MB before the query), the same with `temp_store = memory`;
  3 runs, CPU load 2%. The window does not hold the 200 statements at once. Each such page reads up
  to 500 rows (D1 rows read) and builds their text in D1, which counts against D1, not the Worker.
  Not measured on D1 itself.

Not ablated: `pruneExports` skipping `pruned_at` when called without a completed export (an
UPDATE of `id = NULL` changes nothing either way).

Not verified (added): the gap tool with `--remote` (remote bindings need `wrangler login`); the
gap Worker's listing on a bucket with more than 1,000 objects a month (it follows the cursor);
`decodeURIComponent` of metadata written by anything other than `email()`.

### Notes for phase B (added by the review)

- README: the deploy and update steps still name `bun run deploy` and `db:migrate:remote`, which
  now refuse; use `migrate:prod` and `deploy:prod`.
- RUNBOOK, rollback: a rollback across M7 runs code that does not maintain `trashed_at`. A message
  untrashed and trashed again by that code keeps its old time and can be deleted early after the
  roll-forward. After rolling forward, restart every Trash clock:
  `UPDATE messages SET trashed_at = <now ms> WHERE trashed = 1` (with `wrangler d1 execute`).
- RUNBOOK, gap tool: `bun run --cwd worker backup-gap <exportId|ISO time|ms> <out.sql> --local
  [--persist-to <p>] | --remote --config .wrangler-production.jsonc [--dry-run]`, then
  `wrangler d1 execute melodymail --file <out.sql> ...`; the cron re-enqueues the rows after 15
  minutes. An export id is read to the minute, so objects stored in the export's first minute are
  listed too and skipped when they have a row. Objects stored before M7 are reported, not rebuilt.

### Re-review of `94a9501` (gap tool: two Mediums, Lows) and its fixes

Commit `175bde2`. Each behaviour hunk was ablated one at a time (CPU load 1–5%) and turned its
test red:

- Empty envelope sender (`MAIL FROM:<>`) is rebuilt (was skipped as `bad_metadata`).
- Listing starts 10 minutes before the restore point (`OVERLAP_MS`): an object 9 minutes before is
  rebuilt, one 11 minutes before is not.
- A NUL in an envelope value is skipped as `bad_metadata`; so are an undecodable value, an empty
  recipient and a non-digit number (`""` passes `Number.isSafeInteger`, so the digit check is
  tested with it); a key that is not `raw/YYYY/MM/<uuid>.eml` is `bad_key`.
- A fake bucket of 1,005 objects over two cursor pages gives 1,005 rows.
- `sent/` is listed; a sent copy without a row is reported (`sentNotRebuilt`), never rebuilt, and
  the SQL holds no out row and triggers no fetch and no queue message.
- `--local` without `--persist-to` is refused (exit 2); relative `--persist-to` and `--config`
  resolve against the caller's directory (checked by a dry run with `--persist-to gap` from the
  drill directory: 18 present, 0 to store, 1.4 s, load 5%).
- `parseSince` (hypothesis b): an ISO time needs `Z` or an offset; `2026-11-18T03:00:00` is refused;
  the report prints the restore point in UTC. `scripts/backup-gap.test.ts` (4 tests) covers it and
  `gapConfig` (only DB and MAIL, `remote: true` only with `--remote`); removing the zone check
  turns it red.
- Not feasible: a test that tells `pruneExports(env, now, null)` with and without its guard apart
  (`UPDATE ... WHERE id = NULL` changes nothing); the guard only saves a call.

The sent-mail Medium is answered by stopping, not by a partial row (open question below).

Hypothesis (a), read in `wrangler-dist/cli.js` 4.162 (not run): with `remote: true` bindings,
`startRemoteProxySession` starts a remote-mode dev session whose entry is wrangler's bundled
`ProxyServerWorker` (capnweb) with the remote bindings attached, named by a random UUID unless a
name is given; remote mode uploads it through `POST /accounts/{id}/workers/scripts/{name}/edge-preview`
after `GET /accounts/{id}/workers/subdomain/edge-preview` (a preview session, `workers_dev: true`,
`minimal_mode: true`), not a deployment. So yes: `backup-gap --remote` uploads a temporary preview
Worker to the owner's account. The code also refuses remote bindings under Bun's `fetch` (wrangler
itself runs under Node here). Unverified: whether the preview needs an enabled workers.dev
subdomain and whether it shows in the dashboard.

### Open question (added)

5. **Out rows for mail sent after the restore point.** The design (`docs/M7-ops.md`, "Mail after
   the restore point") rebuilds `out` rows from `sent/` copies. The copy is written before the
   Resend call and holds no status, no Resend id, no idempotency key and no thread key, and the
   Resend events after T are lost with the restore. A rebuilt row would claim "sent" or "failed"
   without knowing; "failed" also invites a manual resend of mail that may have gone out. The tool
   reports these copies and stops. Options: (a) leave it at the report (the owner checks Resend's
   dashboard); (b) rebuild with a new status meaning "unknown after restore" (needs a status,
   reader copy in three locales and no retry path); (c) write the outcome into R2 after each send
   (a second put per send). Recommended: (a) for M7, (c) later if wanted.
   **Owner ruling (2026-11-17): (a).** The design records it as ruling 5; (c) is on the
   deferred list.

### Notes for phase B (added by the re-review)

- RUNBOOK, gap tool: rebuilt rows differ from what `email()` stored: rules are not applied again
  (flags and `trashed_at` are lost; rule forwards already happened), `forward_failed` is 0,
  `addresses.last_received_at` is not updated, the address row must exist (no foreign key), and
  objects left by `forwardInstead` (mail forwarded or bounced while storage failed) come back as
  messages. Sent mail after the restore point is reported only.
- RUNBOOK, gap tool `--remote`: wrangler uploads a temporary preview Worker (its own proxy code)
  to the account for the session; needs `wrangler login`.
- README: must stop naming `bun run deploy` and `db:migrate:remote` before M7 merges (both
  refuse now).

### Third gap-tool review (PASS, four Lows) and fixes

- `parseSince` refused nothing that Date could roll over: `2026-02-30T0300Z` became 2026-03-02,
  moving the restore point two days later. It now rebuilds the date from its parts and refuses one
  that does not round-trip (02-30, 02-29 in 2026, 24:00), an offset beyond ±14:59, and any digit
  run other than 13 digits of milliseconds (`20261118` was 1970-01-01T05:37Z).
- `parseArgs` (extracted from main()) refuses `--local` with `--remote`, a missing out file or one
  starting with `--`, and `--persist-to` or `--config` without a value.
- Correction to the re-review section above: two guards had no distinguishing test then. The
  `=== undefined` no_metadata check is now tested by an object whose `addressId` and `envelopeTo`
  are present but empty (bad metadata, not "before M7"), and the `receivedAt` digit check by
  `receivedAt: ""`.
- Ablation, one at a time: the two gap guards (load 1% and 7%), the round trip, the 13-digit rule,
  both locations, the flag-like out file and the offset range (load 0–3%) each turn a test red.

### Phase B: READMEs, reference, runbook, README check (done 2026-11-17, not merged)

Not pushed, not deployed; no command touched a Cloudflare, Resend or Telegram account. Every
wrangler command in the runbook was checked against `wrangler <cmd> --help` of the installed 4.162
and, where noted, its source (`wrangler-dist/cli.js`).

Commits (each signed, each after a green `bun run check`):

- `bf17218` `scripts/seed-mail.ts` takes `--persist-to <dir>` (the drill seeds its own state).
- `0b55fe4` `README.md`, `README.zh-CN.md`, `README.ja-JP.md` (one structure, identical code
  blocks and link targets), `docs/REFERENCE.md`, `docs/RUNBOOK.md`.
- `47ff24e` setup hints in three locales (6 strings each) and code comments point at the runbook
  or the reference instead of README sections that no longer exist; `docs/M3-inbound.md` no longer
  promises the orphan sweep; `docs/M7-ops.md` records the refusing scripts and the restore B
  correction; the `wrangler.jsonc` database_id comment.
- `60a7fa2` `scripts/check-readme.ts` in the merge gate (`check:readme`), its tests, the
  REQUIREMENTS "AGENTS.md: Documentation" gate.

What each phase-B note became:

| Note | Result |
| --- | --- |
| Drill route `/cdn-cgi/handler/scheduled`, separate state, offline env vars | RUNBOOK "Local restore drill": `--persist-to ~/melodymail-drill/...`, `WRANGLER_SEND_METRICS=false CLOUDFLARE_CF_FETCH_ENABLED=false`, the route and why `/__scheduled` fails |
| `backup-restore fetch\|verify` usage, exit codes, no pruning of old exports after a fresh-database restore | RUNBOOK "Restore from an R2 export" (every flag used, exit codes 0/1/2, the pruning note) |
| `bun run release <exportId>` | RUNBOOK "Release check" |
| README deploy: copy the example, fill id and route, `git pull` first, exit 1 means refused | README steps 4 and 5 in three languages; RUNBOOK "Production config" and Deploy step 5 |
| Bucket lock, 7 days, `backups/` only, delays removal of failed exports | RUNBOOK "Optional: lock recent exports": `r2 bucket lock add melodymail-mail backups-7d backups/ --retention-days 7`, list, remove, consequences |
| REFERENCE: Trash 30 days, Time Travel rows only, backup events, Telegram texts | REFERENCE "Trash" and "Backups" (fields read from the code; texts in three languages) |
| REQUIREMENTS README check row | "AGENTS.md: Documentation" gate `bun run check:readme` |
| `docs/M3-inbound.md` promises the orphan sweep and Trash clean-up | fixed in `47ff24e` |
| README names `bun run deploy` and `db:migrate:remote` (two notes) | removed; README, REFERENCE and RUNBOOK name only `migrate:prod` and `deploy:prod`; RUNBOOK says the old ones refuse |
| Rollback across M7 leaves stale `trashed_at` | RUNBOOK "Trash clocks after a rollback across M7", the `UPDATE` as one copy-pasteable command |
| Gap tool usage, export id read to the minute, cron re-enqueues within 15 minutes, pre-M7 objects reported | RUNBOOK "Recover mail after the restore point" (also explicit zones and refused impossible dates) |
| Rebuilt rows differ from `email()`; sent mail reported only | same section: a list of the differences; the Resend dashboard for sent mail |
| `--remote` uploads a temporary preview Worker | same section |

Proof:

- `bun test scripts/check-readme.test.ts`: 9 tests. Each planted violation exits 1 (a heading
  level, a missing heading, a changed command, a translated comment in a block, a missing block, a
  different link, an extra link); a missing, empty or heading-less file exits 2. On copies of the
  real READMEs in the scratchpad: `### 备份` for `## 备份` exit 1 ("heading levels ... differ"),
  `deploy:prod` changed to `deploy` in ja-JP exit 1 ("code block 4 differs", "code block 7
  differs"), a line removed from a zh-CN block exit 1, a ja-JP link retargeted exit 1 ("link 7 is
  docs/REFERENCE.md"), ja-JP deleted exit 2, zh-CN emptied exit 2, an empty directory exit 2.
- Runbook drill commands run locally (scratchpad `m7b/drill.sh`, metrics and the cf fetch off,
  state under the scratchpad, `wrangler dev` on a config copy with absolute paths so no
  `.dev.vars` was loaded, port 8799): migrations, `seed-mail.ts --persist-to` (fixtures answered
  200), 40 calls to `/cdn-cgi/handler/scheduled`, export `2026-11-17T0317Z` complete (33 rows,
  `restore.sql` 17,795 bytes), `backup-restore fetch` exit 0, migrations and the import into a
  second state, `backup-restore verify` exit 0 ("counts match, no foreign key problem"), and
  `backup-gap --local --dry-run` on the restored state (0 listed). 52 s in all.
- Screenshot: the Trash folder at 1280 px, light, zh-CN, three trashed messages, the note
  "在“已删除”中满 30 天的邮件会被永久删除。" in the toolbar; the built app against the stand-in
  (`web/test/stub-app.ts`), no remote request, no sideways scroll. Saved in the session
  scratchpad, `shots-m7/trash-note-zh-CN.png`.
- Microsoft localization style guides (zh-CN and ja-JP, fetched 2026-11-17) applied: zh-CN
  documentation punctuation (full-width ，。：（） and “” around UI labels), 你 not 您, no em dash,
  a space between CJK and Latin or digits; ja-JP です・ます body text, noun-phrase headings, `[ ]`
  around UI labels, half-width parentheses, a space between full-width and half-width characters
  and none next to 、。 or inside brackets. App labels are the app's own translations; Cloudflare
  dashboard labels stay in English.

Gate (`bun run check`, dev workstation, Ryzen 9 9950X3D): 15.3 s before the commits (load 3%);
14.4 s, 14.2 s and 12.0 s at the first three commits (load not recorded); 11.6 s, a failure and
11.6 s at the last code commit (load 6%, 3%, 2%); 11.6 s before the STATE commit (load 7%). The failure was `test/api-key-auth.spec.ts` "answers
429 after 120 requests from one IP in a minute" (401 instead of 429 on request 121), in code this
phase did not touch; it passed in the runs before and after.

### Deviations and findings (phase B)

1. Restore B as designed cannot run: wrangler 4.162 refuses `d1 migrations apply <name> --remote`
   for a database that is not in the config (read in the source). The runbook switches
   `database_id` in `deploy.local.jsonc` to the new database first, runs `migrate:prod` and the
   import against it, verifies, then runs `deploy:prod`. After the switch,
   `wrangler d1 delete melodymail` would resolve to the new database, so the runbook deletes the
   old one in the dashboard by its id.
2. `d1 create` and `r2 bucket create` offer to write the new resource into the tracked
   `wrangler.jsonc` (default yes), which would make the tree unclean and stop `prod-config`. The
   runbook and READMEs pass `--no-update-config` (read in help and source, not run).
3. A bucket lock on `backups/` also blocks overwrites. A page repeated after an interrupted run
   writes its part key again, so with the lock that export fails and is replaced after 48 hours.
   Inferred from the code and Cloudflare's lock rules; not tested against a real lock.
4. The setup hints in compose and Settings (6 strings in each locale) named README sections that
   no longer exist; they now name `docs/RUNBOOK.md` sections. A visible copy change; no screenshot
   of it was taken.
5. `seed-mail.ts` gained `--persist-to`, so the drill leaves the default local state alone.
6. Flaky test, fixed in the commit after `e278fe3`: the API limiter test above failed once in eight
   gate runs. Cause: the Miniflare rate limiter (`ratelimit-object.worker.js`) counts in fixed
   windows aligned to the clock (`epoch = floor(Date.now() / (period * 1000))`) and starts a new
   count when the epoch changes, so 121 requests that straddle a minute boundary never reach 429.
   Reproduced with a throwaway spec that started the loop 150 ms before a boundary: the 121
   requests took 259 ms and the last one answered 401. The test now waits for the next window when
   less than 3 s of the current one is left, and asserts that the requests stayed in one window;
   it still uses the real binding with the `wrangler.jsonc` limit. 30 sequential runs of
   `bun --bun vitest run test/api-key-auth.spec.ts`: 30 passed in 67 s, CPU load 50% before and 0%
   after.

### Not verified (phase B)

- Every account step of the runbook and READMEs: nothing was run against Cloudflare, Resend,
  Telegram or rclone. Dashboard labels are those of the Cloudflare pages read on 2026-11-17.
- `--no-update-config`, `migrate:prod`, `deploy:prod`, `secret put` and `delete`, `time-travel`,
  `rollback`, `r2 bucket lock`, `backup-gap --remote` and the remote restore path were checked
  against help and source only.
- The rclone commands (from the rclone and Cloudflare docs, including `--backup-dir` and
  `no_check_bucket`); whether bucket locks exist on Free.
- `wrangler dev --test-scheduled --persist-to ... --port 8799` from `worker/` exactly as written:
  the drill ran it with a config copy, to leave `.dev.vars` unread; the other drill commands ran
  as written, with scratchpad paths in place of `~/melodymail-drill`.
- The README translations were not reviewed by a native speaker.
- The full browser tiers were not rerun; only the screenshot script drove the built app.

### Phase B review ("FIX FIRST", three Mediums and Lows) and fixes

Fixed in the commits after `ce1a3bb`:

- M1: the monthly drill on a production export opened two local databases. Wrangler names a local
  D1 database after the config's `database_id`, so migrations and the import with the default
  config and `verify --config .wrangler-production.jsonc` met different databases (exit 2). The
  two `--local` commands now pass the production config too; nothing in the drill writes to the
  account. Re-run below.
- M2: restore B now says the `database_id` switch takes effect only when `bun run prod-config`
  writes the config again, checks it with `grep database_id .wrangler-production.jsonc` before
  anything is written, and stops when `migrate:prod` does not list all 16 migrations. The import
  is its own step, marked as writing into the database the config names.
- M3: `"preview_urls": false` in `worker/deploy.example.jsonc` (`prod-config` already accepts the
  key; `scripts/prod-config.test.ts` now asserts it in the merge), RUNBOOK Deploy step 5, and
  checklist item 19 (workers.dev and Preview URLs off in Domains & Routes).
- M3b: checklist item 4 now drives `AUTH_LIMITER` with 12 POSTs to `/api/auth/login/options` (the
  rate limit runs first; the route counts no failed attempt, so the D1 recovery lockout cannot
  answer instead) and `API_LIMITER` with 125 requests to `/api/v1/addresses`; both expect
  `{"error":"rate_limited"}`. The requests carry `Origin`, or the Worker answers 403 `bad_origin`.
- Lows: `worker/.dev.vars.example` points at RUNBOOK sections; `check-readme.ts` also compares the
  inline code spans of each README as a multiset; the Trash clock reset runs just before the
  roll-forward `deploy:prod`; the new-account recovery adds `rclone copy -M` (and `-M` on the
  monthly sync), the optional secrets and the Resend webhook again, and the gap tool; `vapid` and
  `upload-key` output: paste only the part after `=`; zh-CN "设置令牌" as the app says; checklist
  items 20 to 23 (first release run, a remote gap dry run, the Telegram backup alert, a non-ASCII
  envelope sender); the Time Travel overwrite warning stands above the command.
- Hypothesis (a): `gapConfig` dropped `account_id`; it now keeps it when the config has one
  (test in `scripts/backup-gap.test.ts`), and the RUNBOOK says to set it with several accounts.
- Hypothesis (b): the drill's `wrangler dev` from `worker/` loaded `worker/.dev.vars`. Wrangler
  4.162 skips `.dev.vars` when `--env-file` is given (`getVarsForDev`, read in the source); the
  drill now passes an empty env file.

Proof:

- Drill re-run (scratchpad `m7b/drill2.sh`): the RUNBOOK commands as written from `worker/`,
  including `wrangler dev --env-file <empty>`, with a scratchpad directory in place of
  `~/melodymail-drill`, 78 s. 15 fixtures answered 200; export `2026-11-17T0346Z` complete (17,300
  bytes, 33 rows); fetch, migrations, import and `verify` exit 0 ("counts match, no foreign key
  problem"). The monthly-drill form with a production-shaped config (merged from
  `deploy.example.jsonc` with a made-up id, stored in the scratchpad, fetch from local state instead
  of `--remote`): fetch, migrations, import and `verify` exit 0. The old form (migrate and import
  without `--config`, verify with it): exit 2, as the review found. `wrangler dev` logged loading
  secrets from the empty env file, not `worker/.dev.vars`, and listed no secret binding.
- Gates: 14.8 s, 14.7 s, 14.0 s before the three fix commits (CPU load 10%, 13%, 5%).
- `check-readme`: a dropped and a renamed inline code span each exit 1 (tests); on copies of the
  real READMEs, `UPLOAD_URL_KEY` removed from the zh-CN table exits 1.

Not verified (added): rclone `-M` keeping R2 custom metadata on a local file system (extended
attributes; Windows unknown); the auth and API loops against production; the Telegram backup alert
against the real Bot API.

## First deploy (M7 acceptance, 2026-11-17)

The owner signed wrangler in and handed every further command to the coordinator ("剩下的你自己来吧"),
which overrides the earlier "owner runs every production command". The owner created the Passkey
in `/setup`, set the third-party secrets themselves, and gave the go for each destructive step.

- **Deploy.** `bun run check` passed (14.9 s). Resources created as in the runbook, step 4;
  `deploy.local.jsonc` written; `migrate:prod` applied 0000 to 0015; `deploy:prod` served the
  custom domain. The coordinator generated `VAPID_*`, `UPLOAD_URL_KEY` and `SETUP_TOKEN` and piped
  them to `wrangler secret put` without printing them; the token was deleted after setup.
- **Email Routing.** `wrangler email routing rules update ... catch-all` refuses a Worker action
  ("Catch-all rule only supports 'forward' or 'drop'"), although the API accepts it. Both zones'
  catch-all was switched with `PUT /zones/{zone}/email/routing/rules/catch_all`
  (`{"type":"worker","value":["melodymail"]}`). The runbook's dashboard path (step 8) stays the
  documented way.
- **Migration from the previous service (cloud-mail).** It kept no raw message, only parsed fields
  and attachments, so each kept message was rebuilt as MIME by a one-off script outside the repo
  (scratchpad), parsed with MelodyMail's own `parseSlice`, and loaded as `parsed` rows with FTS
  rows; sent mail became SentCopy JSON plus `uploads`. Owner rulings: skip deleted mail, import
  sent mail, drop SAVING/NOONE rows, single user. Loaded 4 received and 2 sent messages,
  9 uploads, 15 R2 objects (48 MiB); `INSERT OR IGNORE` with deterministic ids, verified twice
  in memory (idempotent, FK clean, every message parsed back). Inline images over the reader's
  2 MiB limit became attachments. Lost: original headers and DKIM, the real Date, the MIME layout.
  The R2 objects carry no custom metadata (`wrangler r2 object put` has no flag for it); only the
  gap tool reads it, and the imported mail predates every restore point. The owner checked the
  mailbox ("全部正常"), then the old Worker, D1, R2 bucket and KV namespace were deleted on the
  owner's instruction.

### Production verification checklist

| # | Result |
| --- | --- |
| 1 | pass: deploy succeeded; `/api/health` 200 `{"ok":true}` |
| 2 | pass: setup once with a real Passkey; `POST /api/auth/setup/options` again answers 409 `already_initialized`; the owner signs in |
| 3 | pass: the owner's session row has an IP and a city |
| 4 | pass, with a finding: sequential loops of 20 and 150 never hit 429. This host's egress alternates between two Cloudflare locations (and sometimes IPv4), and the limiter counts per location. In parallel: auth 23 of 100 answered 429; API 22 of 600 answered 429 (none of 300). The limiter is approximate, as documented |
| 5 | pass: the owner's outside test mail arrived (owner report) |
| 6, 7 | not run: need outside mail to an unadded address and a forward target |
| 8, 16 | not run: need `wrangler tail` during real traffic |
| 9, 14, 17, 20, 21, 22 | wait for time: a week of use, an idle hour, the first export (tomorrow) |
| 10, 11 | not run: Resend not configured yet |
| 12, 15, 18, 23 | not run: need the owner's devices or an SMTPUTF8 sender |
| 13 | partial: the owner connected Telegram; the buttons are not checked yet |
| 19 | pass: the Worker's subdomain API reports `enabled: false`, `previews_enabled: false` |

#### Checklist results added after the first deploy

| # | Result |
| --- | --- |
| 8 | partial: one `wrangler tail` sample. Over 10 ms: `GET /api/auth/state` 11 ms, `POST /api/messages/send` 13 ms, `/api/events` upgrade 14 ms; outcome ok for all, one sample each, cold starts possible. Everything else 1 to 7 ms, cron 4 ms. Watch before acting |
| 10 | partial: a send succeeded and showed "Delivered"; no attachment yet, so the blob fetch is unchecked |
| 11 | pass: two Resend webhooks (`email.sent`, `email.delivered`) answered 200 after `RESEND_WEBHOOK_SECRET` was set |
| 16 | partial: no `Authorization` header and no `sig=` in the tail; no API key request was made |

## Post-launch fixes (owner requests 2026-11-17, branch `post-launch-fixes`)

The owner reported three problems after the deploy: the app is poorly adapted to phones (iPhone 16
Pro, 402x874) with a black iOS status bar, the daily send count reads low, and compose does not
remember recipients.

- **Send quota.** Resend's `x-resend-daily-quota` lags (3 sends, header 1). Each accepted send now
  stores max(header, same-UTC-day count + 1), monthly likewise; a refusal keeps the higher value.
- **Recipient suggestions.** `GET /api/contacts` reads at most 2,000 recent messages through
  `messages_direction_received`, parses at most 30 matching rows per direction, skips Trash and the
  owner's addresses, and ranks by recency. The compose To/Cc/Bcc fields are comboboxes. The address
  scan is linear (two review rounds found quadratic backtracking; "@" is now excluded from both
  parts). Owner approved a 3 ms p95 budget (`bench:contacts`, worst input 1.6 to 1.8 ms).
- **Phones.** Settings index at `/settings`; language and theme as icon buttons in the app bar at
  every width; long values wrap in stacked settings rows with actions below; reader shows Back,
  Reply, Archive, Trash and puts the rest under More (Dark reading as a checkbox item); compose
  keeps Close and Send in the title row as a page; 44 px targets under a coarse pointer
  (`REQUIREMENTS.md`); `viewport-fit=cover`, `black-translucent`, safe-area padding including the
  MobileNav drawer; one `theme-color` kept in sync with the resolved mode; wide HTML mail reflows
  by CSS inside the unchanged sandbox.
- **Owner rulings.**
  1. HTML mail frame: CSS reflow only, fixed height kept. Auto height needs the parent to measure
     the frame, which the sandbox forbids; declined to keep isolation.
  2. Addresses may wrap where they cannot fit (`web/AGENTS.md`, "Values never break", amended).
  3. Browser tier limit 36 s to 42 s (the 402 px phone suite adds about 4.5 to 7 s).
  4. Contacts p95 budget 3 ms.
  5. Phone reader: common actions as icons, the rest under More; Send in the compose top bar.
- **Reviews.** Two fresh-context review rounds on the quota and contacts commits (FIX FIRST twice,
  then PASS), two on the phone commits (FIX FIRST: drawer safe area, Dark reading state; then PASS).
- **Not verified.** A real installed iPhone: painting under the status bar, every safe-area inset,
  the keyboard with Send, and white status-bar text over the light theme's app bar.

### Deferred (post-launch batch)

| Item | Source | Why it waits |
| --- | --- | --- |
| `send_quota.seen_at` can move back when two sends straddle UTC midnight | review 1 (Low) | rare; display only, Resend enforces the real quota |
| `LIKE` folds case for ASCII only in contact matching | review 1 (Low) | SQLite limitation; substring still matches same case |
| Phone star/unread in More have no loading state | review 2 (Low) | cosmetic |
| Compose Send appears after the chunk loads (Suspense fallback) | review 2 (Low) | small layout shift |
| DNS record values (DKIM keys) wrap in stacked settings rows | phone fixes | codes must not wrap; needs a truncate-and-reveal design |
| Menu rows (reader More popover, theme and language menus) not swept for 44 px | reviews 2 and 3 (hypothesis, Low) | the sweep never opens a menu |
| Sign-in pages and desktop app bar have no own test for the icon menus | review 3 (Low) | same shared component as the tested phone app bar |
| Truncated receiving address in the drawer has no touch reveal | phone audit | existed before |
| CPU over 10 ms on three routes in one tail sample | checklist 8 | one sample; watch more logs first |

## M8: mailbox behaviour of a mail client (owner request 2026-11-19, branch `mailbox-ux`)

Design: `docs/M8-mailbox-ux.md` (High: permanent bulk delete, migration 0016, inbound filing).
The owner reported that Trash has no bulk or full delete and the app "does not feel like mail",
and chose four items: bulk delete and Empty Trash, select all matching, phone swipe actions, Spam.

### Owner rulings (2026-11-19)

1. Bulk delete and Empty Trash as planned, both behind a confirmation.
2. Spam filing: Report spam remembers the sender; later mail from that address is filed as spam;
   Not spam forgets it; rules gain "Move to Spam". No content scoring.
3. Swipe: right archives (Move to Inbox, Restore, Not spam in those folders), left trashes;
   in Trash and Spam left does nothing.
4. Select all matching covers folders only, not search results.

### Progress

- Plan written; cross-family plan review running (`cliproxyapi/gpt-6.2-sol`).
- Plan review 1 (`cliproxyapi/gpt-6.2-sol`): FIX FIRST, six Mediums, one Low, a performance note.
  All folded into the plan; sender learning kept under ruling 2 with a Spam senders list.
- Owner rulings 5 (2026-11-19, iPhone 17 Pro screenshot): fix the bottom black band; phone
  Compose as a floating button and pull to refresh; phone bulk bar only in selection mode; phone
  language and theme move to the drawer (supersedes the post-launch app-bar placement on phones).
- Plan review 2: FIX FIRST, eight Mediums, one Low; all folded in. Changes: an insertion sequence
  `seq` (counter table and trigger) replaces rowid; folder PATCH continues by `seq`; audit and
  `remaining` in the delete batch; v1 cannot change Spam rows; sender key from the parsed From
  only; markFailed returns flags; contact scan keeps its window; backup tables appended; pull to
  refresh dropped (gesture conflict on iOS), Refresh stays an icon; Trash folder row on phones.
- Plan review 3: FIX FIRST, five Mediums, one Low; all folded in. Changes: trigger skips an
  explicit `seq`, restore resets the counter, an export restarts if columns change mid-run;
  sender key stored as `from_key` from the structured parse, learned in the same batch only for
  inbound rows that entered Spam; purge returns `hasMore` from an EXISTS probe; list fetches
  pause during loops; v1 PATCH keeps its own ids-only schema; OpenAPI gains `spam`.
- Plan review 4: FIX FIRST, six Mediums. Fixed: sender learning and forgetting read rows before
  the UPDATE in the same batch (only real transitions count); Spam folder test is
  `spam = 1 AND trashed = 0`, rollback to M7 documented; a `changed` event re-checks a listed
  row; sparse-address read budget measured. Closed without code: an M7-finished export after
  0016 restores (named-column INSERTs, trigger numbers the rows). Accepted: a confirm dialog open
  across a Time Travel restore (runbook says close tabs first).
- Plan review 5: FIX FIRST, five Mediums; all fixed. Purge also requires the folder clock at or
  before the dialog's `asOf`; Trash's folder test has no Spam filter; `counters` is not exported
  and restore recomputes it; the sender INSERT names both columns; a `changed` event discards
  in-flight list pages and refreshes the open reader.
- Plan review 6: FIX FIRST, four Mediums. Fixed: purge body carries `asOf` with a strict
  cutoff; whole-folder spam action labelled Move to Spam; consumer filing gets its own Hub event
  `filed`, `changed` keeps its refresh. Accepted: a same-millisecond `asOf` tie; whole-folder
  flag changes act on live membership below the watermark (reversible, as in Gmail).
- Plan review stopped after six rounds; residual items accepted with reasons. Waiting for the
  owner's approval of `docs/M8-mailbox-ux.md` before coding.

### Build (owner approved the plan 2026-11-19)

| Phase | Scope | Agent | Status |
| --- | --- | --- | --- |
| A | worker: migration 0016, seq, transitions, routes, v1, consumer, cron, contacts, backup, measurements | claude-opus-5-5 | done (see "Phase A" below) |
| C | web: phone layout (section 5) and swipe (section 3), worktree | claude-sonnet-5-5 (served, read from the run record) | done, merged |
| B | web: Spam, Delete forever, Empty, select all, filed event, reader refresh, i18n | claude-opus-5-5 | done (see "Phase B" below) |
| R | cross-family code review, ablation check, owner screenshots | after B and C | waiting |

### Phase A progress (worker, branch `mailbox-ux`)

- Migration 0016 done (`891aae2`): seq, counters, trigger, backfill, spam, spam_at, from_key,
  spam_senders, rules.spam, backup_exports.columns; tested on a database holding rows
  (`worker/test/migration-0016.spec.ts`).
- Measurement done before the routes (`worker/bench/folders.d1.ts`, `bun run bench:folders`,
  local D1 in workerd). The first pass found, on the plan's statements and the M7 indexes:
  - every statement of the delete batch walked the whole folder through
    `messages_folder_received` instead of the primary key (dense Trash: up to 25,403 rows read
    per purge call, 657,649 for a complete Empty of 5,000);
  - purge candidates and the hasMore probe sorted the folder instead of reading the clock index;
  - address-scoped calls read the whole folder for an address with one row or none (folder
    PATCH 4,009 rows, purge 6,410);
  - the skewed Inbox list page read 2,058 rows (it walked the 2,000 newest Spam rows);
  - unread counts moved onto the new folder index (6,340 rows instead of 4,175).
  Fixes, all in 0016 or the statements: spam added to `messages_folder_received`,
  `messages_starred_received` and `messages_unread`; partial indexes
  `messages_address_trashed_at` and `messages_address_spam_at`; candidates and probe name the
  clock index (`INDEXED BY`); the delete statements keep the folder test behind a unary plus so
  the planner stays on the primary key; an address-scoped folder PATCH names
  `messages_address_received`; a purge with nothing left writes nothing. After the fixes every
  call is within the budget (numbers in `REQUIREMENTS.md`); no table scan of `messages`.
  The FTS delete (`message_id` UNINDEXED, M4) still reads every search row per call: 5,300 rows
  per purge call on 5,000 messages, 142,500 for a complete Empty. Deferred (see Deferred below).
- Routes done (`19891ac`): transition policy, Report spam / Not spam, folders and counts, bulk
  delete, purge, count route, folder-form PATCH, Spam senders routes, v1, OpenAPI.
- Consumer done (`afec005`): `from_key`, filing listed senders, flags from the last write,
  `filed` Hub event, Spam expiry in the cron.
- Backup done (`d2772b1`): export restart on changed column lists, counter recomputed on restore;
  local restore drill passed (below).
- Benchmark committed (`7264407`) with the budget in `REQUIREMENTS.md`, "Numbers".

### Phase A proof (worker suite, real D1 and R2 in workerd)

- `test/migration-0016.spec.ts` (1): 0016 on a database holding rows; seq in (received_at, id)
  order, counter, trigger numbering later rows (an older received_at included), an explicit seq
  kept, defaults, indexes and trigger present.
- `test/spam.spec.ts` (14): decision 6 (entering Spam, leaving for Trash or Archive, precedence,
  Not spam on a stale archived flag, outbound never Spam); Spam out of Inbox, Starred, Archive,
  search, contacts and their counts, a both-flags row in Trash, threads by folder; the contact
  window; Report spam stores the key with `created_at`, Not spam removes it, a repeated report,
  a sent message and a Trash-and-Spam request add nothing, Not spam outside Spam removes nothing;
  the folder form learns nothing; Spam senders list and Remove; rules with Move to Spam (save,
  update, list, test); v1 reads Spam, cannot change it, refuses `spam` and the folder form; the
  OpenAPI folder enum equals the folders.
- `test/filing.spec.ts` (6): the consumer files a listed sender (`email()` does not), `filed` and
  no push; a long display name keeps the key; a rule-archived message stays; a failed parse
  notifies as before and an archived one as `changed`; a write that changed no row notifies
  nothing and acks; Move to Spam rule on arrival, Trash beats it, Spam beats Archive.
- `test/bulk.spec.ts` (13): seq on both INSERT sites and the count route; 1,200 Inbox rows read in
  three calls; the continuation moves when rows leave; folder, address and watermark bounds;
  malformed folder forms; bulk delete in Trash and Spam with FTS rows, R2 objects and audit, 101
  ids and other folders refused, a moved row kept, a both-flags row skipped by a Spam delete;
  single delete in Spam; purge 100 per call with hasMore and audit, nothing after the last call;
  watermark, address and strict asOf bounds; new mail after a full purge numbered above the
  watermark and kept; malformed purges.
- `test/trash.spec.ts` (+1): Spam expiry after 30 days, a row moved out or into Trash kept.
- `test/backup.spec.ts` (+1 and the round trip): new columns, `spam_senders` and the rule action
  round-trip; the first INSERT after a restore gets max seq + 1; an export started without the
  current column lists is discarded, gets no new part, and the next run starts a new one that
  completes; a running export with the same lists continues.

### Phase A ablation

`m8a/ablate.ts` (scratchpad, not committed) applied 67 mutations one at a time and ran the named
specs (1.8–8.0 s each), restoring the file after each run. 65 went red at once; 2 survived and got
tests, both red on the rerun: the "no row changed" guard in the consumer (the test now also
requires the job to be acked, not retried) and the OpenAPI folder enum (a test compares it with
the folders). Five hunks added later were ablated by hand, all red: the export restart's early
return, the day check skipping a discarded export, and three hunks of the Spam senders routes
(delete, order, audit).

Groups ablated: migration (backfill, counter seed, trigger condition, trigger increment); folder
tests (Inbox, Starred, Archive, Spam); delete condition (Spam test by id, address, watermark,
clock); folder PATCH (watermark, after, next); decision 6 (11 hunks); sender learning (8 hunks);
lists, search, threads, counts, single delete in Spam, contacts; delete audit and hasMore probe;
consumer (from_key, filing, spam_at, Inbox only, `filed`, no push, no-row guard, lowercase key);
rules (7 hunks) and the inbound INSERT (2); v1 (3); backup (restart, column record, restore
counter, exported column and table); OpenAPI enum.

Not ablated, with the reason: `FOLDERS.sent` gaining `spam = 0` and the count route's
`seq <= counter` (no reachable row differs: outbound never enters Spam, and every row has a seq
at or below the counter); the `INDEXED BY` choices, the unary plus in the delete statements and
the skipped batch of an empty purge (plans and rows read only, shown by the benchmark, not by
results); `RESTORE_COUNTER` inside `restoreSql` of `worker/scripts/backup-restore.ts` (a Bun
script with no test; the local drill below ran it and showed counter 17 = max seq).

### Local restore drill (2026-11-19, wrangler 4.162 local)

`m8a/drill.ts` (scratchpad, not committed), the RUNBOOK steps with M8 checks: migrations on a
scratch database, `wrangler dev --test-scheduled` on port 8799 with an empty env file and metrics
and the cf fetch off, the 15 fixtures through `/cdn-cgi/local/email`, then a listed sender and a
Move to Spam rule (filed by the real consumer and `email()`), one message reported by SQL. The
first cron run started an export; its column lists were then cleared (as if M7 code had started
it); the next run discarded it (`columns_changed`) and the one after started
`2026-11-19T1000Z`, complete after 34 runs. `backup-restore fetch` 6.9 s (38 rows, restore.sql
20,483 bytes), import into a freshly migrated database 0.9 s, `verify` passed. messages (id, seq,
spam, spam_at, from_key, trashed, trashed_at), `spam_senders` and the rules' actions compared
equal; restored max seq 17, counter 17, the first INSERT afterwards got seq 18. Total 89.7 s.
The first run of the drill found the restart defect fixed in `d2772b1` (deviation 4).

### Phase A numbers (2026-11-19, dev workstation, Ryzen 9 9950X3D, Bun 1.4.4)

| Item | Result | CPU load |
| --- | --- | --- |
| `bun run --cwd worker bench:folders`, 3 runs | rows identical in each run (`REQUIREMENTS.md`); purge call 31–50 ms, cron run 165–178 ms wall locally; vitest Duration 12.6–13.0 s | 30%, 100%, 96% |
| `bun run check` at `7264407` plus these docs, in a clean worktree, 4 runs | all passed (514 worker tests); 26.6 s (cold transform cache), then 18.0, 16.4, 17.8 s | 73%, 4%, 3%, 2% |
| Worker suite in those runs (vitest Duration) | 23.82 s, then 16.80, 15.24, 16.69 s | as above |

### Deviations (phase A)

1. Indexes beyond the plan's three, from the measurement (the plan asks for an index where a
   query scans or passes the budget): spam added to `messages_folder_received`,
   `messages_starred_received` and `messages_unread`; `messages_address_trashed_at` and
   `messages_address_spam_at` added. Statements name the index (`INDEXED BY`) where the planner,
   without statistics, chose a worse one.
2. A folder PATCH call reads its index range once and sorts it by seq (one pass over the Inbox,
   or over the address's rows), not a page's worth: "highest seq first" needs seq order, and an
   index ordered by seq per folder would add four indexes. The budget is written that way.
3. `GET /api/spam-senders` and `DELETE /api/spam-senders` added (not in the phase A list): the
   plan's Settings list with Remove needs them. Recorded in the plan's session API table.
4. The export restart: `backup_exports.columns` records the lists (the plan did not say where).
   The discarding run does not start the new export; the next run does, so the new id (the start
   minute) cannot equal the discarded one, and a discarded export does not count as the day's.
   The first drill run showed the collision: discarded and restarted in one minute, no export
   for the rest of the day.
5. A From address longer than 254 characters gets no `from_key`.
6. Folder-form Not spam forgets no sender, mirroring folder-form Move to Spam.
7. The single delete answers `409 not_in_trash` for a message outside Trash and Spam (code kept
   for the web client); its audit row moved into the delete batch.
8. The count route reads the counter and the total in one statement rather than a batch.
9. Spam expiry is its own cron job, `expire_spam`, logging `spam_expired`.

### Open questions for the owner (phase A)

1. **FTS delete**: every permanent delete reads the whole `messages_fts` (5,300 rows per purge
   call at 5,000 messages; 142,500 to empty 5,000). Recommended: defer, as the plan says, and
   revisit with production rows read; a fix needs the FTS rowid stored on `messages`.
2. **Gate limits**: with 514 worker tests (463 at M7) the merge gate ran 18.0, 16.4 and 17.8 s at
   2–4% load (limit 18 s) and the worker suite 16.80, 15.24 and 16.69 s (limit 16 s, "Slowest test
   package"), over in two of three runs. Recommended: raise them by the file's method (baseline
   plus 20%): merge gate 21 s, slowest test package 20 s. Not changed without the owner's approval.

### Deferred (phase A)

- The FTS delete scan above (source: the M8 measurement; reason: predates M8, within the free
  quota at this size).
- Rows written by a folder PATCH: about 5 per changed message (the row and its index entries);
  marking 4,000 messages read writes about 20,000 rows of the 100,000 a day Workers Free allows
  (source: the M8 measurement; reason: inherent to a bulk change, not a defect).

### Not verified (phase A)

- Anything on Cloudflare: plans and `rows_read` in production D1, CPU time of the cron and of a
  purge call (local wall time includes I/O), `migrate:prod` of 0016 on the production database
  (backfill and three index rebuilds), the trigger under a `--remote` import.
- The web side of every route (phase B), the `filed` event on a real open page (tests record the
  Hub call only).
- `bun run test:browser` and the other browser tiers were not run (no web change in phase A).

### Phase C notes (branch `mailbox-ux-phone`)

- Built: page background, drawer preferences, phone title row, floating Compose, selection mode,
  Trash folder row, long press and swipe (`web/src/mailbox/useRowGestures.ts`,
  `web/src/mailbox/actions.ts`, `swipeActions`). Spam is one entry in `FOLDER_SWIPES`
  (`{ right: "notSpam" }`) once that action exists; the Trash folder row has a slot for Empty
  Trash (`FolderRow`, `children`).
- Open question for the owner: `bun run test:browser` took 47.4, 50.4 and 48.4 s with the phone
  suite grown by 14 tests (87 in all), over the 42 s limit in `REQUIREMENTS.md`. The host was shared with the
  worker agent (CPU load 39 to 62%), and no base run was taken under the same load.
- Unverified: real iOS Safari (scroll against swipe against long press, `touch-action` on table
  cells, the click Safari may send after a drag, the home-indicator band). The browser suite
  uses Chromium touch events through the DevTools Protocol.
- Decided without the owner: swipe is off in search results (the plan lists folders only); a tap
  on a row in selection mode toggles it instead of opening it.

### Coordinator check after merging A and C (`b50e9a3`, 2026-11-19)

- `bun run check` 3 runs: all passed; 17.4, 20.6, 20.5 s (script's own total); worker suite
  16.05, 19.01, 19.00 s. `bun run test:browser` 3 runs: 87 pass, 0 fail each; `bun test` part
  58.1, 53.6, 51.6 s (excluding the build). CPU load 34 to 91% from other programs on the host
  (PBZ, Steam, HWiNFO64), so none of these is a baseline. Re-measure on an idle host before any
  limit is raised; the browser tier looks over its 42 s limit by more than load explains.
- Phase C's stray `x.bak` in the main checkout was not empty as reported (4,314 bytes); it was
  identical to `useRowGestures.ts` at `9e0bdab` and was deleted after that check.
- Screenshot review (coordinator): phones still show the table header "Message / Date"; the armed
  swipe colour in the light theme is the near-black accent. Both go to phase B / the owner.

### Phase B (web, branch `mailbox-ux`, done 2026-11-19, not reviewed)

Agent: claude-opus-5-5. Commits:

- `04d817d` web: teach the mailbox stand-in the M8 routes
- `490819e` web: add Spam, Delete forever, Empty and select all matching
- `1e7ca48` web: hide the list header row on phones outside selection mode
- `02541b4` web: offer Move to Spam as a rule action
- `62d0012` web: add Settings > Spam senders with Remove

Built (docs/M8-mailbox-ux.md, sections 1, 2 and 4, and the coordinator's header finding):

- Spam below Archive with its unread count, `/spam`, Not spam, Delete forever, star and read
  state, the 30-day note and Empty Spam; Report spam in the bulk bar (phone: More), and in the
  reader for received mail outside Trash and Spam; Move to Spam in whole-folder mode; the Spam
  swipe entry `{ right: "notSpam" }`. The reader in Spam loads no remote images, even ones allowed
  before a `filed` event, and shows Not spam and Delete forever.
- Delete forever on the selection (DELETE /api/messages, 100 ids per call) and Empty Trash /
  Empty Spam (POST /api/messages/purge with the count route's watermark and asOf, unchanged on
  every call) behind the AlertDialog: count, "This cannot be undone", progress, Stop between
  calls. The list drops the ids each call returned and the toast counts them. A call with no
  answer, or a 5xx answer, stops the run, reloads list and counts, and an error toast says the
  result is unknown.
- Select all N (folders only): the offer appears when every loaded row is selected and
  `nextCursor` is set, with the count route's total; whole-folder actions loop the folder-form
  PATCH with `after`/`next`, with progress and Stop in the banner; whole-folder Delete forever
  purges with the mode's count. Unchecking a row, a view change or a reload leaves the mode.
- `useMessageList`: a generation counter; `exclusive` pauses scroll paging, Hub refreshes and
  reloads during a loop and reloads once at its end; answers of fetches begun before or during
  the loop are dropped. `filed` moves the generation, re-reads the message
  (`GET /api/messages/:id`) and drops it from a view it left; a dropped scroll page is fetched
  again from its cursor (the sentinel asks again). The open reader takes the new flags.
- Settings > Spam senders (Mail group, after Rules): GET /api/spam-senders, Remove with
  DELETE /api/spam-senders. Rule editor: Move to Spam beside Move to Trash (`spam`).
- Phones hide the "Message / Date" row outside selection mode (`visibility: collapse`, which
  keeps the fixed table's column widths; `display: none` lost them and pushed every row about
  130 px right, seen in the first screenshots). Swipe colours unchanged (owner decides).
- Strings in en, zh-CN, ja-JP; zh-CN uses the file's terms (“垃圾邮件”, “已删除”, 永久删除).
  Search's empty text now says Spam is not searched either.

Frontend–backend mapping: every new call has its route (`worker/src/mail/bulk.ts`, `spam.ts`,
`routes.ts`). Error levels: refusals (4xx) go through `errorMessage` as error toasts, as before;
an unknown result is an error toast (Astryx has info and error only, and it must stay until read).

### Phase B proof (browser suites, API stand-in `web/test/stub-mailbox.ts`)

`web/test/folders.test.ts` (new, 17 tests, `bun run test:browser`): Spam list, nav order and
count, toolbar, note, no offer without more rows; Report spam from the Inbox (ids PATCH, sender
learned, toast), none in Sent, Not spam (sender forgotten, lands in the Inbox); Report spam from
the reader; sent mail stays in Starred; a Spam message without remote images and with Spam
actions; a `filed` event dropping an Inbox row and switching the open reader (allowed images off);
a dropped scroll page fetched again from the same cursor; Empty Trash with confirmation,
progress, three calls with identical watermark and asOf; Stop between calls (200 of 250 kept
deleted, 50 rows shown); an unanswered call (stop, toast, list reloaded); no list fetch during
the loop, Refresh off, an answer begun before the loop and landing mid-loop discarded; selection
Delete forever dropping only returned ids; whole-folder Delete forever in Spam with the mode's
count, later mail kept; select all then Archive over three folder-form calls with `after`, later
mail not included; Move to Spam label and no sender learned; leaving the mode on uncheck, folder
change, and an address change mid-loop (no list fetch while the call is held, one reload after).
`web/test/mobile.test.ts` (+2 tests, +3 checks): Spam swipe right is Not spam, left does nothing;
header row hidden outside selection mode with column widths kept; Empty Trash in the folder row,
label whole; Report spam last in the reader's More menu; settings list with Spam senders.
`web/test/rules.test.ts` (+2 tests, `bun run test:settings`): Move to Spam after Move to Trash,
saved as `spam: true`, in the summary; Spam senders newest first, Remove, empty state.

### Phase B ablation

`ablate.ts` (scratchpad, not committed) applied each mutation alone, rebuilt `web/dist`, ran the
named test and restored the file from a scratchpad backup. All 47 went red:

| Hunk removed | Red test |
| --- | --- |
| list: generation check on answers; no Hub refresh while paused; exclusive's start bump; no scroll page while paused; Refresh off during a loop | "starts no list fetch during the loop ..." |
| list: no reload fetch while paused; page: reset leaves whole mode | "leaves whole-folder mode when the address view changes" |
| list: reload at the end of a loop; runs: stop between calls; dialog: Stop label | "stops between calls when cancelled ..." |
| list: filed reconcile; reader: filed refresh; reader: allowed images off in Spam | "drops an Inbox row the consumer files into Spam ..." |
| list: filed bumps generation | "fetches a scroll page again from its cursor ..." |
| reader: no Show remote images in Spam; Spam note; toolbar: Not spam, Delete forever in Spam | "opens a Spam message without remote images ..." |
| toolbar: Report spam | "reports spam from the reader" |
| bulk: no Report spam in Sent; actions: Inbox excludes Spam; page: Report spam toast | "reports spam from the Inbox, never offers it in Sent ..." |
| bulk: Not spam button | same test (Not spam part) |
| bulk: Delete forever button | "deletes the selection forever ..." |
| bulk: Move to Spam label | "labels Report spam Move to Spam in whole-folder mode ..." |
| actions: sent mail never enters Spam | "keeps sent mail in Starred ..." |
| actions: Spam swipe | mobile "marks a row in Spam not spam ..." |
| page: unchecking leaves whole mode | "leaves whole-folder mode when a row is unchecked ..." |
| page: whole-mode actions use the folder form; runs: folder PATCH continuation; runs: offer count | "offers all N, then archives the whole folder ..." |
| page: offer only with more rows; Spam 30-day note; shell: Spam in navigation | "lists Spam below Archive ..." |
| page: Empty button; runs: drop deleted ids per call; api: purge sends the dialog's asOf; dialog: progress | "empties Trash after confirmation ..." |
| runs: unanswered call toast | "stops and refreshes the list when a call gets no answer" |
| runs: whole Delete forever uses the mode's count | "purges all of Spam selected with select all ..." |
| page: phone header hidden; css: collapse keeps column widths | mobile "hides the Message and Date header row ..." |
| folder row: button keeps its width | mobile "shows the Trash note as a folder row ..." |
| shell: Spam senders in settings; senders: Remove | rules "lists the remembered senders ..." |
| rules: spam action; spam in the body | rules "saves a rule that moves mail to Spam ..." |

Not ablated, with the reason: the locale strings, the `filed` member of the event type and the
Spam swipe icon (no behaviour of their own; a missing string fails `check:i18n` and the tests
that read the text); `eligible` requiring a folder view (search has no route in the stand-in, and
the Worker's count route refuses a search); the stand-in itself (test code).

### Phase B numbers (2026-11-19, dev workstation, Ryzen 9 9950X3D, Bun 1.4.4)

The host was loaded by other programs; CPU load is the mean of 2-second samples during each run.
Limits are not changed.

| Tier | 3 runs (wall, including the web build) | CPU load | Limit |
| --- | --- | --- | --- |
| `bun run test:browser` (106 tests) | 80.5, 78.5, 76.9 s (`bun test` 77.7, 77.0, 74.6 s) | 54%, 47%, 48% | 42 s |
| base `80ab322`, same host and hour (87 tests) | `bun test` 50.6, 48.9 s (2 runs) | 50%, 59% at start | |
| `bun run test:settings` (19 tests) | 11.5, 11.2, 11.4 s | 31%, 29%, 17% | 13 s |
| `bun run test:send` (10 tests, stand-in changed) | 16.6, 16.6, 16.6 s | 18%, 24%, 20% | 18 s |
| `bun run test:pwa` (11 tests, stand-in changed) | 13.4, 13.4, 13.5 s | 38%, 57%, 61% | 15 s |
| `bun run check` | 20.6, 18.4, 18.3 s, all passed | 70%, 69%, 73% | 18 s |

Bundle (vite build, gzip -6 by `size.cjs` in the scratchpad, both builds on this host): total JS
and CSS 745.1 kB at `80ab322`, 750.0 kB now (limit 770 kB); everything `index.html` references
359.7 kB and 359.8 kB. This script counts more than the "first paint" row of `REQUIREMENTS.md`,
so only the difference is meaningful.

Files above the p90 (242 lines): `web/src/pages/MailboxPage.tsx` 473 (370 before; the loops,
dialog and banner moved to `useFolderRuns.ts`, `DeleteDialog.tsx`, `SelectAllBanner.tsx`, and what
is left is wiring of the page's state); `web/src/reader/Reader.tsx` 280 (245 before);
`web/src/reader/ReaderToolbar.tsx` 259 (one list of actions); tests `folders.test.ts` 484,
`mobile.test.ts` 774, `stub-mailbox.ts` 306 (one route set per file, as the other stubs).

### Deviations (phase B)

1. The phone header row shows in selection mode: it holds the select-all checkbox, the only way
   to reach "select all N" on a phone. Outside selection mode it is hidden.
2. Report spam is not offered in Trash (Trash keeps Restore and Delete forever) nor on mail you
   sent. The keyboard shortcuts are unchanged: `e` in Spam archives, which leaves Spam.
3. A 5xx answer counts as "result unknown" as a network failure does: the Worker's batch may have
   committed before an error was returned. Only a 4xx answer is a known refusal.
4. Empty reads the count when the button is pressed; whole-folder Delete forever uses the count
   read when the mode was entered, so mail filed later is not deleted.
5. Stop (the dialog's Cancel during a run) closes the dialog at once; the call in flight finishes
   and the toast counts it. Refresh is disabled while a run lasts.
6. A failed request also marks the app offline; when the next request succeeds the mailbox
   remounts (M4b behaviour), so after an unanswered call the list loads twice.
7. Spam, Delete forever, Empty and select all are one commit: `BulkBar.tsx` and `MailboxPage.tsx`
   carry all of them and do not split into working steps.
8. Remove in Spam senders asks no confirmation: it is undone by reporting the sender again.
9. The stand-in now answers unread counts and pages of 50 like the Worker; the earlier suites
   pass unchanged except the settings lists (Spam senders added) and the reader's More menu
   (Report spam added).

### Open questions for the owner (phase B)

1. **Browser tier time**: 74.6–77.7 s of `bun test` against 48.9–50.6 s at the base under the
   same load; `folders.test.ts` adds most of it. The 42 s limit was already exceeded after phase
   C. Options: raise the limit, or give `folders.test.ts` its own scheduled tier as
   `test:send` and `test:pwa` have. Not changed here. The merge gate also ran 18.3–20.6 s at
   69–73% load against its 18 s limit (phase A's open question 2).
2. Should Report spam also be offered in Trash (Gmail offers it there)?
3. Is the "Message / Date" row in phone selection mode acceptable (deviation 1)?
4. Swipe colours (coordinator finding b) are untouched and wait for your decision.

### Not verified (phase B)

- The Worker behind these screens: the browser suites run against `stub-mailbox.ts`, written
  from `worker/src/mail` and checked by reading, not against workerd.
- Real iOS Safari and a real phone; touch gestures are Chromium's.
- zh-CN and ja-JP wording by a native reader; screenshots are English only.
- The `filed` event from a real consumer to a real page (tests send it over the stand-in socket).
- Search exclusion from "select all" (no search route in the stand-in).

Screenshots (402x874 touch and 1440x900, light and dark; 32 PNGs, outside the repository):
Spam folder, Spam reader, Empty Trash confirm and progress, select-all offer and whole mode,
Inbox, Settings > Spam senders.

### Code review fixes (four Mediums, branch `mailbox-ux`, 2026-11-19, not reviewed)

Agent: claude-opus-5-5. High risk (permanent delete, restore). Commits:

- `f93d86f` worker: take folder clocks and asOf from the database clock (W1)
- `8740483` worker: refuse mixed-column exports and duplicate seq on restore (W2)
- `11b6d21` web: show the list when a filed event lands during its first load (F1)
- `28e86d0` web: keep a filed row's re-read when a second filed event follows (F2)

What changed:

- W1: `DB_NOW` (`worker/src/mail/folders.ts`, `CAST(unixepoch('subsec') * 1000 AS INTEGER)`)
  sets `trashed_at` and `spam_at` inside the writing statement: flag changes, the consumer's
  sender filing, the inbound rule INSERT and the cron's stamp of untimed Trash rows. The count
  statement reads `asOf` from the same clock, and in Trash and Spam counts only rows whose folder
  clock is strictly before it, purge's own test. D1 runs SQLite 3.47 with workerd's function
  allowlist, which the test pool shares; the function ran there. The 30-day expiry still uses the
  cron's `scheduledTime`.
- W2: `backup-restore.ts fetch` refuses an export whose parts of one table name different INSERT
  column lists (a wholly M7 export passes); `verify` fails on a seq held by two messages. The
  database checks moved into `databaseProblems` so `scripts/backup-restore.test.ts` runs them on
  bun:sqlite. `docs/RUNBOOK.md`, "Spam after a rollback across M8", marks running exports failed
  right after the rollback, with the command.
- F1: an event page that lands on a loading list fills it; an error state is kept.
- F2: the `filed` re-read checks `view`, which only `reload` and the start of `exclusive` move
  (no re-read can start during a loop, events wait). `filed` still moves `generation`.

### Review fixes proof

Each regression test failed before its fix (output in the agent report) and passes after:

| Fix | Test | Red before the fix |
| --- | --- | --- |
| W1 | `worker/test/bulk.spec.ts`, "folder clocks come from the database clock" (3 tests) | late-flag spam_at 60 s before asOf; Trash count 2, expected 1; asOf 1 h after the database clock |
| W2a | `scripts/backup-restore.test.ts`, "refuses an export whose parts of one table have different column sets" | no problem reported |
| W2b | same file, "fails a restore where two messages hold the same seq" | no problem reported |
| F1 | `web/test/folders.test.ts`, "shows the list when a filed event arrives during the first load" | note1 row never rendered (5 s timeout) |
| F2 | same file, "drops both rows when two filed events arrive close together" | note1 row stayed (5 s timeout) |

Ablation (scratchpad `ablate.cjs`, not committed: each hunk removed alone, `web/dist` rebuilt for
web hunks, the named test run, the file restored). All 14 went red:

| Hunk removed | Red test |
| --- | --- |
| flags: trashed_at from DB_NOW | "counts in Trash exactly what purge may delete ..." |
| flags: spam_at from DB_NOW | "keeps rows filed into Spam by writes that land after the count ..." |
| consumer: spam_at from DB_NOW | same |
| inbound: trashed_at from DB_NOW | "counts in Trash exactly what purge may delete ..." |
| inbound: spam_at from DB_NOW | "keeps rows filed into Spam ..." |
| cron: trashed_at stamp from DB_NOW | "counts in Trash exactly what purge may delete ..." |
| count: asOf from DB_NOW | "takes asOf from the database clock, not the Worker's" |
| count: strict clock test in Trash and Spam | "counts in Trash exactly what purge may delete ..." |
| restore fetch: column-set check | "refuses an export whose parts ..."; "reads the column list of the Worker's own INSERT text" |
| restore verify: seq uniqueness | "fails a restore where two messages hold the same seq" |
| list: event page fills a loading list | "shows the list when a filed event arrives during the first load" |
| list: re-read checks view | "drops both rows when two filed events arrive close together" |
| list: reload moves view | "ignores a re-read begun before a refresh" |
| list: exclusive moves view | "ignores a re-read begun before a whole-folder loop" |

Not ablated: the refactor of `verify` into `databaseProblems` (no behaviour change; its count and
foreign key checks are covered by "passes counts that match ..."); the runbook step (docs).

Existing tests changed: three exact equalities of a folder clock to `received_at` or the test's
`Date.now()` became "at or after" (`trash.spec.ts` 2, `filing.spec.ts` 1), since the clock is now
the database's at the write.

### Review fixes numbers (2026-11-19, dev workstation, Ryzen 9 9950X3D, Bun 1.4.4)

CPU load is the mean of samples about every 3 s during each run. Limits are not changed.

| Tier | 3 runs | CPU load | Limit |
| --- | --- | --- | --- |
| `bun run check` (517 worker tests) | 15.0, 15.5, 15.7 s (worker suite 14.0, 14.5, 14.7 s), all passed | 28%, 36%, 30% | 18 s (worker 16 s) |
| `bun run test:browser` (110 tests) | 78.2, 74.6, 72.2 s including the web build, all passed; over the limit as after phase B (open question 1 of phase B) | 6%, 11%, 9% | 42 s |

### Review fixes: not verified

- `unixepoch('subsec')` on production D1 (ran in workerd's test pool only).
- The web stand-in's count route (`web/test/stub-mailbox.ts`) still answers `asOf` from
  `Date.now()` and counts Trash and Spam without the clock test; no browser test depends on it.
- The runbook rollback step was not run against a Worker (no production step).
- A count in Trash now leaves out rows without a clock (from before migration 0015) until the
  cron stamps them; the "select all N" offer in Trash shows that count too, while a folder-form
  PATCH still acts on those rows.

### Owner rulings 6 (2026-11-19, after the screenshots)

1. `web/test/folders.test.ts` moves to its own scheduled tier, like send and PWA; the main
   browser tier keeps its 42 s limit (idle run with it: 72.2 to 78.2 s at 6 to 11% load).
2. Swipe colours: archive green, delete red (the iOS convention), instead of the theme accent.
3. Report spam stays out of Trash.
4. Merge gate (18 s) and worker suite (16 s) limits stay: idle runs were 15.0 to 15.7 s and
   14.0 to 14.7 s; the earlier overruns were on a loaded host.

### Owner rulings 6: work done (2026-11-19, dev workstation, Ryzen 9 9950X3D, Bun 1.4.4)

Five follow-up changes after the rulings, one commit each (red run first, then every behaviour
hunk removed once):

| Change | Commit | Red without the fix | Ablated hunk to red test |
| --- | --- | --- | --- |
| `restore`: read only a part's first INSERT head | `2843ec2` | `scripts/backup-restore.test.ts` "reads only the first INSERT of a part, not a stored value that looks like one" | first-line anchor: that test; `list !== undefined` guard: "accepts an export written wholly by one version, M7 included" |
| list: a failed replacement fetch of a discarded first load shows the error | `5455e5e` | "shows the error state when the replacement of a discarded first load fails" | `.catch` swallow: that test; `loading` condition (always fail): "keeps a shown list when an event's refresh is refused" |
| list: retry the re-read of a filed message | `fdddf53` | "drops a filed row after a failed re-read is retried", "gives up after three retries and leaves the row" | no retry: both; a fourth retry: "gives up ..."; no `view` check after the wait: "starts no retry once a refresh has moved the view" |
| `test:folders` tier | `0ecef1c` | not a fix; `bun run check:requirements` exits 0 | |
| swipe colours | `05c7421` | "paints an armed right swipe green and an armed left swipe red, light and dark" (accent before) | `data-tone` in `SwipeBackdrop.tsx`: that test; the `success` rule in `phone.css`: that test |

The folders tier limit is 48 s: the slowest of 3 runs (39.5 s) plus 20%. Swipe icon contrast
(theme tokens `--color-on-success` on `--color-success`, `--color-on-error` on `--color-error`):
5.02:1 and 5.29:1 light, 6.99:1 and 6.95:1 dark.

Not verified: the `view` check inside the retry loop is only the early exit (the check after
the loop also drops a stale answer); real iOS swipe feel.

Numbers after these changes: `bun run check` 17.3 and 17.6 s, passed (CPU load not sampled on
these two; a first run at 40% load took 20.8 s); `bun run test:browser` (90 tests) 58.9, 58.7
and 56.6 s including the web build, CPU load 22%, 20%, 20%, still over its 42 s limit (not
changed here); `bun run test:folders` (26 tests) 38.4, 38.6, 39.5 and 39.5 s, CPU load 16% to 20%.

### Owner ruling 7 (2026-11-19) and its work

Ruling: the M8 phone gesture tests move out of `bun run test:browser` into the scheduled folders
tier (`bun run test:folders`, `.github/workflows/folders.yml`), so the browser tier is back under
its 42 s limit. Measured before the move: `web/test/mobile.test.ts` alone took 28 s (28 tests),
about 4.5 to 7 s before M8.

Done: ten tests moved from `web/test/mobile.test.ts` to the new `web/test/gestures.test.ts`
(behaviour unchanged): the long press and vertical drag tests (2) and the whole "phone swipe"
group (8: swipe right and left, spring back, list held mid-swipe, swipe colours, reduced motion,
Archive and Trash, Spam). The shared viewport, sample mail and touch helpers are in
`web/test/phone.ts`. The title row, Compose, selection with Select, drawer, folder row, header
row and page background tests stay in `mobile.test.ts` (18 tests).

Tests before and after: `test:browser` 90, now 80; `test:folders` 26, now 36; 116 in all, 116
before.

Numbers (2026-11-19, dev workstation, Ryzen 9 9950X3D, CPU load sampled every 2 s):
`bun run test:browser` 37.4, 36.4 and 37.4 s including the web build, load about 4% (0 to 7%),
under 42 s; `bun run test:folders` 52.4, 51.4 and 52.6 s, load about 3% (0 to 14%). The folders
limit is now 64 s: the slowest of 3 runs (52.6 s) plus 20%, rounded up (48 s before).

### Final code review round and fixes (coordinator, 2026-11-19)

Cross-family review of `2b21d3e..` (`cliproxyapi/gpt-6.2-sol`): FIX FIRST, three Mediums, all fixed
by the coordinator with a test each, red without the fix (ablated by hand):

- A pre-0016 export failed to import in the release drill: `restoreSql` always ended with the
  counter update, and a database at 0015 has neither `counters` nor `messages.seq`. The update now
  runs only when the export's messages carry `seq` (`53261e8`); tests apply the real migrations
  in `bun:sqlite` (`scripts/backup-restore.test.ts`, "restoreSql").
- A changed event's failed refresh could set the error state during a load whose first page a
  filed event discarded, and the filed event's page then left it there. Any list that is not
  ready now takes the page (`3569392`).
- After three failed re-reads a filed row stayed in the Inbox for good. The view now reloads
  once the retries are spent (`f715261`; the test "gives up after three retries and leaves the
  row" became "reloads the view after three failed retries").

Final run at `f715261` (dev workstation, Ryzen 9 9950X3D, Bun 1.4.4): `bun run check` pass,
13.3 s, 517 worker tests, CPU 2%; `bun run test:browser` 80 pass, 40.9 s, CPU 1%;
`bun run test:folders` 37 pass, 51.5 s, CPU 4%.
- Re-review of `f715261`: one Medium. The reload after spent retries cleared an unrelated
  selection and could end on the error screen. Replaced by applying the filed move locally
  (`a8e4eed`): the consumer sends `filed` only after its write moved the message into Spam.
- Re-review of `a8e4eed`: two Mediums. Fixed: a row removed by a filed event stayed selected, so
  a bulk action reached the hidden Spam message (`web: drop rows that leave the list from the
  selection`). Accepted, not designed for: a newer Not spam from a second tab lost to the local
  filed move when all four re-reads fail while the list refresh succeeds; it needs two tabs, a
  failing detail route and a Not spam within the 7 s retry window, and the next refresh corrects
  it. Code review stopped here.

## Narrow HTML mail reader (PR #16)

At `ae4a6aa`, a 402 px WebKit frame measured 672 px of scrollable content for a fixed-width
corporate notice and 652 px for a newsletter. A blocked image in the notice still reserved space.

The reader keeps one table grid and caps widths in the existing narrow-frame media query.
WebKit uses a viewport-length cap because it can ignore a percentage cap on fixed tables. Layouts
that still exceed the frame can scroll inside it. The fix does not reparse or rewrite sender
markup. DOMPurify, the CSP, sandbox permissions and the fixed frame height are unchanged.

Verified in Playwright Chromium and WebKit with both fixtures at frame widths of 320, 368, 402
and 640 px. At 402 px each fixture's scroll width equals the frame width. Removing the WebKit cap
brings back the overflow. Removing the nested cap alone raises the notice's scroll width to
424 px. Separate probes covered placeholder collapse, cell sizing, `<pre>` wrapping, image ratio
and the Chromium text-size-adjust setting. The browser tier runs Chromium only; real iOS Safari
was not verified.

`bun run check` exited 0 in 17.8 s. The Chromium browser suite passed 88 checks in 46.18 s without
rebuilding, above its 42 s limit. An isolated checkout of `ae4a6aa` also took 42.58 s for its 86
checks, before its build time is counted, with host CPU load sampled at 28% before the run. No
limit was changed.

Deferred: the companion CSS generator considered in reader review rounds 7–8. It copied sender
widths and selectors to a second stylesheet. Reconstructing the cascade added complexity and
required parsing the message again in the parent page. Static limits leave those rules intact.

### Merge and deployment (2026-12-02)

PR #16 merged into `main` as `378b2ba` after all six checks passed, with the reader fix as
`ac892e0`. Time Travel bookmark `000005df-00000000-00005135-7ad602f29788475157eed87de74f79d5` was
recorded before migration. The release drill on export `2026-12-02T0300Z` (79 rows, 70,690 bytes
of SQL) applied 0017 to a local copy of production data and verified it. `migrate:prod` then
applied `0017_fts_rowid.sql` to production, and a query showed 20 messages, 20 FTS rows and no
null `fts_rowid`. `deploy:prod` uploaded version `98f1fa6a-0212-4adb-b782-052779771b6f`.

After deployment `https://mail.ihtw.moe/api/health` answered 200 with `{"ok":true}`, the app
shell and its versioned entry asset answered 200, and `sw.js` answered 200.

Not verified: real mail receipt, forwarding, rules, Resend webhook delivery, signed attachment
links, notification delivery, the reader fix on a physical iPhone, and production `cpuTime`.
The browser suites run on Chromium only; WebKit results here come from Playwright, not iOS.

## Fixed-width elements in table cells (branch `reader-fixed-width-in-cells`, 2026-12-02)

After the PR #16 deploy the owner reported the carrier notice still cut off on an iPhone. With the
owner's go, the raw message was read once from production R2 (read-only) and kept outside the
repository. Its two buttons are `<a style="display:inline-block;width:560px">` inside
single-cell tables. A percentage `max-width` does not limit an element's min-content width inside
an auto-layout table cell, and neither does `min(100%, …)`, so each enclosing table grew to about
570 px. The deployed CSS measured 594 px of content in a 368 px WebKit frame and 591 px in
Chromium; the info card sat in the middle of that width, as in the owner's screenshot. The
`ae4a6aa` CSS reproduced the screenshot's three equal columns exactly.

Inside `td` and `th`, non-table, non-replaced elements that set their own width get
`max-width:calc(100vw - 4rem)` in the narrow-frame media query, in every engine. The selector is a
text match: a `width` attribute, or `width` at the start of the inline style or after `;` or a
space, so a value such as `transition-property: width` also matches and only trades the
percentage cap for the viewport cap. Other elements keep the percentage cap, which also follows a
narrower parent block.

Verified with the real message in the built app in Playwright WebKit and Chromium at viewports of
402, 360 and 320 px: the page did not scroll sideways, the frame's scroll width equalled its width,
and no element crossed the frame's right edge. The corporate fixture gained the same button
shape; its test failed without the fix (scroll width 596 px for a 368 px frame) and passed with
it in Chromium, and in WebKit through a temporary local switch of the test browser (the
`text-size-adjust` check skipped there, as WebKit on Windows reports no value). Real iOS Safari
was not verified.

Deferred: in WebKit, nested tables use `calc(100vw - 4em)`, measured in the table's own font size.
The carrier notice's 22 px tables stop about 50 px short of the frame's right edge, which leaves
a gap but no overflow. Found while checking the real message; the fix would change behaviour
that PR #16 verified.

Deferred: an inline `width` declaration that follows a newline or a tab (`display:inline-block;`
then `width:560px` on the next line) matches none of the attribute selectors, so that element
keeps the percentage cap and can still widen its table. Source: cross-family review of this
change (Low). It loses no mail and exposes nothing, so it waits; two more selectors
(`"\a width"`, `"\9 width"`) would cover it.

Review: three rounds by `cliproxyapi/gpt-6.2-sol` through pi, read-only, each PASS. Rounds 2 and 3
ran with a session record, and all 11 assistant messages in it name `gpt-6.2-sol`; round 1 ran
without one, so its served model was not read. Each round raised one Low finding about the docs:
the newline case above (deferred), the image and table exclusions (now stated in
`docs/M4-mailbox.md`), and the selector being a text match (now stated in both documents).

`bun run test:browser` passed 88 tests. Three alternating runs including the build took 50.8,
45.3 and 52.7 s on this branch and 46.9, 50.2 and 48.6 s on `main` (`b8cf1ed`, a separate
worktree), with host CPU load sampled at 4–11% before the series and one pi review running
during part of it. Both sides are over the 42 s limit; no limit was changed.
`bun run check` passed in 16.6 s.

### Merge and deployment (2026-12-02)

PR #17 merged into `main` as `d194f00` after its five checks passed (browser, folders,
merge-gate, send, settings), with the fix as `15d2c10`. On `main`, `bun run check` passed in
15.6 s. Time Travel bookmark `000005ec-00000000-00005135-697c8c606c94080faf5b7c5c386e6f0b` was
recorded. `migrate:prod` reported no migrations to apply, and `deploy:prod` uploaded version
`a1d5e1a6-5321-44cf-9072-79a9ad036e99`.

After deployment `https://mail.ihtw.moe/api/health` answered 200 with `{"ok":true}`, and the app
shell and `sw.js` answered 200. Production served `assets/sentCopy-BnjYrJsP.js`, the chunk that
holds the frame stylesheet, byte for byte as built locally, new rule included.

The owner checked the carrier notice on their iPhone after the update and reported that it
displays correctly (2026-12-02).

## App shell height in an iPhone Home Screen app (branch `ios-standalone-shell-height`, 2026-12-03)

The owner reported a large band under the inbox on their iPhone 16 Pro, in the app installed on
the Home Screen. Cause: iOS 26 reports `100dvh` 62 px short of the 874 px screen in a Home Screen
app with `viewport-fit=cover` and `black-translucent`, so the body colour showed under the
`100dvh` shell (WebKit bug 313800, other projects' reports of the same 62 px). The shell height
is now `--app-shell-height` (`web/src/page.css`): `100lvh` under `(display-mode: standalone)` on
WebKit for iOS (`-webkit-touch-callout`), `100dvh` everywhere else. Risk class Low (styling).

A new phone test reads the rule and checks that the shell follows the variable; it fails with
either hunk removed. Chromium never runs as an iOS Home Screen app, so the fix itself is not
verified until the owner checks it on the iPhone. Not verified: whether `100lvh` covers the band
on the owner's iOS version (one report on WebKit bug 301994 says the band cannot be reached by
the page at all; another project fixed it with `100lvh`), and where `position: fixed` elements
(Compose button, drawer) sit after the change.

### Merge and deployment (2026-12-03)

PR #18 merged into `main` as `75be4a6`, with the fix as `ebb7c26`. Its first browser run failed
in `mailbox end to end > caches authenticated state across folder navigations` (auth state
requested twice, expected once); the rerun of that job passed, and the test passed five times
locally. On `main`, `bun run check` passed in 15.7 s. `worker/deploy.local.jsonc` was missing
again and was rebuilt from `wrangler d1 list` and the live domain. Time Travel bookmark
`0000064d-00000000-00005136-66c78772d62ee5062394dc10c4b054b4` was recorded. `migrate:prod`
reported no migrations to apply, and `deploy:prod` uploaded version
`fe81493c-dfcf-4ca9-b4d9-f8cf82771cf7`. After deployment `/api/health` answered 200 with
`{"ok":true}`, the app shell and `sw.js` answered 200, and the served stylesheet holds both
`--app-shell-height` rules.

The owner checked the Home Screen app on their iPhone after the update and reported that the
band is gone (2026-12-03). So `100lvh` reaches the bottom of the screen there.

### Mailbox test race (branch `test-mailbox-single-load`, 2026-12-03)

PR #18's first browser run failed in `caches authenticated state` with 2 auth state calls for 1.
`open()` in `web/test/mailbox.test.ts` loaded the page and then reloaded it; the first load's
`/api/auth/state` request reached the stub or not depending on timing. `open()` now sets the
viewport and init scripts through `openSession`'s `prepare` hook, so each test loads once. With
the old helper waiting for the first load's auth state response before the reload, the test
failed with the CI message (expected 1, received 2); with the fix the mailbox suite passed three
runs in a row and `bun run test:browser` passed 89 tests.
