'use client';

import siteConfig from './site-config.json';

type EventName = 'page_view' | 'task_start' | 'task_complete' | 'export' | 'edit' | 'offer_view' | 'checkout';
type Props = Record<string, string | number | boolean>;
type EventWindow = Window & {
  __shipsiteEvents?: {name: EventName; path: string; at: string}[];
  gtag?: (command: 'event', name: EventName, props: Props) => void;
  plausible?: (name: EventName, options: {props: Props}) => void;
  clarity?: (...args: string[]) => void;
};
const {analyticsTags, runtimePrivacy} = siteConfig as {analyticsTags?: object; runtimePrivacy?: {analytics?: string}};

export function reportSiteEvent(name: EventName, props: Props = {}) {
  if (typeof window === 'undefined' || runtimePrivacy?.analytics === 'off') return;
  const w = window as EventWindow;
  const path = w.location.pathname;
  (w.__shipsiteEvents ??= []).push({name, path, at: new Date().toISOString()});
  const body = JSON.stringify({name, path, props});
  void fetch('/api/_site/events', {method: 'POST', credentials: 'omit', headers: {'content-type': 'application/json'}, body, keepalive: true})
    .then(response => response.body?.cancel()).catch(() => {});
  if (process.env.NEXT_PUBLIC_BUILD_ENV !== 'production' || !analyticsTags || !Object.keys(analyticsTags).length) return;
  // GA4 config already sends the initial page view.
  if (name !== 'page_view') w.gtag?.('event', name, props);
  w.plausible?.(name, {props});
  w.clarity?.('event', name);
  w.clarity?.('set', 'funnel_step', name);
}
