// Progressive Web App helpers: service worker, install flow and header offset.
// Shared by the storefront (install buttons enabled) and the admin dashboard.
import { t, getLang } from './i18n.js';

let deferredPrompt = null;
let notifyUser = () => {};
let installEnabled = false;
let installBound = false;

function isStandalone() {
  try {
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  } catch {
    return false;
  }
}

function isIOS() {
  const ua = navigator.userAgent || '';
  if (/iphone|ipad|ipod/i.test(ua)) return true;
  return navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints) > 1;
}

function canNativeInstall() {
  return Boolean(deferredPrompt);
}

function installButtons() {
  return Array.from(document.querySelectorAll('.js-install-app'));
}

function refreshInstallButtons() {
  const standalone = isStandalone();
  if (standalone && deferredPrompt) deferredPrompt = null;
  const show = installEnabled && !standalone && (canNativeInstall() || isIOS());
  for (const btn of installButtons()) {
    btn.hidden = !show;
    btn.classList.toggle('is-native', canNativeInstall());
  }
  document.documentElement.dataset.standalone = standalone ? '1' : '0';
}

async function handleInstallClick(event) {
  const trigger = event.target instanceof Element ? event.target.closest('.js-install-app') : null;
  if (!trigger) return;
  event.preventDefault();
  if (isStandalone()) {
    notifyUser(t('pwa.installed'), 'info');
    return;
  }
  if (deferredPrompt) {
    const promptEvent = deferredPrompt;
    deferredPrompt = null;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice?.outcome === 'accepted') {
        console.info('[pwa] install accepted');
      }
    } catch (err) {
      console.warn('[pwa] install prompt failed', err);
    }
    refreshInstallButtons();
    return;
  }
  if (isIOS()) notifyUser(t('pwa.iosHint'), 'info');
}

function bindInstallEvents() {
  if (installBound) return;
  installBound = true;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    refreshInstallButtons();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    refreshInstallButtons();
    notifyUser(t('pwa.installed'), 'success');
  });

  document.addEventListener('click', handleInstallClick);

  try {
    const mq = window.matchMedia('(display-mode: standalone)');
    const onChange = () => refreshInstallButtons();
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
  } catch { /* ignore */ }

  window.addEventListener('languagechange', () => refreshInstallButtons());
}

/**
 * Register the service worker and wire the install buttons.
 * @param {{ notify?: (message: string, type?: string) => void, install?: boolean }} options
 */
export function initPWA({ notify, install = false } = {}) {
  if (typeof notify === 'function') notifyUser = notify;
  installEnabled = Boolean(install);
  bindInstallEvents();
  refreshInstallButtons();

  if ('serviceWorker' in navigator && window.isSecureContext) {
    const register = () => {
      navigator.serviceWorker
        .register(new URL('sw.js', document.baseURI).href, { scope: new URL('./', document.baseURI).pathname })
        .then((reg) => {
          // Check for updates when the tab regains focus (throttled by the browser).
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && reg?.update) reg.update().catch(() => {});
          });
        })
        .catch((err) => console.warn('[pwa] service worker registration failed', err));
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }
}

export function getInstallState() {
  return { standalone: isStandalone(), canInstall: canNativeInstall(), ios: isIOS() };
}

// ---------------------------------------------------------------------------
// Fixed header offset → CSS variable consumed by scroll-margin / anchors.
// ---------------------------------------------------------------------------
let headerCleanup = null;

export function initHeaderOffset(selector = '.site-header') {
  if (headerCleanup) {
    try { headerCleanup(); } catch { /* ignore */ }
    headerCleanup = null;
  }
  const el = document.querySelector(selector);
  if (!el) return () => {};

  const root = document.documentElement;
  let frame = 0;

  const apply = () => {
    frame = 0;
    const h = Math.round(el.getBoundingClientRect().height || el.offsetHeight || 0);
    if (h > 0) root.style.setProperty('--header-offset', `${h}px`);
  };
  const schedule = () => {
    if (frame) return;
    frame = requestAnimationFrame(apply);
  };

  apply();

  let ro = null;
  if ('ResizeObserver' in window) {
    ro = new ResizeObserver(schedule);
    ro.observe(el);
  }
  window.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('load', schedule, { once: true });
  window.addEventListener('languagechange', schedule);

  // Web fonts can change the header height once they finish loading.
  try {
    if (document.fonts?.ready) document.fonts.ready.then(schedule).catch(() => {});
  } catch { /* ignore */ }

  // Re-measure after direction/language class changes settle.
  const delayed = () => window.setTimeout(schedule, 60);
  window.addEventListener('languagechange', delayed);

  headerCleanup = () => {
    if (frame) cancelAnimationFrame(frame);
    if (ro) ro.disconnect();
    window.removeEventListener('resize', schedule);
    window.removeEventListener('languagechange', schedule);
  };
  return headerCleanup;
}

// Keep the language getter referenced so bundlers/minifiers do not drop i18n setup.
export const pwaLang = () => getLang();
