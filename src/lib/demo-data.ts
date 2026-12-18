import type { components } from "./api-types";

export type AgentName = components["schemas"]["AgentName"];
export type RunStatus = components["schemas"]["RunStatus"];
export type AgentRun = components["schemas"]["AgentRunDTO"];
export type RunStep = components["schemas"]["RunStepDTO"];
export type Repository = components["schemas"]["RepositoryDTO"];
export type RepoPolicy = components["schemas"]["RepoPolicy"];
export type PlanItem = components["schemas"]["PlanItemView"];
export type Plan = components["schemas"]["Plan"];
export type Entitlements = components["schemas"]["Entitlements"];

export type UsageView = components["schemas"]["UsageView"];

export const ALL_AGENTS: AgentName[] = [
  "triage",
  "fix",
  "review",
  "rebase",
  "bump_deps",
  "plan",
  "build",
];

export const DEMO_REPOS: Repository[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    tenant_id: "00000000-0000-0000-0000-000000000001",
    installation_id: "22222222-2222-4222-8222-222222222221",
    github_id: 900101,
    full_name: "imTusharsingh/reelforge",
    default_branch: "main",
    is_private: true,
    enabled: true,
    paused: false,
  },
  {
    id: "11111111-1111-4111-8111-111111111112",
    tenant_id: "00000000-0000-0000-0000-000000000001",
    installation_id: "22222222-2222-4222-8222-222222222221",
    github_id: 900102,
    full_name: "imTusharsingh/vantaforge",
    default_branch: "main",
    is_private: false,
    enabled: true,
    paused: false,
  },
  {
    id: "11111111-1111-4111-8111-111111111113",
    tenant_id: "00000000-0000-0000-0000-000000000001",
    installation_id: "22222222-2222-4222-8222-222222222221",
    github_id: 900103,
    full_name: "imTusharsingh/repohive",
    default_branch: "main",
    is_private: true,
    enabled: true,
    paused: false,
  },
];

export const DEMO_POLICY: RepoPolicy = {
  version: 1,
  verify: {
    setup: "uv sync --all-packages --dev",
    commands: ["uv run ruff check .", "uv run pytest -q"],
    timeoutSec: 600,
  },
  triggers: {
    commands: {
      "/repohive triage": "triage",
      "/repohive fix": "fix",
      "/repohive review": "review",
      "/repohive rebase": "rebase",
      "/repohive plan": "plan",
      "/repohive build": "build",
    },
    labels: {
      "agent:fix": "fix",
      "agent:triage": "triage",
    },
    allowedActors: ["imTusharsingh"],
    authorAssociations: ["OWNER", "MEMBER", "COLLABORATOR"],
  },
  agents: {
    triage: { enabled: true, allow: ["**"], deny: [], autoMerge: false, requireWriteApproval: false },
    fix: {
      enabled: true,
      allow: ["packages/**", "services/**", "apps/**", "tests/**"],
      deny: [".github/**", ".agents/**", "infra/terraform/**"],
      autoMerge: false,
      requireWriteApproval: false,
    },
    review: {
      enabled: true,
      allow: ["**"],
      deny: [],
      autoMerge: {
        authors: "maintainers",
        paths: ["docs/**", "tests/**"],
        requireChecks: ["ci / test", "ci / lint"],
      },
      requireWriteApproval: false,
    },
    rebase: { enabled: true, allow: ["**"], deny: [".github/**", ".agents/**"], autoMerge: false, requireWriteApproval: false },
    bump_deps: { enabled: true, allow: ["pyproject.toml", "uv.lock", "apps/web/package.json"], deny: [], autoMerge: false, requireWriteApproval: false },
    plan: { enabled: true, allow: ["**"], deny: [], autoMerge: false, requireWriteApproval: false },
    build: { enabled: true, allow: ["packages/**", "services/**", "apps/**", "tests/**"], deny: [".github/**", ".agents/**"], autoMerge: false, requireWriteApproval: true },
  },
  maxFilesChanged: 15,
  maxDiffLines: 1000,
  mentionPolicy: "neutralize",
};

