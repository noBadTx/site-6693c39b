'use client';

import { useEffect } from 'react';
import siteConfig from '../lib/site-config.json';
import { mayReport } from '../lib/shipsite-events';

declare global {
  interface Window {
    dataLayer: unknown[];
    gtag: (...args: unknown[]) => void;
    clarity: ((...args: unknown[]) => void) & { q?: IArguments[] };
    __shipsiteConsent?: boolean;
  }
}

let initialized = false;
let declined = false;

// Compare the actual loader URL, ignoring unrelated query parameters added by
// an existing integration. A different measurement ID is not a matching tag.
function hasScript(src: string): boolean {
  const expected = new URL(src);
  return Array.from(document.scripts).some(script => {
    if (!script.src) return false;
    try {
      const actual = new URL(script.src);
      return actual.origin === expected.origin && actual.pathname === expected.pathname &&
        (!expected.searchParams.has('id') || actual.searchParams.get('id') === expected.searchParams.get('id'));
    } catch {
      return false;
    }
  });
}

function load(src: string, configure?: (script: HTMLScriptElement) => void) {
  if (hasScript(src)) return;
  const script = document.createElement('script');
  script.src = src;
  script.async = true;
  configure?.(script);
  document.head.appendChild(script);
}

function initialize() {
  const privacy = siteConfig.runtimePrivacy;
  if (initialized || declined || window.__shipsiteConsent === false || !mayReport()) return;
  if (privacy.analytics === 'off' || privacy.analytics === 'none') return;
  if ((privacy.requiresConsent || privacy.analytics === 'session') && window.__shipsiteConsent !== true) return;

  // The public IDs are bundled with the static export. There is deliberately
  // no settings request, timeout or second initialization path.
  const { ga4, clarity, cloudflare, plausible } = siteConfig.analyticsTags;
  initialized = true;

  if (ga4) {
    const src = `https://www.googletagmanager.com/gtag/js?id=${ga4}`;
    const existingLoader = hasScript(src);
    const existingGtag = typeof window.gtag === 'function';
    window.dataLayer ||= [];
    // gtag queues Arguments objects, while other integrations may use arrays.
    const queued = (command: string, id?: string) => window.dataLayer.some(entry => {
      const args = entry as ArrayLike<unknown> | null;
      return args?.[0] === command && (id === undefined || args[1] === id);
    });
    window.gtag ||= function () { window.dataLayer.push(arguments); };
    if (!queued('config', ga4) && !(existingLoader && existingGtag)) {
      if (privacy.analytics === 'aggregate' && !queued('consent')) {
        window.gtag('consent', 'default', {
          analytics_storage: 'denied', ad_storage: 'denied',
          ad_user_data: 'denied', ad_personalization: 'denied',
        });
      }
      if (!queued('js')) window.gtag('js', new Date());
      window.gtag('config', ga4, { allow_google_signals: false, allow_ad_personalization_signals: false });
    }
    if (!existingLoader) load(src);
  }

  if (clarity) {
    const src = `https://www.clarity.ms/tag/${clarity}`;
    // Keep the recording controls, filenames and transcript outside text capture.
    document.getElementById('transcribe')?.setAttribute('data-clarity-mask', 'true');
    if (!hasScript(src)) {
      window.clarity ||= function () {
        (window.clarity.q = window.clarity.q || []).push(arguments);
      };
      if (privacy.analytics === 'aggregate') {
        window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'denied' });
      }
      load(src);
    }
  }

  if (cloudflare) {
    load('https://static.cloudflareinsights.com/beacon.min.js', script => {
      script.setAttribute('data-cf-beacon', JSON.stringify({ token: cloudflare }));
    });
  }
  if (plausible?.src && plausible.domain) {
    load(plausible.src, script => {
      script.setAttribute('data-domain', plausible.domain);
    });
  }
}

export function AnalyticsTags() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== 'production' || window.location.origin !== 'https://audio2text.co') return;
    function onConsent(event: Event) {
      declined = (event as CustomEvent).detail !== true;
      if (!declined) initialize();
    }
    window.addEventListener('shipsite:analytics-consent', onConsent);
    initialize();
    return () => window.removeEventListener('shipsite:analytics-consent', onConsent);
  }, []);
  return null;
}
