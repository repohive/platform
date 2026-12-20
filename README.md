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