export const DEMO_RUNS: AgentRun[] = [
  {
    id: "aaaaaaaa-1111-4111-8111-000000000001",
    tenant_id: "00000000-0000-0000-0000-000000000001",
    repo_id: DEMO_REPOS[0].id,
    workflow_id: "repohive-run-aaaaaaaa-0001",
    agent: "fix",
    trigger: "issue_comment:/repohive fix #142",
    base_sha: "b3e9f16a8c41d0f8e12b7c34a91f02d1c4a8e910",
    status: "DONE",
    task_id: "RF-142",
    started_at: "2026-12-18T05:45:00Z",
    finished_at: "2026-12-18T05:47:18Z",
    report: {
      summary: "Fixed async session leak on webhook retry and added regression test.",
      confidence: 0.94,
      files_changed: ["services/api/src/repohive_api/webhooks.py", "tests/test_api_webhooks.py"],
      diff_summary: "+34 -8 across 2 files",
      pr_url: "https://github.com/imTusharsingh/reelforge/pull/143",
    },
  },
  {
    id: "aaaaaaaa-1111-4111-8111-000000000002",
    tenant_id: "00000000-0000-0000-0000-000000000001",
    repo_id: DEMO_REPOS[2].id,
    workflow_id: "repohive-run-aaaaaaaa-0002",
    agent: "build",
    trigger: "manual:plan-task-RS-04",
    base_sha: "572f3b8c9d4e21a0f5b6c7d8e9f0123456789abc",
    status: "VERIFYING",
    task_id: "RS-04",
    started_at: "2026-12-18T06:10:00Z",
    finished_at: null,
    report: {
      summary: "Implemented BYOK key rotation audit event; awaiting maintainer approval before PR write.",
      confidence: 0.91,
      files_changed: ["packages/llm/src/repohive_llm/keys.py", "tests/test_db_billing.py"],
      diff_summary: "+52 -6 across 2 files",
      require_approval: true,
    },
  },
  {
    id: "aaaaaaaa-1111-4111-8111-000000000003",
    tenant_id: "00000000-0000-0000-0000-000000000001",
    repo_id: DEMO_REPOS[1].id,
    workflow_id: "repohive-run-aaaaaaaa-0003",
    agent: "review",
    trigger: "pull_request:opened #38",
    base_sha: "8f12c9a0b34e7d6c5a12f3456789abcdef012345",
    status: "DONE",
    task_id: null,
    started_at: "2026-12-18T04:50:00Z",
    finished_at: "2026-12-18T04:51:04Z",
    report: {
      summary: "Reviewed PR #38; auto-merge blocked because .github/workflows/deploy.yml was modified.",
      verdict: "comment",
      auto_merge_blocked_reason: "Protected path .github/workflows/deploy.yml",
    },
  },
  {
    id: "aaaaaaaa-1111-4111-8111-000000000004",
    tenant_id: "00000000-0000-0000-0000-000000000001",
    repo_id: DEMO_REPOS[0].id,
    workflow_id: "repohive-run-aaaaaaaa-0004",
    agent: "bump_deps",
    trigger: "schedule:weekly-deps",
    base_sha: "b3e9f16a8c41d0f8e12b7c34a91f02d1c4a8e910",
    status: "RUNNING",
    task_id: null,
    started_at: "2026-12-18T06:28:00Z",
    finished_at: null,
    report: null,
  },
];

