// Single source of truth for the script hosts a generated site may load.
//
// Two consumers, one list — they must never drift:
//   - engine/src/qa.ts builds its "no external dependencies" sanction regex
//     from SANCTIONED_SCRIPT_URL_PREFIXES (exact URL prefixes, strict gate).
//   - templates/site/scripts/generate-csp-manifest.mjs derives the script-src
//     host allowlist for dist/__shipsite/csp.json from cspScriptSrcHosts()
//     (host-level, deliberately wider — see below).
//
// The template copy ships into every generated site as
// scripts/csp-script-hosts.mjs via the template manifest, whose source entry
// points at THIS file — there is no second copy to keep in sync.
//
// Plain .mjs on purpose: the generated site's postbuild step runs it under
// bare node with no TypeScript toolchain. Types live in the sibling
// csp-script-hosts.d.mts declaration.
//
// This module never special-cases a project, keyword, or vertical.

// The exact script URL prefixes the QA self-containment gate sanctions.
// Order matters for the regex alternation: www.shipsite.ai before shipsite.ai
// keeps the historical first-match behavior.
// shipsite.ai is not here: a generated site loads nothing from the platform
// that built it (owner rule 2026-11-12); its runtime is its own
// /__shipsite/runtime.js.
export const SANCTIONED_SCRIPT_URL_PREFIXES = Object.freeze([
  "https://www.googletagmanager.com/gtag/js",
  "https://www.clarity.ms/tag/",
  "https://plausible.io/js/script.js",
  "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js",
]);

// The QA URL prefixes remain exact. The corresponding analytics script
// origins are production-only; collection endpoints are not script sources.
export const PRODUCTION_ANALYTICS_SCRIPT_HOSTS = Object.freeze([
  "https://www.googletagmanager.com",
  "https://www.clarity.ms",
  "https://scripts.clarity.ms",
]);

// Preserve the pre-existing unrelated advertising and beacon sources.
export const CSP_EXTRA_SCRIPT_HOSTS = Object.freeze([
  "https://*.googlesyndication.com",
  "https://*.doubleclick.net",
  "https://www.googleadservices.com",
  "https://adservice.google.com",
  "https://*.adtrafficquality.google",
  "https://fundingchoicesmessages.google.com",
  // Cloudflare Web Analytics' beacon (the owner's analyticsTags.cloudflare).
  "https://static.cloudflareinsights.com",
]);

/**
 * Deterministic script origins for the static export. Production-only
 * analytics sources are excluded from preview manifests, including builds
 * with no explicit environment. The Worker checks the serving origin too.
 * @param {{ ads?: { scriptUrl?: string } | null, analyticsTags?: { ga4?: string, clarity?: string, plausible?: { src?: string } | null } | null } | null | undefined} siteConfig
 * @param {boolean} [production]
 * @returns {string[]}
 */
export function cspScriptSrcHosts(siteConfig, production = process.env.NEXT_PUBLIC_BUILD_ENV === 'production') {
  const hosts = new Set(CSP_EXTRA_SCRIPT_HOSTS);
  for (const prefix of SANCTIONED_SCRIPT_URL_PREFIXES) {
    try {
      const origin = new URL(prefix).origin;
      if (!PRODUCTION_ANALYTICS_SCRIPT_HOSTS.includes(origin)) hosts.add(origin);
    } catch {
      // A malformed prefix must never break manifest generation.
    }
  }
  if (production && siteConfig?.analyticsTags?.ga4) hosts.add('https://www.googletagmanager.com');
  if (production && siteConfig?.analyticsTags?.clarity) {
    hosts.add('https://www.clarity.ms');
    hosts.add('https://scripts.clarity.ms');
  }
  // The platform's self-hosted Plausible the build points the site at.
  const plausibleSrc = siteConfig?.analyticsTags?.plausible?.src;
  if (typeof plausibleSrc === "string" && plausibleSrc) {
    try {
      const origin = new URL(plausibleSrc).origin;
      if (origin.startsWith("https://")) hosts.add(origin);
    } catch {
      // An unparseable address simply contributes no host.
    }
  }
  const zoneScriptUrl = siteConfig?.ads?.scriptUrl;
  if (typeof zoneScriptUrl === "string" && zoneScriptUrl) {
    try {
      const origin = new URL(zoneScriptUrl).origin;
      if (origin.startsWith("https://")) hosts.add(origin);
    } catch {
      // An unparseable owner-configured URL simply contributes no host.
    }
  }
  return [...hosts].sort((left, right) => left.localeCompare(right, "en"));
}
