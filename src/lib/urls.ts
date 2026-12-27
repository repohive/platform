export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") || "https://repohive.stashdev.com";

/**
 * Public marketing homepage link. Bare SITE_URL redirects a signed-in visitor to
 * the dashboard, so homepage links carry "?redirect=false" to stay on the site.
 */
export const SITE_HOME_URL = SITE_URL + "/?redirect=false";

export const DOCS_URL =
  process.env.NEXT_PUBLIC_DOCS_URL?.replace(/\/+$/, "") || "https://docs.repohive.stashdev.com";