export const DEMO_STEPS: Record<string, RunStep[]> = {
  [DEMO_RUNS[0].id]: [
    {
      id: "bbbbbbbb-0001-4111-8111-000000000001",
      tenant_id: DEMO_RUNS[0].tenant_id,
      run_id: DEMO_RUNS[0].id,
      seq: 1,
      kind: "fetch_base_policy",
      input: { base_sha: DEMO_RUNS[0].base_sha },
      output: { policy_version: 1, skill: "fix.md", require_approval: false },
      cost_tokens: 0,
    },
    {
      id: "bbbbbbbb-0001-4111-8111-000000000002",
      tenant_id: DEMO_RUNS[0].tenant_id,
      run_id: DEMO_RUNS[0].id,
      seq: 2,
      kind: "provision_sandbox_and_clone",
      input: { driver: "docker", image: "repohive/sandbox:latest" },
      output: { token_scrubbed: true, network_allowlist: ["pypi.org"], status: "ready" },
      cost_tokens: 0,
    },
    {
      id: "bbbbbbbb-0001-4111-8111-000000000003",
      tenant_id: DEMO_RUNS[0].tenant_id,
      run_id: DEMO_RUNS[0].id,
      seq: 100,
      kind: "run_agent_loop",
      input: { agent: "fix", model: "openai/gpt-4o-mini" },
      output: { turns: 4, files_changed: 2, diff: "+34 -8" },
      cost_tokens: 18420,
    },
    {
      id: "bbbbbbbb-0001-4111-8111-000000000004",
      tenant_id: DEMO_RUNS[0].tenant_id,
      run_id: DEMO_RUNS[0].id,
      seq: 101,
      kind: "run_verify_commands",
      input: { commands: ["uv run ruff check .", "uv run pytest -q"] },
      output: {
        status: "passed",
        stdout: "All checks passed!\n67 passed in 5.82s",
        exit_code: 0,
      },
      cost_tokens: 0,
    },
    {
      id: "bbbbbbbb-0001-4111-8111-000000000005",
      tenant_id: DEMO_RUNS[0].tenant_id,
      run_id: DEMO_RUNS[0].id,
      seq: 103,
      kind: "execute_write_gate",
      input: { action: "open_pr", mentions_neutralized: true },
      output: { pr_number: 143, branch: "repohive/fix-142", merged: false },
      cost_tokens: 0,
    },
  ],
  [DEMO_RUNS[1].id]: [
    {
      id: "bbbbbbbb-0002-4111-8111-000000000001",
      tenant_id: DEMO_RUNS[1].tenant_id,
      run_id: DEMO_RUNS[1].id,
      seq: 1,
      kind: "fetch_base_policy",
      input: { base_sha: DEMO_RUNS[1].base_sha },
      output: { policy_version: 1, skill: "build.md", require_approval: true },
      cost_tokens: 0,
    },
    {
      id: "bbbbbbbb-0002-4111-8111-000000000002",
      tenant_id: DEMO_RUNS[1].tenant_id,
      run_id: DEMO_RUNS[1].id,
      seq: 101,
      kind: "run_verify_commands",
      input: { commands: ["uv run ruff check .", "uv run pytest -q"] },
      output: {
        status: "passed",
        stdout: "All checks passed!\n67 passed in 6.14s",
        exit_code: 0,
      },
      cost_tokens: 24100,
    },
  ],
};

export const DEMO_PLANS: PlanItem[] = [
  {
    id: "cccccccc-0001-4111-8111-000000000001",
    tenant_id: "00000000-0000-0000-0000-000000000001",
    board_id: "dddddddd-0001-4111-8111-000000000001",
    key: "RS-01",
    title: "Add Postgres RLS isolation regression test for concurrent tenants",
    status: "done",
    position: 1,
    depends_on: [],
    file_scope: ["packages/db/**", "tests/test_db_billing.py"],
  },
  {
    id: "cccccccc-0001-4111-8111-000000000002",
    tenant_id: "00000000-0000-0000-0000-000000000001",
    board_id: "dddddddd-0001-4111-8111-000000000001",
    key: "RS-02",
    title: "Support E2B sandbox snapshots for warm pnpm dependency cache",
    status: "approved",
    position: 2,
    depends_on: ["RS-01"],
    file_scope: ["packages/sandbox/src/repohive_sandbox/e2b.py"],
  },
  {
    id: "cccccccc-0001-4111-8111-000000000003",
    tenant_id: "00000000-0000-0000-0000-000000000001",
    board_id: "dddddddd-0001-4111-8111-000000000001",
    key: "RS-03",
    title: "Add Slack notification webhook sink for blocked auto-merges",
    status: "pending",
    position: 3,
    depends_on: ["RS-02"],
    file_scope: ["packages/observability/**", "services/worker/**"],
  },
];

export const DEMO_PLANS_CATALOG: Record<Plan, Entitlements> = {
  FREE: {
    concurrency: 1,
    sandbox_minutes: 120,
    managed_tokens: 250_000,
    byok: false,
    private_repositories: false,
    agents: ["triage", "review"],
  },
  PRO: {
    concurrency: 4,
    sandbox_minutes: 1_500,
    managed_tokens: 5_000_000,
    byok: true,
    private_repositories: true,
    agents: ["triage", "fix", "review", "rebase", "bump_deps"],
  },
  TEAM: {
    concurrency: 12,
    sandbox_minutes: 6_000,
    managed_tokens: 25_000_000,
    byok: true,
    private_repositories: true,
    agents: ["triage", "fix", "review", "rebase", "bump_deps", "plan", "build"],
  },
  ENTERPRISE: {
    concurrency: 50,
    sandbox_minutes: 50_000,
    managed_tokens: 250_000_000,
    byok: true,
    private_repositories: true,
    agents: ["triage", "fix", "review", "rebase", "bump_deps", "plan", "build"],
  },
};

export const DEMO_USAGE: UsageView = {
  plan: "PRO",
  sandbox_seconds: "14820",
  sandbox_minutes: "247.0",
  tokens_in: 980_400,
  tokens_out: 440_100,
  cost_usd: "4.86",
  limits: DEMO_PLANS_CATALOG.PRO,
};
