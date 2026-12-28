<div align="center">
  <picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/banner-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="assets/banner-light.svg" />
  <img alt="RepoHive — Autonomous multi-bot GitHub repository maintenance" src="assets/banner-light.svg" width="560" />
</picture>
  <h1>RepoHive Platform</h1>
  <p><strong>Control-plane web app for repository onboarding, live agent runs, approvals, rollbacks, and billing.</strong></p>
  <p>
    <a href="https://platform.repohive.stashdev.com"><img alt="platform.repohive.stashdev.com" src="https://img.shields.io/badge/platform.repohive.stashdev.com-C23E1B?style=flat-square&logo=googlechrome&logoColor=F7F5F0" /></a>
  <a href="https://github.com/repohive/platform/actions"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/repohive/platform/ci.yml?branch=main&style=flat-square&label=CI&labelColor=181816" /></a>
  <a href="https://github.com/repohive/platform/blob/main/LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-181816?style=flat-square&labelColor=181816" /></a>
  <a href="https://github.com/apps/repohive"><img alt="RepoHive GitHub App" src="https://img.shields.io/badge/GitHub%20App-RepoHive-181816?style=flat-square&logo=github&logoColor=F7F5F0" /></a>
  </p>
  <p>
    <a href="https://repohive.stashdev.com/?redirect=false">Website</a> &nbsp;•&nbsp;
    <a href="https://platform.repohive.stashdev.com">Platform</a> &nbsp;•&nbsp;
    <a href="https://docs.repohive.stashdev.com">Docs</a> &nbsp;•&nbsp;
    <a href="https://github.com/apps/repohive">GitHub App</a>
  </p>
</div>

---

Logged-in control plane for **RepoHive** built with Next.js 16 (App Router, React 19, TypeScript, Tailwind CSS).

## Workspace and operator hosts

Both hosts serve the same Next.js build. Configure DNS and TLS for both and preserve the original `Host` header at the reverse proxy.

| Host | Entry points and access |
| --- | --- |
| `platform.repohive.stashdev.com` | `/` opens `/dashboard`. Workspace members sign in at `/login` or register at `/signup`. `/admin` and `/admin/*` return 404. |
| `admin.repohive.stashdev.com` | Serves the operator console directly at root paths: `/` (overview), `/tenants`, `/tenants/[id]`, `/contacts`, `/runs`, and `/audit`. The operator login at `/login` accepts email or GitHub and has no registration link. `/signup` redirects to `/login`. `/admin` and `/admin/*` return 404 and are not redirected. |

The workspace sign-in flow keeps a signed-out visit's canonical dashboard path (including the exact `/setup` alias) and query in `/login?r=…`. A successful password sign-in or GitHub callback returns to that workspace path when valid. Existing mobile links may supply a single validated `next` value when `r` is absent. Missing, ambiguous or unsupported return targets fall back to `/dashboard`. GitHub uses Core's existing signed callback and may fall back on query values its URL guard declines (for example percent-encoded backslashes). Already signed-in users who open the workspace login or registration page go to `/dashboard`; new accounts still start in Setup. The separate public website owns its homepage opt-out; the platform root remains a dashboard alias. This change does not alter how Core chooses between a browser's legacy stored bearer and session cookie.

The `admin.` host serves the operator console at root paths, the sign-in page, framework assets, and API proxy. Signed-out visits to `/` or a console section go to `/login?r=…` with that root path, and a successful sign-in returns there (or to `/`). Signed-in operators who open `/login` go to `/`. Middleware adds `X-Robots-Tag: noindex, nofollow`. Core checks its operator allowlist on admin API calls. A non-operator sees a local 403 denial and keeps their workspace session. Explicit logout is still available.

## Setup and Settings

1. In `/dashboard/setup`, connect GitHub and choose which repositories the app can access. **Cloud** uses the operator-configured GitHub App. **Self-Hosted** also supports registering a private app via Manifest or entering its credentials manually.
2. Add an OpenAI, Anthropic, or OpenRouter BYOK key and select a default model.
3. Select a synced repository, configure agents and guardrails, preview the generated files, then deploy. Active Repos also provides per-repository access to this step.

When Core reports GitHub connected, an LLM configured, and an active repository, Setup shows a completion card linking to **Workspace settings** and the primary navigation hides the wizard. In `/dashboard/settings`, manage installation access, sync repositories, rotate provider keys, change models, and manage workspace preferences. Runs, logs, approvals, rollbacks, plans, and billing remain under `/dashboard`.

On wide desktops the sticky right rail holds the plan-aware Kill Switch and the three setup statuses. Each status links to its setup step or management page. On smaller screens the same controls appear beneath the main content.

## Console pages

