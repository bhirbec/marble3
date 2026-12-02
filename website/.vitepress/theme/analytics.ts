import type { Router } from 'vitepress';
import { nextTick } from 'vue';

/* Google Analytics 4, on the production site only: no script loads on localhost, previews or any
   other host. The stream's enhanced measurement has page changes on browser history turned off,
   so gtag sends no page view itself: one is sent here for the first page and then once for each
   client-side navigation the router completes. */

const MEASUREMENT_ID = 'G-TGT0EVR5QQ';
const HOST = 'marble3.dev';

type Gtag = (...args: unknown[]) => void;
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
}

/** Whether analytics runs on this page: the production origin over https, in a browser. */
export const analyticsEnabled = (loc: Location | undefined = globalThis.location): boolean =>
  !!loc && loc.protocol === 'https:' && loc.hostname === HOST;

export function installAnalytics(router: Router): void {
  if (typeof window === 'undefined' || !analyticsEnabled(window.location)) return;

  window.dataLayer = window.dataLayer || [];
  // gtag.js reads the arguments object itself, not an array.
  // eslint-disable-next-line prefer-rest-params
  const gtag: Gtag = window.gtag ?? function () { window.dataLayer!.push(arguments); };
  window.gtag = gtag;
  gtag('js', new Date());
  gtag('config', MEASUREMENT_ID, { send_page_view: false });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`;
  document.head.appendChild(script);

  let last: string | undefined;
  const pageView = () => {
    // A failed load leaves the router on its not-found page: not a page view.
    if (router.route.data.isNotFound) return;
    const url = location.origin + location.pathname + location.search;
    // Hash-only history moves and superseded navigations end on the page already counted.
    if (url === last) return;
    gtag('event', 'page_view', {
      page_location: url,
      page_title: document.title,
      ...(last ? { page_referrer: last } : {}),
    });
    last = url;
  };

  // The router runs this after the first page loads too, so it also sends the initial view. The
  // next tick lets the router settle the URL and the head update set the new page's title.
  // The router calls only one of these two hooks, so a hook already set under either name is kept.
  const previous = router.onAfterRouteChange ?? router.onAfterRouteChanged;
  router.onAfterRouteChange = async (href) => {
    await previous?.(href);
    await nextTick();
    pageView();
  };
}
