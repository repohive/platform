# RepoHive Platform (platform.repohive.stashdev.com)

Logged-in control plane for **RepoHive** built with Next.js 16 (App Router, React 19, TypeScript, Tailwind CSS).

## Routes
- `/` → redirects to `/dashboard`
- `/login`, `/signup` — authentication
- `/dashboard` — workspace overview & Hive controls
- `/dashboard/setup` — 1-click GitHub App Manifest & repository onboarding wizard
- `/dashboard/repos`, `/dashboard/runs`, `/dashboard/runs/[id]`, `/dashboard/plans`
- `/dashboard/logs`, `/dashboard/rollbacks`, `/dashboard/approvals`
- `/dashboard/billing`, `/dashboard/settings`

## Same-Origin API Proxy
`next.config.ts` proxies `/api/:path*` to `API_INTERNAL_URL` (default `http://api:8000`), while `NEXT_PUBLIC_API_URL` defaults to `""` so HTTP-only session cookies and GitHub webhooks operate cleanly under `https://platform.repohive.stashdev.com`.

## Local Development

```bash
pnpm install
API_INTERNAL_URL=http://localhost:8000 pnpm dev
```
