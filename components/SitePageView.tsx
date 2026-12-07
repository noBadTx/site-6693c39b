'use client';

import { useEffect, useRef } from 'react';
import { reportSiteEvent } from '../lib/site-events';

export function SitePageView({path}: {path: string}) {
  const recorded = useRef<string | null>(null);
  const previous = useRef<string | null>(null);
  useEffect(() => {
    if (previous.current && previous.current !== path) recorded.current = null;
    const initial = !previous.current || previous.current === path;
    previous.current = path;
    function record(event: Event) {
      if (!event.isTrusted || recorded.current === path) return;
      recorded.current = path;
      const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      const entrance = initial && navigation?.type !== 'reload' && (!document.referrer || new URL(document.referrer).origin !== location.origin);
      reportSiteEvent('page_view', entrance ? {entrance: true} : {});
    }
    const triggers = ['pointerdown', 'keydown', 'click', 'wheel'];
    for (const trigger of triggers) window.addEventListener(trigger, record, {capture: true, passive: true});
    return () => {
      for (const trigger of triggers) window.removeEventListener(trigger, record, true);
    };
  }, [path]);
  return null;
}
