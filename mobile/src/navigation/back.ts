import type { Href, Router } from 'expo-router';

type BackRouter = Pick<Router, 'back' | 'canGoBack' | 'replace'>;

export function goBackOrReplace(router: BackRouter, fallbackHref: Href) {
  if (router.canGoBack()) {
    router.back();
    return;
  }

  router.replace(fallbackHref);
}
