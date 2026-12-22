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
    <a href="https://repohive.stashdev.com">Website</a> &nbsp;•&nbsp;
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
| `platform.repohive.stashdev.com` | `/` opens `/dashboard`. Workspace members sign in at `/login` or register at `/signup`. |
| `admin.repohive.stashdev.com` | `/` and workspace pages redirect to `/admin`. The operator login at `/login` accepts email or GitHub and has no registration link. `/signup` redirects to `/login`. |

The workspace sign-in flow keeps a signed-out visit's canonical dashboard path (including the exact `/setup` alias) and query in `/login?r=…`. A successful password sign-in or GitHub callback returns to that workspace path when valid. Existing mobile links may supply a single validated `next` value when `r` is absent. Missing, ambiguous or unsupported return targets fall back to `/dashboard`. GitHub uses Core's existing signed callback and may fall back on query values its URL guard declines (for example percent-encoded backslashes). Already signed-in users who open the workspace login or registration page go to `/dashboard`; new accounts still start in Setup. The separate public website owns its homepage opt-out; the platform root remains a dashboard alias. This change does not alter how Core chooses between a browser's legacy stored bearer and session cookie.

The `admin.` host serves the operator console, sign-in page, framework assets, and API proxy. Middleware adds `X-Robots-Tag: noindex, nofollow`. Core checks its operator allowlist on admin API calls. A non-operator session on this host triggers Core logout and displays **403 — Not an authorized super-admin**. When the hosts share a session, this also revokes that session on the workspace host.

## Setup and Settings

1. In `/dashboard/setup`, connect GitHub and choose which repositories the app can access. **Cloud** uses the operator-configured GitHub App. **Self-Hosted** also supports registering a private app via Manifest or entering its credentials manually.
2. Add an OpenAI, Anthropic, or OpenRouter BYOK key and select a default model.
3. Select a synced repository, configure agents and guardrails, preview the generated files, then deploy. Active Repos also provides per-repository access to this step.

When Core reports GitHub connected, an LLM configured, and an active repository, Setup shows a completion card linking to **Workspace settings** and the primary navigation hides the wizard. In `/dashboard/settings`, manage installation access, sync repositories, rotate provider keys, change models, and manage workspace preferences. Runs, logs, approvals, rollbacks, plans, and billing remain under `/dashboard`.

On wide desktops the sticky right rail holds the plan-aware Kill Switch and the three setup statuses. Each status links to its setup step or management page. On smaller screens the same controls appear beneath the main content.

## Deployment configuration

| Setting | Where | Purpose |
| --- | --- | --- |
| `API_INTERNAL_URL` | Next.js | Core origin for the same-origin `/api/*` proxy and operator session checks. Defaults to `http://api:8000`. Set it when building and serving. |
| `NEXT_PUBLIC_API_URL` | Next.js build | Leave empty for same-origin API calls. |
| `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_DOCS_URL` | Next.js build | Optional public website and documentation origins. |
| `DASHBOARD_URL`, `API_PUBLIC_URL` | Core | Public workspace and callback origins. Use HTTPS in Cloud. |
| `CORS_ORIGINS` | Core | Include both full origins, e.g. `["https://platform.repohive.stashdev.com","https://admin.repohive.stashdev.com"]`. Core validates the absolute OAuth `return_to` against allowed origins. Admin sign-in requests its own origin plus `/admin`. |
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
curl -sSI -H 'Host: admin.repohive.stashdev.com' http://127.0.0.1:3001/dashboard
curl -sSI -H 'Host: platform.repohive.stashdev.com' http://127.0.0.1:3001/
```

After an update to the sibling Core contract, regenerate the client types.

```bash
pnpm dlx openapi-typescript@7.13.0 ../core/packages/contracts/openapi.json -o src/lib/api-types.ts
```

## S0 authenticated design reference

The Platform routes `/reference/uic` and `/reference/style` are off unless
`REPOHIVE_REFERENCE_ORIGIN` is explicitly set at runtime to the exact normal
Platform HTTPS origin. A numeric HTTP loopback origin is accepted for
isolated tests. Both views verify the normal Core-issued session cookie on
the server; bearer-only and service/development fallback sessions do not
unlock them. No session-cookie scope changes are needed. New sign-in
returns are limited to these two pages, not bundle assets.

The two page navigations are verified before redirect/render and in the server page. The component view launches `/reference/uic/book/index.html`. It requires a
separately approved, immutable read-only mount **outside this app** with
`manifest.json` and `site/`, and independently pinned values:

- `REPOHIVE_REFERENCE_STORYBOOK_ROOT`: absolute, canonical mount root.
- `REPOHIVE_REFERENCE_MANIFEST_SHA256`: SHA-256 of the verified manifest bytes.
- `REPOHIVE_REFERENCE_SOURCE_COMMIT` and `REPOHIVE_REFERENCE_SOURCE_TREE`:
  the exact verified `repohive/libs` build source.

Do not put Storybook files in `public/`, Next static output or a CDN. Every
bundle file request rechecks Core, its exact manifest path, and size/digest.
This uses the existing Core `/me` verification; the extra calls should be
measured on S0 before any expansion. Same-origin Storybook script is treated
as trusted Platform code; use approved build inputs only, never arbitrary
uploaded stories. Rollback is to remove the reference origin/mount settings,
not to widen cookies, expose static files, or relax the bundle policy.

The Styles view uses the public MIT CSS pattern snapshot from
`repohive/docs@c7d99c125269df7cd7a26a3a19e8d5e48fb26ab2` (under
`src/styles/repohive-design/patterns.css`). It is bundled with the app;
the Styles route is an authenticated reference, not a runtime CSS CDN.

## Optional server-side Platform sign-in entry

Set `REPOHIVE_PLATFORM_AUTH_ENTRY_ORIGIN` to the exact normal Platform
HTTPS origin to opt in. It is unset by default and independent of the S0
component reference settings. The isolated CI fixture uses a trusted
loopback TLS proxy and synthetic Core response; never use a fixture cert
for deployment.

The shortcut only covers ordinary document GET and HEAD requests to
`/login` and `/signup`. A verified existing Core cookie redirects to the
same-origin `/dashboard`; no cookie is minted or widened. A missing,
expired, invalid or unknown session leaves the regular form behavior.
Background requests and `r`, `next`, `error` or exact `redirect=false`
query parameters skip this new shortcut. The existing verified reference
return still handles its two allowed document targets separately.
Admin routing, sign-in/sign-up submission, setup after a new signup, and
the existing GitHub OAuth callback do not change.

This setting does not enable a server redirect on the separate marketing
homepage or alter its existing `redirect=false` behavior. In particular,
a host-only Platform cookie is not available to the marketing server.
