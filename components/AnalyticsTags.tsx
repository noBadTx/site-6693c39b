'use client';

import { useEffect } from 'react';
import siteConfig from '../lib/site-config.json';

type Tags = {
  ga4?: string;
  gtm?: string;
  clarity?: string;
  cloudflare?: string;
  plausible?: { src: string; domain: string };
};

declare global {
  interface Window {
    dataLayer: unknown[];
    gtag: (...args: unknown[]) => void;
    clarity: ((...args: string[]) => void) & { q?: IArguments[] };
  }
}

export function AnalyticsTags() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== 'production') return;
    const tags = (siteConfig as {analyticsTags?: Tags}).analyticsTags;
    if (!tags) return;
    const {ga4, gtm, clarity, cloudflare, plausible} = tags;

    function load(src: string, attribute?: string, value?: string) {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      if (attribute && value) script.setAttribute(attribute, value);
      document.head.appendChild(script);
    }

    if (ga4) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () { window.dataLayer.push(arguments); };
      window.gtag('js', new Date());
      window.gtag('config', ga4);
      load(`https://www.googletagmanager.com/gtag/js?id=${ga4}`);
    }
    if (clarity) {
      window.clarity = window.clarity || function () {
        (window.clarity.q = window.clarity.q || []).push(arguments);
      };
      load(`https://www.clarity.ms/tag/${clarity}`);
    }
    if (gtm) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({'gtm.start': Date.now(), event: 'gtm.js'});
      load(`https://www.googletagmanager.com/gtm.js?id=${gtm}`);
    }
    if (cloudflare) {
      load('https://static.cloudflareinsights.com/beacon.min.js', 'data-cf-beacon', JSON.stringify({token: cloudflare}));
    }
    if (plausible?.src && plausible.domain) {
      load(plausible.src, 'data-domain', plausible.domain);
    }
  }, []);
  return null;
}
