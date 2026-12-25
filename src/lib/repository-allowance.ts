/** Structural view of the repository allowance; matches RepositoryCapacity. */
export interface AllowanceSummary {
  active: number;
  discovered: number;
  limit: number;
  remaining: number;
  plan: string;
  cloud: boolean;
}

export type RepositoryActivationHold = "installation_unavailable" | "over_limit" | "limit_reached" | "private_plan";

export function planDisplayName(plan: string): string {
  return plan === "FREE" ? "Free" : plan.charAt(0).toUpperCase() + plan.slice(1).toLowerCase();
}

function repoWord(count: number): string {
  return count === 1 ? "repository" : "repositories";
}

/** Plain-language allowance guidance shown after an install and on repository pickers. */
export function repositorySelectionGuidance(capacity: AllowanceSummary, accountLogins: string[] = []): string {
  const connected = accountLogins.length
    ? `Connected GitHub ${accountLogins.length === 1 ? "account" : "accounts"}: ${accountLogins.map(login => `@${login}`).join(", ")}. `
    : "";
  const discovered = `${capacity.discovered} ${repoWord(capacity.discovered)} discovered. `;
  if (!capacity.cloud) return `${connected}${discovered}${capacity.active} activated.`;
  const plan = planDisplayName(capacity.plan);
  const allowance = `Your ${plan} plan allows up to ${capacity.limit} active ${repoWord(capacity.limit)} — ${capacity.active} of ${capacity.limit} used.`;
  if (capacity.active > capacity.limit) {
    const extra = capacity.active - capacity.limit;
    return `${connected}${discovered}${allowance} Deactivate ${extra} ${repoWord(extra)} to get back within your limit, or upgrade your plan.`;
  }
  if (capacity.remaining === 0) {
    return `${connected}${discovered}${allowance} No slots remain: deactivate an active repository or upgrade your plan to activate another.`;
  }
  const candidates = Math.max(0, capacity.discovered - capacity.active);
  const pick = Math.min(capacity.remaining, candidates);
  if (capacity.discovered > capacity.limit || candidates > capacity.remaining) {
    return `${connected}${discovered}${allowance} Pick up to ${capacity.remaining} ${repoWord(capacity.remaining)} to activate; the rest stay linked but inactive.`;
  }
  return `${connected}${discovered}${allowance} ${pick > 0 ? `Pick up to ${pick} ${repoWord(pick)} to activate.` : "Link repositories from GitHub to activate them."}`;
}

/** Short label for a repository the current plan cannot activate. */
export function repositoryHoldLabel(hold: RepositoryActivationHold | null): string | null {
  switch (hold) {
    case "private_plan": return "Private · requires a paid plan";
    case "limit_reached": return "Plan limit reached";
    case "over_limit": return "Workspace above plan limit";
    case "installation_unavailable": return "GitHub access unavailable";
    default: return null;
  }
}
