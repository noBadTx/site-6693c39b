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

let initialized = false;

export function AnalyticsTags() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== 'production') return;
    const tags: Tags | undefined = siteConfig.analyticsTags;
    if (!tags || initialized) return;
    initialized = true;
    const {ga4, gtm, clarity, cloudflare, plausible} = tags;

    function load(src: string, configure?: (script: HTMLScriptElement) => void) {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      configure?.(script);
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
      load('https://static.cloudflareinsights.com/beacon.min.js', script => {
        script.setAttribute('data-cf-beacon', JSON.stringify({ token: cloudflare }));
      });
    }
    if (plausible?.src && plausible.domain) {
      load(plausible.src, script => {
        script.setAttribute('data-domain', plausible.domain);
      });
    }
  }, []);
  return null;
}
