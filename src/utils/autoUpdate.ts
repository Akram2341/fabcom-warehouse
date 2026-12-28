const BUNDLE_PATTERN = /assets\/index-[A-Za-z0-9_-]+\.js/;
const RELOAD_GUARD_KEY = 'fabcom_auto_reloaded_bundle_v1';

function getCurrentBundleName(): string | null {
  if (typeof document === 'undefined') return null;
  const scripts = document.querySelectorAll('script[type="module"][src]');
  for (const el of Array.from(scripts)) {
    const src = el.getAttribute('src') || '';
    const match = src.match(BUNDLE_PATTERN);
    if (match) return match[0];
  }
  return null;
}

/**
 * Checks whether a newer production bundle has been deployed to GitHub Pages.
 * Compares the running hashed Vite bundle name against a cache-busted fetch of index.html.
 * Never runs in development mode and guards against reload loops via sessionStorage.
 */
export async function checkForAppUpdate(): Promise<boolean> {
  if (!import.meta.env.PROD) return false;
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return false;
  if (!window.location.protocol.startsWith('http')) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;

  const currentBundle = getCurrentBundleName();
  if (!currentBundle) return false;

  try {
    const baseHref = window.location.pathname.endsWith('/') || window.location.pathname.endsWith('.html')
      ? window.location.href
      : `${window.location.origin}${window.location.pathname}/`;
    const checkUrl = new URL('./index.html', baseHref);
    checkUrl.searchParams.set('_t', String(Date.now()));
    const response = await fetch(checkUrl.toString(), {
      method: 'GET',
      cache: 'no-store',
    });
    if (!response.ok) return false;

    const html = await response.text();
    const remoteMatch = html.match(BUNDLE_PATTERN);
    const remoteBundle = remoteMatch?.[0];
    if (!remoteBundle || remoteBundle === currentBundle) return false;

    // Prevent infinite reload loops if a CDN edge serves mixed assets
    try {
      if (sessionStorage.getItem(RELOAD_GUARD_KEY) === remoteBundle) return false;
      sessionStorage.setItem(RELOAD_GUARD_KEY, remoteBundle);
    } catch {
      // Proceed without sessionStorage guard
    }

    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('_u', remoteBundle.replace(/[^A-Za-z0-9]/g, ''));
    window.location.replace(nextUrl.toString());
    return true;
  } catch {
    return false;
  }
}

export function initAutoUpdateCheck(): void {
  if (!import.meta.env.PROD || typeof window === 'undefined') return;
  let lastCheckMs = Date.now();
  void checkForAppUpdate();

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (Date.now() - lastCheckMs < 120_000) return;
    lastCheckMs = Date.now();
    void checkForAppUpdate();
  });
}