| Route | Purpose |
| --- | --- |
| `/login`, `/signup` | Email or GitHub sign-in and registration. `/login` also offers **Sign in with SSO (SAML 2.0)** by work email. |
| `/forgot-password`, `/reset-password` | Request a password-reset email and choose a new password from the emailed link (`/reset-password?token=...`). |
| `/invite/[token]` | Accept a workspace invite link and join the workspace with the invited role. |
| `/dashboard/setup` | Guided Setup Wizard: GitHub App, BYOK LLM key, repositories, and setup pull request. |
| `/dashboard`, `/dashboard/runs`, `/dashboard/runs/[id]` | Overview, run list, and run detail with steps, logs, and session-verified approve/reject. |
| `/dashboard/repos` | Active repositories, per-repo pause, and bot configuration. |
| `/dashboard/logs` | Live log stream (continuous SSE) and GitHub webhook deliveries with 1-click replay. |
| `/dashboard/approvals` | Human approval queue for writes held by `requireWriteApproval`. |
| `/dashboard/rollbacks` | Write receipts and 1-click rollback with `close_pr_delete_branch`, `revert_merged_pr`, or `restore_policy`. |
| `/dashboard/plans` | Plan & Build board. |
| `/dashboard/alerts` | Slack and Discord incident alert channels, event filters, and test delivery. |
| `/dashboard/schedules` | Cron maintenance schedules with timezones, enable/disable, and Run Now. |
| `/dashboard/team` | Workspace members, roles (owner, maintainer, viewer), and invite links. |
| `/dashboard/billing` | Plan cards, Stripe Checkout and Billing Portal (Cloud), beta program, and entitlements matrix. |
| `/dashboard/settings` | Tabs for account, GitHub, LLM keys, runtime, **Custom Runner** (per-workspace Docker, ECS, or E2B sandbox driver), **SSO & SCIM** (SAML IdP configuration and SCIM tokens), and danger zone. |
| `/`, `/tenants`, `/tenants/[id]`, `/contacts`, `/runs`, `/audit` | Super-admin operator console, served only on the `admin.` host at these root paths. `/admin` returns 404 on every host. |

## Deployment configuration

| Setting | Where | Purpose |
| --- | --- | --- |
| `API_INTERNAL_URL` | Next.js | Core origin for the same-origin `/api/*` proxy and operator session checks. Defaults to `http://api:8000`. Set it when building and serving. |
| `NEXT_PUBLIC_API_URL` | Next.js build | Leave empty for same-origin API calls. |
| `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_DOCS_URL` | Next.js build | Optional public website and documentation origins. |
| `DASHBOARD_URL`, `API_PUBLIC_URL` | Core | Public workspace and callback origins. Use HTTPS in Cloud. |
| `CORS_ORIGINS` | Core | Include both full origins, e.g. `["https://platform.repohive.stashdev.com","https://admin.repohive.stashdev.com"]`. Core validates the absolute OAuth `return_to` against allowed origins. Admin sign-in requests its own origin plus `/` (or the requested root console path). |
| `AUTH_COOKIE_DOMAIN` | Core | Set to `.repohive.stashdev.com` for shared HTTPS sessions. Leave unset for host-only cookies in local development. |
| `REPOHIVE_ADMIN_EMAILS`, `REPOHIVE_ADMIN_LOGINS` | Core | Operator allowlists, supplied as comma-separated values or JSON arrays. |
| `SELF_HOSTED` | Core | Set to `false` for Cloud or `true` for the self-hosted app registration options. |

Configure GitHub sign-in credentials and the Cloud GitHub App on Core using its environment reference. For organization installations, enable **Request user authorization (OAuth) during installation** in the GitHub App and set its first user authorization callback and Setup URL to the public `/api/v1/github/install/callback` endpoint. Keep credentials in the backend secret store.

## Local development

Use Node.js 22 and pnpm 10.32.1. Start Core on port 8000, then run the following in this repository.

```bash
pnpm install --frozen-lockfile
export API_INTERNAL_URL=http://127.0.0.1:8000
pnpm dev
```

Open `http://localhost:3001` for the workspace or `http://admin.localhost:3001/login` for operator sign-in. For local GitHub OAuth, configure Core's public callback URL and include the exact operator origin and port in `CORS_ORIGINS`.

```bash
pnpm exec tsc --noEmit
pnpm build
mkdir -p .next/standalone/.next
cp -R .next/static .next/standalone/.next/
HOSTNAME=127.0.0.1 PORT=3001 node .next/standalone/server.js
```

To check host routing locally, send a Host header to the running build.

```bash
curl -sSI -H 'Host: admin.repohive.stashdev.com' http://127.0.0.1:3001/
curl -sSI -H 'Host: admin.repohive.stashdev.com' http://127.0.0.1:3001/runs
curl -sSI -H 'Host: admin.repohive.stashdev.com' http://127.0.0.1:3001/admin
curl -sSI -H 'Host: platform.repohive.stashdev.com' http://127.0.0.1:3001/admin
curl -sSI -H 'Host: platform.repohive.stashdev.com' http://127.0.0.1:3001/
```

After an update to the sibling Core contract, regenerate the client types.

```bash
pnpm dlx openapi-typescript@7.13.0 ../core/packages/contracts/openapi.json -o src/lib/api-types.ts
```

## Authenticated design reference

Set `REPOHIVE_REFERENCE_ORIGIN` to the exact Platform HTTPS origin. A numeric
HTTP loopback origin is accepted for isolated tests. The reference is disabled
without this setting. Only the following pages are accepted as login returns.

