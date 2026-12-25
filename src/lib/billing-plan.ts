// Helpers for Stripe Checkout / Billing Portal actions and the ?plan= hint
// carried from the marketing pricing page through /signup into Billing.

export type PaidPlan = "PRO" | "TEAM";
export type PlanHint = "FREE" | "PRO" | "TEAM" | "ENTERPRISE";

export interface BillingRedirect {
  url: string | null;
  session_id?: string | null;
  self_hosted: boolean;
}

/** Normalizes ?plan=pro / ?plan=TEAM etc. Unknown values return null. */
export function parsePlanHint(value: string | null | undefined): PlanHint | null {
  if (!value) return null;
  const upper = value.trim().toUpperCase();
  return upper === "FREE" || upper === "PRO" || upper === "TEAM" || upper === "ENTERPRISE"
    ? upper
    : null;
}

/** Where to send a new workspace after sign-up, keeping a paid plan choice. */
export function postSignupDestination(plan: PlanHint | null): string {
  return plan === "PRO" || plan === "TEAM"
    ? `/dashboard/billing?plan=${plan.toLowerCase()}`
    : "/dashboard/setup";
}

export const PLAN_HINT_LABELS: Record<PlanHint, string> = {
  FREE: "Cloud Free ($0, BYOK)",
  PRO: "Cloud Pro ($29/mo)",
  TEAM: "Cloud Team ($99/mo)",
  ENTERPRISE: "Cloud Enterprise (custom)",
};

export type BillingOutcome =
  | { kind: "redirect"; url: string }
  | { kind: "notice"; message: string }
  | { kind: "error"; message: string };

/** Interprets a checkout/portal response, including self-hosted installs with no URL. */
export function billingRedirectOutcome(result: BillingRedirect, action: "checkout" | "portal"): BillingOutcome {
  if (result.self_hosted) {
    return {
      kind: "notice",
      message: "This is a self-hosted RepoHive installation. Stripe billing is disabled and every shipped feature is available.",
    };
  }
  if (result.url && /^https:\/\//.test(result.url)) return { kind: "redirect", url: result.url };
  return {
    kind: "error",
    message: action === "checkout"
      ? "Stripe did not return a checkout link. Please try again or contact support."
      : "Stripe did not return a billing portal link. Please try again or contact support.",
  };
}

/** Turns API failures into a clear message instead of a broken button. */
export function billingErrorMessage(
  err: unknown,
  action: "checkout" | "portal",
): string {
  const status = typeof err === "object" && err !== null && "status" in err
    ? Number((err as { status: unknown }).status)
    : undefined;
  const raw = err instanceof Error ? err.message : "";
  if (status === 503) {
    return "Stripe billing is not configured on this server, so online upgrades are unavailable. Contact the RepoHive team to change plans.";
  }
  if (status === 401 || status === 403) return "Please sign in again to manage billing.";
  if (status === 422) {
    if (/no billing customer/i.test(raw)) {
      return "No Stripe subscription exists for this workspace yet. Upgrade to Pro or Team first.";
    }
    if (/billing portal/i.test(raw)) {
      return "This workspace already has a subscription. Use Manage subscription to change plans.";
    }
    if (/price/i.test(raw)) {
      return "Stripe checkout is not available for this plan yet. Contact the RepoHive team to upgrade.";
    }
    return action === "checkout"
      ? "Stripe checkout is not available for this plan right now. Contact the RepoHive team to upgrade."
      : "The billing portal is not available for this workspace yet.";
  }
  if (status === 0) return "Unable to reach the server. Check your connection and try again.";
  return raw || (action === "checkout" ? "Could not start Stripe checkout." : "Could not open the billing portal.");
}