- `/reference` is the hub page (**References**) linking to UI Components and Pattern.
- `/reference/uic` embeds the private Storybook (Business and Generic components with autodocs).
- `/reference/pattern` is the Pattern library: CSS classes (formatted `:root` variables and every `.rh-*` class with search, copy and JSON/CSS download), plus Design (Colors, Typography, Layout, Fonts) and Styling (Center elements, Helpers, Layouts, Text manipulation) sections selected with `?tab=`.
- `/reference/style` redirects to `/reference/pattern?tab=colors`.

The Pattern library reads `repohive-reference-catalog.json` from the private libs
bundle, so it shows the latest `repohive/libs` main before an npm release. When no
published catalog is present it falls back to the installed `@repohive/styles`
and `@repohive/tokens` packages.

Middleware and each page verify a Core session cookie. Bearer-only and fallback
sessions cannot open the reference. Every Storybook file request rechecks the
session, manifest path, size and digest. Keep the bundle out of public assets,
Next static output and CDNs. Treat same-origin stories as trusted Platform code.

The Platform deployment uses `ops/reference/compose.yml`. The private library
workflow tests against a pinned Platform revision. On main it submits the
verified archive to `/reference/publish`. The receiver verifies the GitHub
Actions identity and digest before switching `current.json` atomically.
Platform reads `REPOHIVE_REFERENCE_RELEASES` from a read-only volume. A failed
upload leaves the previous release active. To roll back a bad story, revert
the library change on main and let the same checks publish the revert.
Disable the reference by unsetting the origin and redeploying Platform.

Isolated tests can instead set `REPOHIVE_REFERENCE_STORYBOOK_ROOT` to a
canonical external directory with `manifest.json` and `site/`. Supply
`REPOHIVE_REFERENCE_MANIFEST_SHA256`, `REPOHIVE_REFERENCE_SOURCE_COMMIT`
and `REPOHIVE_REFERENCE_SOURCE_TREE` from the verified build.

## Optional server-side Platform sign-in entry

Set `REPOHIVE_PLATFORM_AUTH_ENTRY_ORIGIN` to the exact normal Platform
HTTPS origin to opt in. It is unset by default and independent of the
component reference settings. The isolated CI fixture uses a trusted
loopback TLS proxy and synthetic Core response; never use a fixture cert
for deployment.

The shortcut only covers ordinary document GET and HEAD requests to
`/login` and `/signup`. A verified existing Core cookie redirects to the
same-origin `/dashboard`; no cookie is minted or widened. A missing,
expired, invalid or unknown session leaves the regular form behavior.
Background requests and `r`, `next`, `error` or exact `redirect=false`
query parameters skip this new shortcut. The existing verified reference
return still handles the allowed reference documents separately.
Admin routing, sign-in/sign-up submission, setup after a new signup, and
the existing GitHub OAuth callback do not change.

This setting does not enable a server redirect on the separate marketing
homepage or alter its existing `redirect=false` behavior. In particular,
a host-only Platform cookie is not available to the marketing server.


## Using the console

1. Sign in at [`/login`](https://platform.repohive.stashdev.com/login) or create a workspace at [`/signup`](https://platform.repohive.stashdev.com/signup).
2. Complete `/dashboard/setup`: connect GitHub, add your own LLM key, and deploy the bots to repositories within your plan's allowance.
3. Trigger bots from GitHub with slash commands such as `/fix` or `/repohive fix` on an issue or pull request.
4. Operate from `/dashboard`: runs, logs, approvals, rollbacks, the Plan & Build board at `/dashboard/plans`, and plans and entitlements at `/dashboard/billing`.

`/dashboard/billing` shows the plan cards, the beta program, and the live entitlements matrix resolved by Core. On RepoHive Cloud, plan cards start Stripe Checkout through `POST /api/v1/billing/checkout`, and **Manage subscription** opens the Stripe Billing Portal through `POST /api/v1/billing/portal`. On Self-Hosted, Stripe is disabled and the page says so. The dev plan switcher appears only when Core runs outside production.

## Checks

```bash
node --experimental-strip-types --test tests/return-path.test.mjs tests/server-workspace-session.test.mjs tests/repository-allowance.test.mjs
pnpm exec tsc --noEmit
pnpm build
node --test tests/reference-gate.test.mjs
node --test tests/server-workspace-entry.test.mjs
```

## Shared design libraries

Platform installs exact public npm versions: `@repohive/tokens@0.1.1`, `@repohive/styles@0.1.1`, and `@repohive/ui-components@0.2.1`. Keep `package.json`, `pnpm-lock.yaml`, and `.repohive-release.json` together when upgrading or rolling back.

## Related repositories

[`repohive/core`](https://github.com/repohive/core) (API and workers) · [`repohive/site`](https://github.com/repohive/site) · [`repohive/docs`](https://github.com/repohive/docs) · [`repohive/mobile`](https://github.com/repohive/mobile) · [organization profile](https://github.com/repohive)

## License

[MIT](LICENSE) © 2026 RepoHive
