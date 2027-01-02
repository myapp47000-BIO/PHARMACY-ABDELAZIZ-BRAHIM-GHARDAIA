// Admin dashboard controller — صيدلية عبد العزيز إبراهيم، بونورة – غرداية
// Arabic-only UI. Runs against the local demo backend or Supabase (see js/backend.js).
import { initBackend, backend, isSupabaseConfigured, DEMO_ADMIN } from './backend.js';
import { CATEGORY_ICONS, icon } from './icons.js';
import {
  $$, escapeHtml, normalizeText, formatNumber, formatDZD, formatDate, timeAgo,
  waLink, formatWhatsapp, isValidDzPhone, normalizePhoneLocal, phoneToIntl, debounce, todayStartISO,
} from './utils.js';
import { initPWA } from './pwa.js';
import {
  clearUserSession, getAdminIdentity, getPharmacyInfo, getUserSession, isAdminIdentity,
  isAdminUserSession, isValidEmail, normalizeEmail, saveUserSession,
} from './account.js';

// ---------------------------------------------------------------------------
// Constants & labels (Arabic only)
// ---------------------------------------------------------------------------
const ORDER_STATUS = {
  new: { label: 'جديدة', pill: 'status-new', dot: '#F59E0B', tone: 'is-amber' },
  preparing: { label: 'قيد التحضير', pill: 'status-preparing', dot: '#14B8A6', tone: 'is-teal' },
  out_for_delivery: { label: 'قيد التوصيل', pill: 'status-out_for_delivery', dot: '#0EA5E9', tone: 'is-blue' },
  completed: { label: 'مكتملة', pill: 'status-completed', dot: '#22C55E', tone: 'is-green' },
  cancelled: { label: 'ملغاة', pill: 'status-cancelled', dot: '#EF4444', tone: 'is-slate' },
};
const ORDER_STATUS_KEYS = Object.keys(ORDER_STATUS);

const INQUIRY_STATUS = {
  new: { label: 'جديدة', cls: 'inq-status-new', dot: '#F59E0B', tone: 'is-amber' },
  answered: { label: 'تم الرد', cls: 'inq-status-answered', dot: '#0EA5E9', tone: 'is-blue' },
  available: { label: 'متوفر', cls: 'inq-status-available', dot: '#22C55E', tone: 'is-teal' },
  unavailable: { label: 'غير متوفر', cls: 'inq-status-unavailable', dot: '#EF4444', tone: 'is-slate' },
};
const INQUIRY_STATUS_KEYS = Object.keys(INQUIRY_STATUS);

const INQUIRY_TYPE = {
  availability: { label: 'توفر دواء', icon: 'pill', cls: 'chip-teal' },
  prescription: { label: 'وصفة طبية', icon: 'clipboard', cls: 'chip-blue' },
  consultation: { label: 'استشارة دوائية', icon: 'message', cls: 'chip-amber' },
};

const PAYMENT_LABEL = {
  cod: 'الدفع عند الاستلام',
  baridimob: 'BaridiMob',
  cib: 'بطاقة CIB',
  ccp: 'حساب CCP',
};
const DELIVERY_LABEL = { home: 'توصيل للمنزل', pickup: 'استلام من الصيدلية' };
const PHARMACY = getPharmacyInfo();
const PICKUP_ADDRESS = `الصيدلية – ${PHARMACY.addressAr}`;

const VIEW_META = {
  overview: { title: 'نظرة عامة', subtitle: 'ملخص نشاط الصيدلية وآخر الطلبات والاستفسارات' },
  orders: { title: 'الطلبات', subtitle: 'متابعة الطلبات وتحديث حالاتها والتواصل مع الزبائن' },
  products: { title: 'المنتجات', subtitle: 'إدارة المنتجات والأسعار والمخزون وظهورها في المتجر' },
  inquiries: { title: 'الاستفسارات', subtitle: 'الرد على استفسارات الزبائن وتحديث حالتها' },
  settings: { title: 'الإعدادات', subtitle: 'حالة الصيدلية، أوقات العمل، التوصيل وطرق الدفع' },
};
const VIEWS = Object.keys(VIEW_META);

const PRODUCT_FILTERS = [
  { key: 'all', label: 'الكل' },
  { key: 'active', label: 'نشط' },
  { key: 'inactive', label: 'مخفي' },
  { key: 'low', label: 'مخزون منخفض' },
  { key: 'out', label: 'منتهي' },
];

const PLACEHOLDER_IMAGE = 'assets/products/placeholder.svg';
const isDemo = Boolean(backend.isDemo);

// Instantly tell same-browser storefront tabs that settings changed (Realtime covers other devices).
const SETTINGS_SYNC_CHANNEL = 'pharm_abdelaziz_settings_sync_v1';

function notifyStorefrontSettingsUpdated() {
  try {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(SETTINGS_SYNC_CHANNEL);
    channel.postMessage({ type: 'settings-updated', at: Date.now() });
    channel.close();
  } catch { /* ignore */ }
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
const state = {
  session: null,
  authorized: false,
  view: 'overview',
  loaded: false,
  loadError: null,
  orders: [],
  inquiries: [],
  products: [],
  categories: [],
  settings: null,
  loggingOut: false,
  loginBusy: false,
};

const ui = {
  orders: { status: 'all', q: '' },
  products: { status: 'all', category: 'all', q: '' },
  inquiries: { status: 'all', q: '' },
};

let unsubs = [];
let refreshToken = 0;
let currentModal = null; // { type, id }
let modalReturnFocus = null;
let confirmHandler = null;
let confirmCancel = null;
let confirmBusy = false;
let pendingNav = null;

let settingsDirty = false;
let settingsSaving = false;
let settingsEpoch = 0; // bumped after each successful local save; guards against stale refetches
let settingsRenderedJSON = null; // settings snapshot currently rendered in #settingsForm

let productDraft = null; // { id, image_url }
let productSaving = false;
let productUploading = false;
let productAiBusy = false;
let productAiRun = 0;
let productAiAbort = null;

let inquirySaving = false;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
const el = (id) => document.getElementById(id);

function firstChar(value, fallback = 'ز') {
  const text = String(value ?? '').trim();
  return text ? Array.from(text)[0] : fallback;
}

function foldSearch(value) {
  return normalizeText(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function includesQuery(parts, query) {
  const key = foldSearch(query).trim();
  if (!key) return true;
  const hay = foldSearch((parts || []).filter(Boolean).join(' '));
  return key.split(/\s+/).every((token) => hay.includes(token));
}

function safeImageSrc(url, fallback = PLACEHOLDER_IMAGE) {
  const raw = String(url || '').trim();
  if (!raw) return fallback;
  if (/^data:image\/(png|jpe?g|webp|gif|svg\+xml);/i.test(raw)) return raw;
  if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href;
    } catch { /* fall through */ }
    return fallback;
  }
  if (/^assets\/[\w./-]+$/i.test(raw) && !raw.includes('..')) return raw;
  return fallback;
}

function safeAttachmentUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return null;
  if (/^https:\/\//i.test(raw) || /^data:(image\/|application\/pdf)/i.test(raw)) return raw;
  return null;
}

function storeStateInfo(settings = state.settings || {}) {
  if (settings.is_open) return { key: 'open', label: 'مفتوح الآن', sub: 'المتجر يستقبل الطلبات' };
  if (settings.is_on_call) return { key: 'on_call', label: 'صيدلية مناوبة', sub: 'خارج أوقات العمل – تواصلوا معنا' };
  return { key: 'closed', label: 'مغلق حاليًا', sub: 'المتجر لا يستقبل الطلبات الآن' };
}

function categoryOf(id) {
  return state.categories.find((c) => c.id === id) || null;
}

function productStockState(product) {
  const stock = Number(product?.stock) || 0;
  if (stock <= 0) return { key: 'out', short: 'منتهي', full: 'منتهي من المخزون' };
  if (stock <= 5) return { key: 'low', short: `منخفض · ${formatNumber(stock)}`, full: `كمية منخفضة (${formatNumber(stock)})` };
  return { key: 'ok', short: `متوفر · ${formatNumber(stock)}`, full: `متوفر (${formatNumber(stock)})` };
}

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------
function showToast(message, type = 'success', iconName = null) {
  const root = el('toastRoot');
  if (!root) return;
  const node = document.createElement('div');
  const isError = type === 'error';
  node.className = `toast${isError ? ' is-error' : ''}`;
  node.setAttribute('role', isError ? 'alert' : 'status');
  const ic = iconName || (isError ? 'alert-circle' : type === 'info' ? 'info' : 'check-circle');
  node.innerHTML = `${icon(ic, 16)}<span>${escapeHtml(message)}</span>`;
  root.appendChild(node);
  while (root.children.length > 3) root.firstElementChild.remove();
  setTimeout(() => {
    node.classList.add('is-out');
    setTimeout(() => node.remove(), 280);
  }, 3400);
}

function setButtonBusy(btn, busy, label = null) {
  if (!btn) return;
  btn.disabled = Boolean(busy);
  btn.classList.toggle('is-loading', Boolean(busy));
  btn.setAttribute('aria-busy', busy ? 'true' : 'false');
  const spinner = btn.querySelector('.spinner');
  if (spinner) spinner.hidden = !busy;
  if (label) {
    const labelEl = btn.querySelector('.btn-label');
    if (labelEl) labelEl.textContent = label;
  }
}

// ---------------------------------------------------------------------------
// Modals & confirm dialog
// ---------------------------------------------------------------------------
function modalShell({ size = 'is-lg', iconName = 'info', iconTone = 'is-teal', title, subtitle = '', body = '', footer = '' }) {
  return `<div class="modal-backdrop admin-modal" data-modal-backdrop>
    <div class="modal ${size}" role="dialog" aria-modal="true" aria-labelledby="adminModalTitle">
      <div class="modal-header">
        <div class="am-head">
          <span class="am-head-ic ${iconTone}">${icon(iconName, 20)}</span>
          <div>
            <h3 id="adminModalTitle">${title}</h3>
            ${subtitle ? `<p>${subtitle}</p>` : ''}
          </div>
        </div>
        <button type="button" class="modal-close" data-modal-close aria-label="إغلاق النافذة">${icon('x', 19)}</button>
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-footer">${footer}</div>` : ''}
    </div>
  </div>`;
}

function openModal(html, { type, id = null, focus = null } = {}) {
  const root = el('adminModalRoot');
  if (!root) return;
  if (!root.firstElementChild) {
    modalReturnFocus = document.activeElement && document.activeElement.getClientRects().length ? document.activeElement : null;
  }
  currentModal = { type, id };
  confirmHandler = null;
  confirmCancel = null;
  confirmBusy = false;
  root.innerHTML = html;
  document.body.classList.add('has-modal');
  setTimeout(() => {
    const scope = el('adminModalRoot');
    if (!scope || !scope.firstElementChild) return;
    // Never steal focus if the user already clicked or started typing inside the modal
    // during the opening delay (e.g. moving quickly to the price field).
    const active = document.activeElement;
    if (active && active !== document.body && scope.contains(active)) return;
    const target = (focus && scope.querySelector(focus)) || scope.querySelector('.modal-close') || scope.querySelector('button, a[href], input, select, textarea');
    target?.focus({ preventScroll: true });
  }, 50);
}

function closeModal({ restore = true } = {}) {
  const root = el('adminModalRoot');
  if (!root) return;
  const had = Boolean(root.firstElementChild);
  const cancelCb = confirmCancel;
  root.innerHTML = '';
  currentModal = null;
  confirmHandler = null;
  confirmCancel = null;
  confirmBusy = false;
  pendingNav = null;
  productDraft = null;
  productSaving = false;
  productUploading = false;
  productAiBusy = false;
  productAiRun += 1;
  if (productAiAbort) {
    try { productAiAbort.abort(); } catch { /* ignore */ }
    productAiAbort = null;
  }
  inquirySaving = false;
  document.body.classList.remove('has-modal');
  if (had && restore && modalReturnFocus && modalReturnFocus.getClientRects().length) {
    modalReturnFocus.focus({ preventScroll: true });
  }
  modalReturnFocus = null;
  if (cancelCb) {
    try { cancelCb(); } catch (err) { console.warn('[admin] confirm cancel handler failed', err); }
  }
}

function openConfirm({ title, message, confirmLabel = 'تأكيد', cancelLabel = 'إلغاء', tone = 'red', iconName = 'alert-circle', onConfirm, onCancel = null }) {
  const cancelBtn = cancelLabel ? `<button type="button" class="btn btn-outline" data-modal-close>${escapeHtml(cancelLabel)}</button>` : '';
  const html = `<div class="modal-backdrop admin-modal" data-modal-backdrop>
    <div class="modal is-sm confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirmTitle" aria-describedby="confirmMessage">
      <div class="modal-body">
        <span class="confirm-ic is-${tone}">${icon(iconName, 24)}</span>
        <h3 id="confirmTitle">${escapeHtml(title)}</h3>
        <p id="confirmMessage">${escapeHtml(message)}</p>
      </div>
      <div class="modal-footer">
        ${cancelBtn}
        <button type="button" class="btn btn-${tone === 'amber' ? 'amber' : tone === 'teal' ? 'primary' : 'danger'}" data-action="confirm-ok">
          <span class="btn-label">${escapeHtml(confirmLabel)}</span>
          <span class="spinner" hidden aria-hidden="true"></span>
        </button>
      </div>
    </div>
  </div>`;
  openModal(html, { type: 'confirm' });
  // openModal clears handlers, so assign afterwards.
  confirmHandler = onConfirm || null;
  confirmCancel = onCancel || null;
  setTimeout(() => el('adminModalRoot')?.querySelector('.confirm-dialog [data-modal-close]')?.focus({ preventScroll: true }), 60);
}

async function runConfirm() {
  if (confirmBusy || !confirmHandler) return;
  confirmBusy = true;
  const btn = document.querySelector('[data-action="confirm-ok"]');
  const handler = confirmHandler;
  setButtonBusy(btn, true);
  try {
    await handler();
    confirmHandler = null;
    confirmCancel = null;
    closeModal();
  } catch (err) {
    console.warn('[admin] confirm action failed', err);
    showToast(mapActionError(err, 'تعذّر إتمام العملية. حاولوا مرة أخرى.'), 'error');
    if (btn && btn.isConnected) setButtonBusy(btn, false);
  } finally {
    confirmBusy = false;
  }
}

// ---------------------------------------------------------------------------
// Error mapping
// ---------------------------------------------------------------------------
function mapAuthError(err) {
  const code = err?.code || '';
  const msg = String(err?.message || '');
  if (code === 'INVALID_CREDENTIALS') return 'البريد الإلكتروني أو كلمة المرور غير صحيحة. تحققوا من البيانات وأعيدوا المحاولة.';
  if (code === 'NOT_ADMIN') return 'هذا الحساب غير مصرح له بالدخول إلى لوحة التحكم. اطلبوا من مسؤول النظام إضافته إلى جدول admins.';
  if (code === 'SETUP_INCOMPLETE') return 'قاعدة البيانات غير مهيأة بالكامل: نفّذوا ملف supabase/schema.sql في مشروع Supabase ثم أضيفوا بريدكم إلى جدول admins.';
  if (/network|fetch|failed to fetch|load failed|timeout/i.test(msg + code)) return 'تعذّر الاتصال بخدمة المصادقة. تحققوا من اتصالكم بالإنترنت ثم أعيدوا المحاولة.';
  if (/rate|too many/i.test(msg)) return 'محاولات كثيرة خلال وقت قصير. انتظروا دقيقة ثم أعيدوا المحاولة.';
  if (/invalid.*email|email.*invalid/i.test(msg)) return 'صيغة البريد الإلكتروني غير صحيحة.';
  return 'تعذّر تسجيل الدخول. حاولوا مرة أخرى.';
}

function mapActionError(err, fallback = 'تعذّر تنفيذ العملية. حاولوا مرة أخرى.') {
  const code = err?.code || '';
  const msg = String(err?.message || '');
  if (code === 'SETUP_INCOMPLETE') return 'قاعدة البيانات غير مهيأة: نفّذوا supabase/schema.sql ثم أضيفوا حسابكم إلى جدول admins.';
  if (code === '42501' || /row-level security|permission denied|not authorized|jwt/i.test(msg)) return 'ليس لديكم صلاحية تنفيذ هذا الإجراء، أو انتهت صلاحية الجلسة. سجّلوا الدخول مجددًا.';
  if (/fetch|network|load failed|timeout|offline/i.test(msg + code)) return 'تعذّر الاتصال بالخادم. تحققوا من اتصالكم بالإنترنت ثم أعيدوا المحاولة.';
  return fallback;
}

function mapProductError(err) {
  const code = err?.code || '';
  const msg = String(err?.message || '');
  if (code === 'INVALID_IMAGE') return 'الملف المختار ليس صورة صالحة. اختروا صورة PNG أو JPG أو WEBP أو SVG.';
  if (code === 'STORAGE_FULL') return 'مساحة التخزين المحلية ممتلئة. احذفوا بعض الصور المرفوعة أو استخدموا رابط صورة بدل الرفع.';
  if (code === 'INVALID_PRICE') return 'السعر المدخل غير صالح.';
  if (code === 'INVALID_OLD_PRICE') return 'السعر القديم يجب أن يكون أكبر من السعر الحالي.';
  return mapActionError(err, 'تعذّر حفظ المنتج. حاولوا مرة أخرى.');
}

// ---------------------------------------------------------------------------
// Boot & login
// ---------------------------------------------------------------------------
async function boot() {
  initPWA({ install: false });
  bindEvents();
  setupModeUI();
  const admin = getAdminIdentity();
  if (el('loginEmail')) el('loginEmail').value = admin.email;
  if (el('loginPhone')) el('loginPhone').value = admin.phone;

  try {
    await initBackend();
  } catch (err) {
    console.error('[admin] backend init failed', err);
    showLogin();
    showSetupProblem('تعذّر الاتصال بقاعدة البيانات. تحققوا من إعدادات Supabase في config.js ومن اتصالكم بالإنترنت.');
    return;
  }

  try {
    const unsubscribe = backend.onAuthStateChange((session) => {
      if (!state.authorized) return;
      if (!session && !state.loggingOut) {
        location.replace('login.html?expired=1');
      }
    });
    if (typeof unsubscribe === 'function') unsubs.push(unsubscribe);
  } catch (err) {
    console.warn('[admin] auth listener failed', err);
  }

  try {
    const session = await backend.getSession();
    const local = getUserSession();
    const allowed = Boolean(
      session &&
      normalizeEmail(session.user?.email) === admin.email &&
      local?.email === admin.email &&
      isAdminUserSession(local) &&
      (await backend.isAdmin()),
    );
    if (allowed) {
      enterApp(session);
    } else {
      // Dedicated login page: dashboard is reserved for the approved admin email + phone.
      location.replace('login.html');
      return;
    }
  } catch (err) {
    console.warn('[admin] session check failed', err);
    showLogin();
    if (err?.code === 'SETUP_INCOMPLETE') {
      showSetupProblem('قاعدة البيانات غير مهيأة بالكامل: نفّذوا ملف supabase/schema.sql في مشروع Supabase ثم أضيفوا بريدكم إلى جدول admins.');
    } else {
      showSetupProblem(mapActionError(err, 'تعذّر التحقق من الجلسة. تحققوا من الاتصال ثم أعيدوا المحاولة.'));
    }
  }
}

function setupModeUI() {
  const badge = el('modeBadge');
  if (badge) {
    badge.textContent = isDemo ? 'وضع تجريبي' : 'Supabase مباشر';
    badge.classList.toggle('is-live', !isDemo);
    badge.title = isSupabaseConfigured ? 'متصل بمشروع Supabase' : 'بيانات محلية تجريبية في هذا المتصفح';
  }
  const demoNotice = el('demoNotice');
  if (demoNotice) demoNotice.hidden = !isDemo;
  if (!isDemo) el('setupNotice')?.setAttribute('hidden', '');
  updateOnlineState();
  window.addEventListener('online', updateOnlineState);
  window.addEventListener('offline', updateOnlineState);
}

function updateOnlineState() {
  const indicator = el('liveIndicator');
  if (!indicator) return;
  const online = navigator.onLine !== false;
  indicator.dataset.state = online ? 'online' : 'offline';
  indicator.title = online ? 'التحديثات الفورية نشطة' : 'لا يوجد اتصال بالإنترنت — ستُحدَّث البيانات عند العودة';
  const label = indicator.querySelector('span');
  if (label) label.textContent = online ? 'مباشر' : 'غير متصل';
}

function showSetupProblem(message) {
  const box = el('setupNotice');
  const text = el('setupNoticeText');
  if (!box || !text) return;
  text.textContent = message;
  box.hidden = false;
}

function setLoginError(message) {
  const box = el('loginError');
  if (!box) return;
  box.textContent = message || '';
  box.classList.toggle('is-visible', Boolean(message));
}

function setLoginLoading(busy) {
  state.loginBusy = Boolean(busy);
  const btn = el('loginSubmit');
  if (!btn) return;
  setButtonBusy(btn, busy);
  btn.querySelector('.btn-label').textContent = busy ? 'جارٍ التحقق من البيانات…' : 'دخول مباشر';
  el('loginEmail').disabled = busy;
  el('loginPassword').disabled = busy;
}

function showLogin() {
  stopRealtime();
  state.authorized = false;
  state.session = null;
  state.loaded = false;
  state.loadError = null;
  state.orders = [];
  state.inquiries = [];
  state.products = [];
  state.categories = [];
  state.settings = null;
  settingsDirty = false;
  settingsSaving = false;
  settingsEpoch += 1;
  settingsRenderedJSON = null;
  refreshToken += 1;
  productDraft = null;
  closeModal({ restore: false });
  el('adminApp').hidden = true;
  el('loginView').hidden = false;
  document.body.classList.remove('has-modal');
  el('adminApp')?.classList.remove('is-sidebar-open');
  if (el('sidebarBackdrop')) el('sidebarBackdrop').hidden = true;
  setLoginError('');
  setLoginLoading(false);
  el('loginPassword').value = '';
  const demoNotice = el('demoNotice');
  if (demoNotice) demoNotice.hidden = !isDemo;
  if (!isDemo) el('setupNotice')?.setAttribute('hidden', '');
  const admin = getAdminIdentity();
  if (el('loginEmail') && !el('loginEmail').value) el('loginEmail').value = admin.email;
  if (el('loginPhone') && !el('loginPhone').value) el('loginPhone').value = admin.phone;
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  setTimeout(() => el('loginEmail')?.focus({ preventScroll: true }), 80);
}

async function handleLoginSubmit(event) {
  event.preventDefault();
  if (state.loginBusy) return;
  setLoginError('');
  el('setupNotice')?.setAttribute('hidden', '');
  const email = normalizeEmail(el('loginEmail').value);
  const phone = normalizePhoneLocal(el('loginPhone')?.value || '');
  const password = el('loginPassword').value;
  el('loginEmail').value = email;
  if (el('loginPhone')) el('loginPhone').value = phone;
  if (!email || !isValidEmail(email)) {
    setLoginError('أدخلوا بريدًا إلكترونيًا صحيحًا.');
    el('loginEmail').focus();
    return;
  }
  if (!/^0[567]\d{8}$/.test(phone)) {
    setLoginError('أدخلوا رقم هاتف المشرف بشكل صحيح (يبدأ بـ 05 أو 06 أو 07).');
    el('loginPhone')?.focus();
    return;
  }
  if (!isAdminIdentity(email, phone)) {
    setLoginError('لوحة التحكم مخصصة للمشرف المعتمد فقط: البريد الإلكتروني أو رقم الهاتف غير مطابق.');
    return;
  }
  if (!password) {
    setLoginError('أدخلوا كلمة المرور.');
    el('loginPassword').focus();
    return;
  }
  setLoginLoading(true);
  try {
    const session = await backend.signIn(email, password);
    if (!session) throw Object.assign(new Error('NO_SESSION'), { code: 'NO_SESSION' });
    el('loginPassword').value = '';
    enterApp(session);
    showToast('مرحبًا بكم في لوحة التحكم', 'success', 'shield');
  } catch (err) {
    if (err?.code === 'SETUP_INCOMPLETE') {
      showSetupProblem('قاعدة البيانات غير مهيأة بالكامل: نفّذوا ملف supabase/schema.sql ثم أضيفوا بريدكم إلى جدول admins.');
    }
    setLoginError(mapAuthError(err));
    if (err?.code === 'INVALID_CREDENTIALS') {
      el('loginPassword').focus();
      el('loginPassword').select();
    }
  } finally {
    setLoginLoading(false);
  }
}

function enterApp(session) {
  state.session = session;
  state.authorized = true;
  state.loadError = null;
  const admin = getAdminIdentity();
  saveUserSession({ email: admin.email, phone: admin.phone, role: 'admin', adminVerified: true });
  el('loginView').hidden = true;
  el('adminApp').hidden = false;
  el('setupNotice')?.setAttribute('hidden', '');
  renderUser();
  closeSidebar();
  startRealtime();
  const hashView = (location.hash || '').replace(/^#\/?/, '');
  const initial = VIEWS.includes(hashView) ? hashView : 'overview';
  switchView(initial, { updateHash: false });
  refreshData();
}

function renderUser() {
  const user = state.session?.user || {};
  const email = user.email || DEMO_ADMIN.email || 'admin';
  const meta = user.user_metadata || {};
  const name = meta.full_name || meta.name || (isDemo ? 'الصيدلي (تجريبي)' : 'الصيدلي');
  const nameEl = el('sidebarUserName');
  const emailEl = el('sidebarUserEmail');
  const avatarEl = el('sidebarAvatar');
  if (nameEl) nameEl.textContent = name;
  if (emailEl) emailEl.textContent = email;
  if (avatarEl) avatarEl.textContent = firstChar(name, 'ص');
}

async function handleLogout() {
  if (state.loggingOut) return;
  state.loggingOut = true;
  const btn = el('logoutBtn');
  if (btn) btn.disabled = true;
  try {
    await backend.signOut();
    clearUserSession();
    location.replace('login.html?logout=1');
  } catch (err) {
    console.warn('[admin] logout failed', err);
    showToast(mapActionError(err, 'تعذّر تسجيل الخروج. حاولوا مرة أخرى.'), 'error');
    state.loggingOut = false;
    if (btn) btn.disabled = false;
  }
}

// ---------------------------------------------------------------------------
// Realtime + data refresh
// ---------------------------------------------------------------------------
function stopRealtime() {
  for (const fn of unsubs.splice(0)) {
    try { fn(); } catch { /* ignore */ }
  }
}

function startRealtime() {
  stopRealtime();
  const schedule = debounce(() => {
    if (state.authorized) refreshData({ silent: true });
  }, 380);

  const guard = (fn) => (msg) => {
    if (!state.authorized) return;
    // Local demo events are already reflected in state by the calling handler; only remote changes need a refetch.
    if (msg && msg.source === 'local') return;
    try { fn(msg || {}); } catch (err) { console.warn('[admin] realtime handler failed', err); }
  };

  unsubs.push(backend.subscribe('orders', guard((msg) => {
    // Ignore redacted/empty payloads; the debounced refetch below still updates the badge/list.
    if (msg.action === 'INSERT' && msg.row && msg.row.customer_name) {
      showToast(`طلب جديد: ${msg.row.customer_name}`, 'success', 'bag');
    }
    schedule();
  })));

  unsubs.push(backend.subscribe('inquiries', guard((msg) => {
    if (msg.action === 'INSERT' && msg.row && msg.row.customer_name) {
      showToast(`استفسار جديد من ${msg.row.customer_name}`, 'info', 'message');
    }
    schedule();
  })));

  unsubs.push(backend.subscribe('products', guard(() => schedule())));
  unsubs.push(backend.subscribe('settings', guard(() => schedule())));
}

async function refreshData({ silent = false } = {}) {
  if (!state.authorized) return false;
  const token = ++refreshToken;
  const settingsEpochAtStart = settingsEpoch;
  if (!silent && !state.loaded) {
    state.loadError = null;
    renderCurrentView();
  }
  try {
    const [orders, inquiries, products, settings, categories] = await Promise.all([
      backend.getOrders(),
      backend.getInquiries(),
      backend.getProducts({ includeInactive: true }),
      backend.getSettings(),
      backend.getCategories(),
    ]);
    if (token !== refreshToken) return false;
    state.orders = orders || [];
    state.inquiries = inquiries || [];
    state.products = products || [];
    // A settings save completed while this refetch was in flight: keep the newer local row.
    if (settingsEpochAtStart === settingsEpoch) state.settings = settings || null;
    state.categories = categories || [];
    state.loaded = true;
    state.loadError = null;
    if (ui.products.category !== 'all' && !categoryOf(ui.products.category)) {
      ui.products.category = 'all';
    }
    renderChrome();
    if (state.view === 'settings') {
      // Never rebuild the form while editing/saving, nor on stale refetches or our own
      // Realtime echo with identical settings (avoids clobbering toggles and focus).
      const unchanged = JSON.stringify(state.settings || null) === settingsRenderedJSON;
      if (!settingsDirty && !settingsSaving && settingsEpochAtStart === settingsEpoch && !unchanged) {
        renderSettings();
      }
    } else {
      renderCurrentView();
    }
    syncOpenOrderModal();
    return true;
  } catch (err) {
    if (token !== refreshToken) return false;
    console.warn('[admin] refresh failed', err);
    if (silent && state.loaded) {
      showToast('تعذّر تحديث البيانات. تحققوا من اتصالكم بالإنترنت.', 'error');
      return false;
    }
    state.loadError = err;
    state.loaded = false;
    renderChrome();
    renderCurrentView();
    return false;
  }
}

function syncOpenOrderModal() {
  if (currentModal?.type !== 'order') return;
  const order = state.orders.find((o) => o.id === currentModal.id);
  if (order) updateOrderModal(order);
}

async function manualRefresh() {
  const btn = el('refreshBtn');
  if (!btn || btn.classList.contains('is-spinning') || !state.authorized) return;
  btn.classList.add('is-spinning');
  btn.disabled = true;
  try {
    let ok = false;
    if (!state.loaded) {
      state.loadError = null;
      ok = await refreshData({ silent: false });
    } else {
      ok = await refreshData({ silent: true });
    }
    if (ok) showToast('تم تحديث البيانات', 'success', 'refresh');
    else if (!state.loaded) showToast('تعذّر تحميل البيانات. حاولوا مجددًا.', 'error');
  } finally {
    btn.classList.remove('is-spinning');
    btn.disabled = false;
  }
}

// ---------------------------------------------------------------------------
// Navigation, sidebar, chrome
// ---------------------------------------------------------------------------
function switchView(view, { updateHash = true } = {}) {
  if (!VIEWS.includes(view)) view = 'overview';
  state.view = view;
  for (const btn of $$('.nav-item[data-view]')) {
    const active = btn.dataset.view === view;
    btn.classList.toggle('is-active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  }
  for (const section of $$('.admin-view')) {
    section.hidden = section.dataset.view !== view;
  }
  const meta = VIEW_META[view];
  if (el('pageTitle')) el('pageTitle').textContent = meta.title;
  if (el('pageSubtitle')) el('pageSubtitle').textContent = meta.subtitle;
  document.title = `${meta.title} | لوحة تحكم صيدلية عبد العزيز إبراهيم`;
  if (updateHash) {
    const hash = `#${view}`;
    if (location.hash !== hash) history.replaceState(null, '', hash);
  }
  closeSidebar();
  if (state.authorized) renderCurrentView();
  const content = el('adminContent');
  if (content && updateHash) content.scrollTop = 0;
  if (updateHash) window.scrollTo({ top: 0, behavior: 'auto' });
}

function requestSwitchView(view, options = {}) {
  if (!VIEWS.includes(view)) return;
  if (view === state.view) {
    closeSidebar();
    if (state.authorized) renderCurrentView();
    return;
  }
  if (state.authorized && state.view === 'settings' && settingsDirty) {
    pendingNav = { view, options };
    openConfirm({
      title: 'مغادرة الإعدادات دون حفظ؟',
      message: 'لديكم تغييرات غير محفوظة في إعدادات المتجر. إذا غادرتم الصفحة الآن فستُفقد هذه التغييرات.',
      confirmLabel: 'مغادرة دون حفظ',
      cancelLabel: 'البقاء في الإعدادات',
      tone: 'amber',
      iconName: 'alert-circle',
      onConfirm: async () => {
        const target = pendingNav || { view, options };
        pendingNav = null;
        settingsDirty = false;
        settingsSaving = false;
        switchView(target.view, target.options);
      },
      onCancel: () => {
        pendingNav = null;
        if (options.fromHash && state.view) history.replaceState(null, '', `#${state.view}`);
      },
    });
    return;
  }
  switchView(view, options);
}

function openSidebar() {
  el('adminApp')?.classList.add('is-sidebar-open');
  const backdrop = el('sidebarBackdrop');
  if (backdrop) backdrop.hidden = false;
}

function closeSidebar() {
  el('adminApp')?.classList.remove('is-sidebar-open');
  const backdrop = el('sidebarBackdrop');
  if (backdrop) backdrop.hidden = true;
}

function renderChrome() {
  const status = storeStateInfo();
  const box = el('sidebarStatus');
  if (box) box.dataset.state = status.key;
  if (el('sidebarStatusLabel')) el('sidebarStatusLabel').textContent = status.label;
  if (el('sidebarStatusSub')) el('sidebarStatusSub').textContent = status.sub;

  const newOrders = state.orders.filter((o) => o.status === 'new').length;
  const ordersBadge = el('navOrdersBadge');
  if (ordersBadge) {
    ordersBadge.hidden = newOrders === 0;
    ordersBadge.textContent = formatNumber(newOrders);
  }
  const newInquiries = state.inquiries.filter((i) => i.status === 'new').length;
  const inqBadge = el('navInquiriesBadge');
  if (inqBadge) {
    inqBadge.hidden = newInquiries === 0;
    inqBadge.textContent = formatNumber(newInquiries);
  }
}

function applyPreset(view, preset) {
  if (!preset) return;
  if (view === 'orders') {
    ui.orders.status = ORDER_STATUS[preset] ? preset : 'all';
    ui.orders.q = '';
    if (el('orderSearch')) el('orderSearch').value = '';
  } else if (view === 'inquiries') {
    ui.inquiries.status = INQUIRY_STATUS[preset] ? preset : 'all';
    ui.inquiries.q = '';
    if (el('inquirySearch')) el('inquirySearch').value = '';
  } else if (view === 'products') {
    ui.products.status = PRODUCT_FILTERS.some((f) => f.key === preset) ? preset : 'all';
    ui.products.q = '';
    if (el('productSearch')) el('productSearch').value = '';
  }
}

function renderCurrentView() {
  if (!state.authorized) return;
  if (!state.loaded) {
    if (state.loadError) renderViewError(state.view, state.loadError);
    else renderViewLoading(state.view);
    return;
  }
  switch (state.view) {
    case 'overview': renderOverview(); break;
    case 'orders': renderOrders(); break;
    case 'products': renderProducts(); break;
    case 'inquiries': renderInquiries(); break;
    case 'settings': renderSettings(); break;
    default: break;
  }
}

// ---------------------------------------------------------------------------
// Loading / error states per view
// ---------------------------------------------------------------------------
function loadingHtml(text = 'جارٍ تحميل البيانات…') {
  return `<span class="spinner is-dark" aria-hidden="true"></span><span>${escapeHtml(text)}</span>`;
}

function errorInner(err) {
  const setup = err?.code === 'SETUP_INCOMPLETE';
  const text = setup
    ? 'قاعدة البيانات غير مهيأة بالكامل: نفّذوا ملف supabase/schema.sql ثم أضيفوا بريدكم إلى جدول admins.'
    : mapActionError(err, 'تعذّر تحميل البيانات من الخادم. تحققوا من اتصالكم بالإنترنت ثم أعيدوا المحاولة.');
  return `<span class="empty-ic">${icon(setup ? 'settings' : 'alert-circle', 24)}</span>
    <h3>تعذّر تحميل البيانات</h3>
    <p>${escapeHtml(text)}</p>
    <button type="button" class="btn btn-primary btn-sm" data-action="retry-load">${icon('refresh', 16)}<span>إعادة المحاولة</span></button>`;
}

function renderViewLoading(view) {
  switch (view) {
    case 'overview':
      el('overviewRoot').innerHTML = `<div class="panel loading-state">${loadingHtml()}</div>`;
      break;
    case 'orders': {
      const wrap = el('view-orders')?.querySelector('.table-wrap');
      if (wrap) wrap.hidden = true;
      const empty = el('ordersEmpty');
      empty.hidden = false;
      empty.innerHTML = loadingHtml();
      break;
    }
    case 'products': {
      const wrap = el('view-products')?.querySelector('.table-wrap');
      if (wrap) wrap.hidden = true;
      const empty = el('productsEmpty');
      empty.hidden = false;
      empty.innerHTML = loadingHtml();
      break;
    }
    case 'inquiries':
      el('inquiryList').innerHTML = `<div class="panel loading-state" style="grid-column:1/-1">${loadingHtml()}</div>`;
      el('inquiriesEmpty').hidden = true;
      break;
    case 'settings':
      el('settingsRoot').innerHTML = `<div class="panel loading-state">${loadingHtml()}</div>`;
      break;
    default: break;
  }
}

function renderViewError(view, err) {
  const inner = errorInner(err);
  switch (view) {
    case 'overview':
      el('overviewRoot').innerHTML = `<div class="panel error-state">${inner}</div>`;
      break;
    case 'orders': {
      const wrap = el('view-orders')?.querySelector('.table-wrap');
      if (wrap) wrap.hidden = true;
      const empty = el('ordersEmpty');
      empty.hidden = false;
      empty.innerHTML = inner;
      break;
    }
    case 'products': {
      const wrap = el('view-products')?.querySelector('.table-wrap');
      if (wrap) wrap.hidden = true;
      const empty = el('productsEmpty');
      empty.hidden = false;
      empty.innerHTML = inner;
      break;
    }
    case 'inquiries':
      el('inquiryList').innerHTML = '';
      const empty = el('inquiriesEmpty');
      empty.hidden = false;
      empty.innerHTML = inner;
      break;
    case 'settings':
      el('settingsRoot').innerHTML = `<div class="panel error-state">${inner}</div>`;
      break;
    default: break;
  }
}

function retryLoad() {
  if (!state.authorized) return;
  state.loadError = null;
  state.loaded = false;
  refreshData({ silent: false });
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------
function kpiCard({ view, preset = '', tone, iconName, label, valueHtml, suffix = '', footStart = '', footStartTone = '', footEnd = '', footEndTone = '' }) {
  return `<button type="button" class="kpi-card" data-action="goto-view" data-view="${view}"${preset ? ` data-preset="${preset}"` : ''}>
    <span class="kpi-top">
      <span class="kpi-label">${escapeHtml(label)}</span>
      <span class="kpi-ic is-${tone}">${icon(iconName, 19)}</span>
    </span>
    <span class="kpi-value">${valueHtml}${suffix ? `<small>${escapeHtml(suffix)}</small>` : ''}</span>
    <span class="kpi-foot"><span class="${footStartTone}">${footStart}</span><span class="${footEndTone}">${footEnd}</span></span>
  </button>`;
}

function overviewOrderItem(o) {
  const status = ORDER_STATUS[o.status] || ORDER_STATUS.new;
  const count = Array.isArray(o.items) ? o.items.reduce((sum, it) => sum + (Number(it.qty) || 0), 0) : 0;
  const place = o.delivery_method === 'pickup'
    ? 'استلام من الصيدلية'
    : [o.wilaya_name_ar || '', o.commune || ''].filter(Boolean).join(' · ') || 'توصيل';
  return `<button type="button" class="ov-item" data-action="open-order" data-id="${escapeHtml(o.id)}">
    <span class="ov-avatar ${status.tone}">${escapeHtml(firstChar(o.customer_name, 'ز'))}</span>
    <span class="ov-main">
      <strong>${escapeHtml(o.customer_name || 'زبون')} · <span dir="ltr">${escapeHtml(o.reference || '')}</span></strong>
      <small>${formatNumber(count)} منتج · ${escapeHtml(place)} · ${escapeHtml(timeAgo(o.created_at))}</small>
    </span>
    <span class="ov-side">
      <strong>${formatDZD(o.total)}</strong>
      <span class="badge ${status.pill}">${status.label}</span>
    </span>
  </button>`;
}

function overviewInquiryItem(i) {
  const status = INQUIRY_STATUS[i.status] || INQUIRY_STATUS.new;
  const type = INQUIRY_TYPE[i.inquiry_type] || INQUIRY_TYPE.availability;
  const preview = i.medicine_name || i.message || '—';
  return `<button type="button" class="ov-item" data-action="open-inquiry" data-id="${escapeHtml(i.id)}">
    <span class="ov-avatar ${status.tone === 'is-teal' ? 'is-amber' : status.tone}">${escapeHtml(firstChar(i.customer_name, 'ز'))}</span>
    <span class="ov-main">
      <strong>${escapeHtml(i.customer_name || 'زبون')} · ${type.label}</strong>
      <small>${escapeHtml(preview)} · ${escapeHtml(timeAgo(i.created_at))}</small>
    </span>
    <span class="ov-side">
      <span class="badge ${status.cls}">${status.label}</span>
    </span>
  </button>`;
}

function renderOverview() {
  const root = el('overviewRoot');
  if (!root) return;

  const orders = state.orders;
  const newOrders = orders.filter((o) => o.status === 'new');
  const todayStart = new Date(todayStartISO()).getTime();
  const todayOrders = orders.filter((o) => o.status !== 'cancelled' && new Date(o.created_at).getTime() >= todayStart);
  const todaySales = todayOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  const newInquiries = state.inquiries.filter((i) => i.status === 'new');
  const activeProducts = state.products.filter((p) => p.is_active !== false);
  const lowStock = activeProducts
    .filter((p) => (Number(p.stock) || 0) <= 5)
    .sort((a, b) => (Number(a.stock) || 0) - (Number(b.stock) || 0));
  const outCount = lowStock.filter((p) => (Number(p.stock) || 0) <= 0).length;
  const store = storeStateInfo();

  const kpis = [
    kpiCard({
      view: 'orders', preset: 'new', tone: 'is-amber', iconName: 'bag', label: 'طلبات جديدة',
      valueHtml: formatNumber(newOrders.length),
      footStart: `${formatNumber(todayOrders.length)} طلب اليوم`,
      footEnd: newOrders.length ? 'بانتظار المعالجة' : 'لا توجد طلبات معلقة',
      footEndTone: newOrders.length ? 'is-warn' : 'is-ok',
    }),
    kpiCard({
      view: 'orders', tone: 'is-teal', iconName: 'banknote', label: 'مبيعات اليوم',
      valueHtml: formatNumber(todaySales), suffix: 'د.ج',
      footStart: `${formatNumber(todayOrders.length)} طلب غير ملغى`,
      footEnd: store.label, footEndTone: store.key === 'open' ? 'is-ok' : 'is-warn',
    }),
    kpiCard({
      view: 'inquiries', preset: 'new', tone: 'is-blue', iconName: 'message', label: 'استفسارات جديدة',
      valueHtml: formatNumber(newInquiries.length),
      footStart: `${formatNumber(state.inquiries.length)} استفسار إجمالًا`,
      footEnd: newInquiries.length ? 'بانتظار الرد' : 'تمت معالجة الكل',
      footEndTone: newInquiries.length ? 'is-warn' : 'is-ok',
    }),
    kpiCard({
      view: 'products', preset: 'low', tone: outCount ? 'is-red' : lowStock.length ? 'is-amber' : 'is-green', iconName: 'package',
      label: 'مخزون منخفض أو منتهٍ',
      valueHtml: formatNumber(lowStock.length),
      footStart: `${formatNumber(outCount)} منتهٍ من المخزون`,
      footStartTone: outCount ? 'is-danger' : '',
      footEnd: `${formatNumber(activeProducts.length)} منتج نشط`,
    }),
  ].join('');

  const recentOrders = orders.slice(0, 6);
  const recentInquiries = state.inquiries.slice(0, 6);

  const html = `
    ${isDemo ? `<div class="notice notice-amber" style="align-items:center">
      ${icon('info', 18)}
      <span style="flex:1;min-width:200px">أنتم في <strong>الوضع التجريبي</strong>: كل التغييرات تُحفظ في هذا المتصفح فقط. لتفعيل المزامنة الحقيقية بين الأجهزة، اربطوا مشروع Supabase عبر <code>config.js</code> ونفّذوا <code>supabase/schema.sql</code>.</span>
    </div>` : ''}

    <div class="kpi-grid">${kpis}</div>

    <div class="overview-grid">
      <div class="panel">
        <div class="panel-head">
          <div><h3>أحدث الطلبات</h3><p>آخر 6 طلبات واردة من المتجر</p></div>
          <button type="button" class="btn btn-outline btn-sm" data-action="goto-view" data-view="orders">عرض كل الطلبات</button>
        </div>
        <div class="ov-list">${recentOrders.length
          ? recentOrders.map(overviewOrderItem).join('')
          : '<div class="ov-empty">لا توجد طلبات بعد. ستظهر الطلبات هنا فور وصولها من المتجر.</div>'}</div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <div><h3>أحدث الاستفسارات</h3><p>آخر 6 استفسارات طبية</p></div>
          <button type="button" class="btn btn-outline btn-sm" data-action="goto-view" data-view="inquiries">عرض الكل</button>
        </div>
        <div class="ov-list">${recentInquiries.length
          ? recentInquiries.map(overviewInquiryItem).join('')
          : '<div class="ov-empty">لا توجد استفسارات بعد. ستظهر هنا فور إرسال الزبائن لها.</div>'}</div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div><h3>إجراءات سريعة</h3><p>اختصارات للمهام المتكررة في الصيدلية</p></div>
        <span class="settings-updated">${icon('clock', 14)} ${escapeHtml(store.sub)}</span>
      </div>
      <div class="panel-body">
        <div class="quick-actions">
          <button type="button" class="quick-action" data-action="add-product">
            <span class="quick-ic is-teal">${icon('plus', 18)}</span>
            <span><strong>إضافة منتج</strong><small>منتج جديد إلى الكتالوج</small></span>
          </button>
          <button type="button" class="quick-action" data-action="goto-view" data-view="orders" data-preset="new">
            <span class="quick-ic is-amber">${icon('bag', 18)}</span>
            <span><strong>الطلبات الجديدة</strong><small>${formatNumber(newOrders.length)} طلب بانتظار المعالجة</small></span>
          </button>
          <button type="button" class="quick-action" data-action="goto-view" data-view="inquiries" data-preset="new">
            <span class="quick-ic is-blue">${icon('message', 18)}</span>
            <span><strong>الاستفسارات الجديدة</strong><small>${formatNumber(newInquiries.length)} استفسار بانتظار الرد</small></span>
          </button>
          <button type="button" class="quick-action" data-action="goto-view" data-view="settings">
            <span class="quick-ic is-slate">${icon('settings', 18)}</span>
            <span><strong>إعدادات المتجر</strong><small>${escapeHtml(store.label)} · التوصيل والدفع</small></span>
          </button>
        </div>
      </div>
    </div>`;

  root.innerHTML = html;
}

// ---------------------------------------------------------------------------
// Orders — list, status updates, WhatsApp, receipt printing
// ---------------------------------------------------------------------------
function renderOrders() {
  const orders = state.orders;
  const counts = { all: orders.length };
  for (const key of ORDER_STATUS_KEYS) counts[key] = orders.filter((o) => o.status === key).length;

  const pills = el('orderFilters');
  if (pills) {
    const all = [{ key: 'all', label: 'الكل', dot: '#94A3B8' }, ...ORDER_STATUS_KEYS.map((key) => ({ key, label: ORDER_STATUS[key].label, dot: ORDER_STATUS[key].dot }))];
    pills.innerHTML = all.map(({ key, label, dot }) => `<button type="button" class="pill${ui.orders.status === key ? ' is-active' : ''}" role="tab" aria-selected="${ui.orders.status === key}" data-action="order-filter" data-status="${key}">
      <span class="pill-dot" style="background:${dot}"></span>${label}<span class="pill-count">${formatNumber(counts[key] || 0)}</span>
    </button>`).join('');
  }
  const clearBtn = el('orderSearchClear');
  if (clearBtn) clearBtn.hidden = !ui.orders.q;

  const list = orders.filter((o) => {
    if (ui.orders.status !== 'all' && o.status !== ui.orders.status) return false;
    return includesQuery([
      o.reference, o.customer_name, o.phone, o.wilaya_name_ar, o.wilaya_name_fr, o.commune, o.address,
      PAYMENT_LABEL[o.payment_method], DELIVERY_LABEL[o.delivery_method], o.notes,
    ], ui.orders.q);
  });

  const body = el('ordersBody');
  const wrap = el('view-orders')?.querySelector('.table-wrap');
  const empty = el('ordersEmpty');
  if (!body || !wrap || !empty) return;

  if (!list.length) {
    wrap.hidden = true;
    body.innerHTML = '';
    empty.hidden = false;
    if (!orders.length) {
      empty.innerHTML = `<span class="empty-ic">${icon('bag', 24)}</span>
        <h3>لا توجد طلبات بعد</h3>
        <p>عندما يرسل الزبون طلبًا من المتجر سيظهر هنا فورًا مع إشعار وتحديث تلقائي.</p>`;
    } else {
      empty.innerHTML = `<span class="empty-ic">${icon('search', 24)}</span>
        <h3>لا توجد طلبات مطابقة</h3>
        <p>جرّبوا تغيير الحالة أو مسح كلمة البحث لعرض جميع الطلبات.</p>
        <button type="button" class="btn btn-outline btn-sm" data-action="clear-order-filters">${icon('refresh', 15)}<span>إعادة ضبط التصفية</span></button>`;
    }
    return;
  }

  wrap.hidden = false;
  empty.hidden = true;
  empty.innerHTML = '';
  body.innerHTML = list.map(orderRowHtml).join('');
}

function orderRowHtml(o) {
  const status = ORDER_STATUS[o.status] || ORDER_STATUS.new;
  const itemCount = Array.isArray(o.items) ? o.items.reduce((sum, it) => sum + (Number(it.qty) || 0), 0) : 0;
  const dest = o.delivery_method === 'pickup'
    ? `<small>${escapeHtml(PICKUP_ADDRESS)}</small>`
    : `<small>${escapeHtml([o.wilaya_name_ar, o.commune, o.address].filter(Boolean).join(' · '))}</small>`;
  return `<tr data-order-id="${escapeHtml(o.id)}">
    <td class="cell-main" data-label="الطلب">
      <div class="order-ref">
        <strong dir="ltr">${escapeHtml(o.reference || '—')}</strong>
        <small>${escapeHtml(formatDate(o.created_at))}</small>
      </div>
      <span class="badge mobile-only ${status.pill}">${status.label}</span>
    </td>
    <td data-label="الزبون">
      <div class="cust-cell">
        <strong>${escapeHtml(o.customer_name || 'زبون')}</strong>
        <small dir="ltr">${escapeHtml(o.phone || '')}</small>
      </div>
    </td>
    <td data-label="التوصيل">
      <div class="dest-cell">
        <span class="chip chip-teal">${escapeHtml(DELIVERY_LABEL[o.delivery_method] || o.delivery_method)}</span>
        ${dest}
      </div>
    </td>
    <td data-label="الدفع">
      <div class="dest-cell">
        <span class="chip chip-slate">${escapeHtml(PAYMENT_LABEL[o.payment_method] || o.payment_method)}</span>
        <small>${formatNumber(itemCount)} منتج</small>
      </div>
    </td>
    <td data-label="المجموع"><span class="order-total">${formatDZD(o.total)}</span></td>
    <td data-label="الحالة">
      <select class="status-select status-${o.status}" data-order-status data-id="${escapeHtml(o.id)}" aria-label="حالة الطلب ${escapeHtml(o.reference || '')}">
        ${ORDER_STATUS_KEYS.map((key) => `<option value="${key}"${key === o.status ? ' selected' : ''}>${ORDER_STATUS[key].label}</option>`).join('')}
      </select>
    </td>
    <td class="cell-actions" data-label="إجراءات">
      <div class="row-actions">
        <button type="button" class="act-btn" data-action="open-order" data-id="${escapeHtml(o.id)}" title="عرض التفاصيل" aria-label="عرض تفاصيل الطلب ${escapeHtml(o.reference || '')}">${icon('eye', 17)}</button>
        <a class="act-btn is-wa" href="${escapeHtml(waLink(o.phone, orderWaMessage(o)))}" target="_blank" rel="noopener" title="مراسلة الزبون عبر واتساب" aria-label="مراسلة ${escapeHtml(o.customer_name || 'الزبون')} عبر واتساب">${icon('whatsapp', 17)}</a>
        <a class="act-btn" href="tel:${escapeHtml(phoneToIntl(o.phone))}" title="اتصال بالزبون" aria-label="الاتصال بالزبون ${escapeHtml(o.customer_name || '')}">${icon('phone', 16)}</a>
        <button type="button" class="act-btn is-print" data-action="print-order" data-id="${escapeHtml(o.id)}" title="طباعة وصل الاستلام" aria-label="طباعة وصل الطلب ${escapeHtml(o.reference || '')}">${icon('printer', 17)}</button>
      </div>
    </td>
  </tr>`;
}

function orderWaMessage(order, statusOverride = null) {
  const status = statusOverride || order.status;
  const name = order.customer_name || 'الزبون';
  const ref = order.reference || '';
  const lines = [`السلام عليكم ${name}، معكم صيدلية عبد العزيز إبراهيم – بونورة.`];
  lines.push(`بخصوص طلبكم رقم ${ref} (المجموع: ${formatDZD(order.total)}):`);
  switch (status) {
    case 'preparing':
      lines.push('طلبكم قيد التحضير حاليًا، وسنوافيكم بتفاصيل الاستلام أو التوصيل فور جهوزه.');
      break;
    case 'out_for_delivery':
      lines.push(order.delivery_method === 'pickup'
        ? `طلبكم جاهز للاستلام من الصيدلية (${PICKUP_ADDRESS}).`
        : 'طلبكم في الطريق إليكم. يرجى البقاء على اتصال.');
      break;
    case 'completed':
      lines.push('تم تسليم طلبكم بنجاح. شكرًا لثقتكم، نتمنى لكم دوام الصحة والعافية.');
      break;
    case 'cancelled':
      lines.push('نعتذر منكم، تم إلغاء طلبكم. للاستفسار يمكنكم الرد على هذه الرسالة.');
      break;
    default:
      lines.push('استلمنا طلبكم بنجاح وهو قيد المراجعة. هل تؤكدون الطلب؟');
  }
  if (order.payment_method && order.payment_method !== 'cod' && status !== 'completed' && status !== 'cancelled') {
    lines.push(`طريقة الدفع المختارة: ${PAYMENT_LABEL[order.payment_method] || order.payment_method}. يرجى إرسال صورة وصل الدفع مع رقم الطلب لتأكيده.`);
  }
  lines.push(`— ${PHARMACY.nameAr}، ${PHARMACY.addressAr}.`);
  return lines.join('\n');
}

function openOrderModal(id) {
  const order = state.orders.find((o) => o.id === id);
  if (!order) {
    showToast('لم يتم العثور على الطلب. حدّثوا البيانات وأعيدوا المحاولة.', 'error');
    return;
  }
  openModal(orderModalHtml(order), { type: 'order', id });
}

function orderModalHtml(o) {
  const status = ORDER_STATUS[o.status] || ORDER_STATUS.new;
  const items = Array.isArray(o.items) ? o.items : [];
  const isPickup = o.delivery_method === 'pickup';
  const waHref = waLink(o.phone, orderWaMessage(o));
  const itemsHtml = items.map((it) => `<tr>
    <td>
      <div class="item-prod">
        <img src="${escapeHtml(safeImageSrc(it.image_url))}" alt="" width="36" height="36" loading="lazy">
        <div><strong>${escapeHtml(it.name_ar || it.product_id || 'منتج')}</strong><small>${escapeHtml(it.name_fr || '')}</small></div>
      </div>
    </td>
    <td>${formatNumber(it.qty)}</td>
    <td>${formatDZD(it.unit_price)}</td>
    <td class="item-line-total">${formatDZD(it.line_total)}</td>
  </tr>`).join('');

  const body = `
    <div class="detail-grid is-3">
      <div class="detail-card">
        <h4>${icon('user', 14)} الزبون</h4>
        <p><strong>${escapeHtml(o.customer_name || 'زبون')}</strong></p>
        <p><a class="contact-line" href="tel:${escapeHtml(phoneToIntl(o.phone))}" dir="ltr">${icon('phone', 14)} ${escapeHtml(o.phone || '')}</a></p>
        <p><a class="contact-line" href="${escapeHtml(waLink(o.phone, ''))}" target="_blank" rel="noopener" dir="ltr">${icon('whatsapp', 14)} ${escapeHtml(o.phone || '')}</a></p>
      </div>
      <div class="detail-card">
        <h4>${icon('truck', 14)} التوصيل</h4>
        <p><span class="chip chip-teal">${escapeHtml(DELIVERY_LABEL[o.delivery_method] || o.delivery_method)}</span></p>
        ${isPickup
          ? `<p>${escapeHtml(PICKUP_ADDRESS)}</p><p>لا توجد رسوم توصيل.</p>`
          : `<p><strong>${escapeHtml(o.wilaya_name_ar || '')}</strong> <small>(رمز ${escapeHtml(o.wilaya_code || '')})</small></p>
             <p>البلدية: ${escapeHtml(o.commune || '—')}</p>
             <p>العنوان: ${escapeHtml(o.address || '—')}</p>`}
      </div>
      <div class="detail-card">
        <h4>${icon('banknote', 14)} الدفع</h4>
        <p><strong>${escapeHtml(PAYMENT_LABEL[o.payment_method] || o.payment_method)}</strong></p>
        <p>${o.payment_method === 'cod' ? 'يدفع الزبون المبلغ نقدًا عند الاستلام.' : 'يتطلب تأكيد الدفع قبل التسليم (أرسلوا للزبون تفاصيل الدفع عبر واتساب).'}</p>
      </div>
    </div>

    ${o.notes ? `<div class="om-notes"><h4>ملاحظات الزبون</h4><p>${escapeHtml(o.notes)}</p></div>` : ''}

    <div class="om-section-title">
      <h4>المنتجات المطلوبة</h4>
      <span>${formatNumber(items.length)} سطر · ${formatNumber(items.reduce((sum, it) => sum + (Number(it.qty) || 0), 0))} وحدة</span>
    </div>
    <div class="items-wrap">
      <table class="items-table">
        <thead><tr><th>المنتج</th><th>الكمية</th><th>سعر الوحدة</th><th>المجموع</th></tr></thead>
        <tbody>${itemsHtml || '<tr><td colspan="4">لا توجد منتجات في هذا الطلب.</td></tr>'}</tbody>
      </table>
    </div>

    <div class="om-bottom">
      <div class="om-status-card">
        <h4>حالة الطلب</h4>
        <select class="status-select status-${o.status}" id="omStatus" data-order-status data-id="${escapeHtml(o.id)}" aria-label="حالة الطلب">
          ${ORDER_STATUS_KEYS.map((key) => `<option value="${key}"${key === o.status ? ' selected' : ''}>${ORDER_STATUS[key].label}</option>`).join('')}
        </select>
        <small id="omStatusHint">تُحفظ الحالة تلقائيًا عند تغييرها. آخر تحديث: ${escapeHtml(formatDate(o.updated_at))}</small>
      </div>
      <div class="totals-box">
        <div class="t-row"><span>مجموع المنتجات</span><strong>${formatDZD(o.subtotal)}</strong></div>
        <div class="t-row"><span>${isPickup ? 'الاستلام من الصيدلية' : 'رسوم التوصيل'}</span><strong>${Number(o.delivery_fee) > 0 ? formatDZD(o.delivery_fee) : 'مجاني'}</strong></div>
        <div class="t-row is-grand"><span>المجموع الإجمالي</span><strong>${formatDZD(o.total)}</strong></div>
      </div>
    </div>`;

  const footer = `
    <a class="btn btn-wa" id="omWaBtn" href="${escapeHtml(waHref)}" target="_blank" rel="noopener">${icon('whatsapp', 17)}<span>مراسلة الزبون عبر واتساب</span></a>
    <div class="am-foot-group">
      <a class="btn btn-outline" href="tel:${escapeHtml(phoneToIntl(o.phone))}">${icon('phone', 16)}<span>اتصال</span></a>
      <button type="button" class="btn btn-outline" data-action="print-order" data-id="${escapeHtml(o.id)}">${icon('printer', 16)}<span>طباعة الوصل</span></button>
      <button type="button" class="btn btn-ghost" data-modal-close>إغلاق</button>
    </div>`;

  return modalShell({
    size: 'is-xl',
    iconName: 'bag',
    iconTone: 'is-amber',
    title: `تفاصيل الطلب <span dir="ltr">${escapeHtml(o.reference || '')}</span> <span class="badge ${status.pill}" style="vertical-align:middle;margin-inline-start:4px">${status.label}</span>`,
    subtitle: `أُنشئ في ${escapeHtml(formatDate(o.created_at))} · ${escapeHtml(timeAgo(o.created_at))}`,
    body,
    footer,
  });
}

function updateOrderModal(order) {
  const sel = el('omStatus');
  if (sel) {
    sel.value = order.status;
    sel.className = `status-select status-${order.status}`;
    sel.disabled = false;
  }
  const wa = el('omWaBtn');
  if (wa) wa.href = waLink(order.phone, orderWaMessage(order));
  const hint = el('omStatusHint');
  if (hint) hint.textContent = `تُحفظ الحالة تلقائيًا عند تغييرها. آخر تحديث: ${formatDate(order.updated_at)}`;
  const titleBadge = el('adminModalTitle')?.querySelector('.badge');
  if (titleBadge) {
    const status = ORDER_STATUS[order.status] || ORDER_STATUS.new;
    titleBadge.className = `badge ${status.pill}`;
    titleBadge.textContent = status.label;
  }
}

async function changeOrderStatus(id, status, selectEl) {
  const order = state.orders.find((o) => o.id === id);
  if (!order) return;
  if (!ORDER_STATUS[status]) return;
  const prev = order.status;
  if (prev === status) {
    if (selectEl) selectEl.className = `status-select status-${status}`;
    return;
  }
  const isModalSelect = selectEl && selectEl.id === 'omStatus';
  const hint = isModalSelect ? el('omStatusHint') : null;
  if (selectEl) selectEl.disabled = true;
  if (hint) hint.textContent = 'جارٍ حفظ الحالة…';
  try {
    const saved = await backend.updateOrderStatus(id, status);
    const current = state.orders.find((o) => o.id === id) || order;
    current.status = saved?.status || status;
    current.updated_at = saved?.updated_at || new Date().toISOString();
    showToast(`تم تحديث حالة الطلب ${current.reference || ''} إلى «${ORDER_STATUS[current.status].label}»`, 'success', 'check-circle');
    refreshOrderUi(id);
  } catch (err) {
    console.warn('[admin] order status update failed', err);
    showToast(mapActionError(err, 'تعذّر تحديث حالة الطلب. حاولوا مرة أخرى.'), 'error');
    if (selectEl && selectEl.isConnected) {
      selectEl.value = prev;
      selectEl.className = `status-select status-${prev}`;
      selectEl.disabled = false;
    }
    if (hint) hint.textContent = `تُحفظ الحالة تلقائيًا عند تغييرها. آخر تحديث: ${formatDate(order.updated_at)}`;
  }
}

function refreshOrderUi(id) {
  const order = state.orders.find((o) => o.id === id);
  if (!order) return;
  renderChrome();
  if (state.view === 'orders') renderOrders();
  else if (state.view === 'overview') renderOverview();
  if (currentModal?.type === 'order' && currentModal.id === id) updateOrderModal(order);
}

// ---------------------------------------------------------------------------
// Printable receipt (A5, Arabic RTL, rendered in a hidden iframe)
// ---------------------------------------------------------------------------
function absUrl(path) {
  try { return new URL(path, location.href).href; } catch { return path; }
}

function receiptHtml(order) {
  const status = ORDER_STATUS[order.status] || ORDER_STATUS.new;
  const items = Array.isArray(order.items) ? order.items : [];
  const settings = state.settings || {};
  const isPickup = order.delivery_method === 'pickup';
  const logo = absUrl('assets/logo.svg');
  const rows = items.map((it, index) => `<tr>
    <td class="c">${formatNumber(index + 1)}</td>
    <td><strong>${escapeHtml(it.name_ar || '')}</strong>${it.name_fr ? `<div class="sub" dir="ltr">${escapeHtml(it.name_fr)}</div>` : ''}</td>
    <td class="c">${formatNumber(it.qty)}</td>
    <td class="l">${formatDZD(it.unit_price)}</td>
    <td class="l"><strong>${formatDZD(it.line_total)}</strong></td>
  </tr>`).join('');

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<title>وصل الطلب ${escapeHtml(order.reference || '')}</title>
<style>
  @page { size: A5; margin: 9mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: "Segoe UI", Tahoma, "Noto Naskh Arabic", "Times New Roman", Arial, sans-serif; color: #0F172A; font-size: 12px; line-height: 1.7; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .sheet { max-width: 148mm; margin: 0 auto; padding: 2mm 0; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding-bottom: 10px; border-bottom: 3px solid #0F766E; }
  .brand { display: flex; gap: 9px; align-items: center; }
  .brand img { width: 44px; height: 44px; border-radius: 11px; }
  .brand h1 { margin: 0; font-size: 16px; color: #0B3B38; line-height: 1.4; }
  .brand p { margin: 2px 0 0; font-size: 10.5px; color: #475569; }
  .doc { text-align: left; direction: ltr; }
  .doc .title { direction: rtl; font-size: 13px; font-weight: 700; color: #0F766E; }
  .doc .ref { direction: ltr; font-size: 14px; font-weight: 700; letter-spacing: .04em; margin-top: 1px; }
  .doc .date { direction: rtl; font-size: 10.5px; color: #475569; margin-top: 2px; }
  .grid { display: flex; gap: 8px; margin-top: 10px; }
  .box { flex: 1; border: 1px solid #DCE5E8; border-radius: 9px; padding: 7px 9px; background: #F8FAFC; min-width: 0; }
  .box h3 { margin: 0 0 3px; font-size: 10px; color: #64748B; font-weight: 600; letter-spacing: .02em; }
  .box p { margin: 1px 0; font-size: 11.2px; overflow-wrap: anywhere; }
  .box strong { color: #0F172A; }
  .chip { display: inline-block; padding: 1px 8px; border-radius: 999px; font-size: 10px; font-weight: 700; }
  .chip.new { background: #FEF3C7; color: #92400E; }
  .chip.preparing { background: #CCFBF1; color: #115E59; }
  .chip.out_for_delivery { background: #E0F2FE; color: #075985; }
  .chip.completed { background: #DCFCE7; color: #166534; }
  .chip.cancelled { background: #FEE2E2; color: #991B1B; }
  table.items { width: 100%; border-collapse: collapse; margin-top: 10px; }
  table.items th { background: #0F766E; color: #fff; font-size: 10.4px; font-weight: 600; padding: 5px 7px; text-align: right; }
  table.items th.l, table.items td.l { text-align: left; white-space: nowrap; }
  table.items th.c, table.items td.c { text-align: center; white-space: nowrap; width: 1%; }
  table.items td { padding: 5px 7px; border-bottom: 1px dashed #DCE5E8; vertical-align: top; font-size: 11.2px; }
  table.items td .sub { font-size: 9.6px; color: #64748B; text-align: left; }
  .totals { display: flex; justify-content: space-between; gap: 12px; margin-top: 10px; align-items: flex-start; }
  .notes { flex: 1; border: 1px solid #FDE68A; background: #FFFBEB; border-radius: 9px; padding: 6px 9px; font-size: 10.8px; color: #78350F; }
  .notes h4 { margin: 0 0 2px; font-size: 10px; }
  .sum { width: 62mm; flex: none; border: 1px solid #DCE5E8; border-radius: 9px; padding: 6px 9px; background: #F8FAFC; }
  .sum div { display: flex; justify-content: space-between; gap: 10px; font-size: 11px; padding: 2px 0; }
  .sum .grand { border-top: 1.5px solid #0F766E; margin-top: 3px; padding-top: 5px; font-size: 13.5px; font-weight: 700; color: #0F766E; }
  .foot { margin-top: 12px; padding-top: 7px; border-top: 1px solid #DCE5E8; text-align: center; font-size: 9.8px; color: #64748B; line-height: 1.8; }
  .thanks { font-size: 11.5px; font-weight: 700; color: #0B3B38; margin-bottom: 2px; }
</style>
</head>
<body>
  <div class="sheet">
    <div class="head">
      <div class="brand">
        <img src="${escapeHtml(logo)}" alt="">
        <div>
          <h1>صيدلية عبد العزيز إبراهيم</h1>
          <p>${escapeHtml(PHARMACY.addressAr)}</p>
          <p>الهاتف الثابت: <span dir="ltr">${escapeHtml(PHARMACY.landline)}</span> · المحمول: <span dir="ltr">${escapeHtml(settings.phone || PHARMACY.mobile || '0559784153')}</span></p>
          <p>متعاقدة مع صندوق الضمان الاجتماعي CNAS و CASNOS</p>
        </div>
      </div>
      <div class="doc">
        <div class="title">وصل استلام طلب</div>
        <div class="ref">${escapeHtml(order.reference || '')}</div>
        <div class="date">${escapeHtml(formatDate(order.created_at))}</div>
        <div style="margin-top:3px"><span class="chip ${escapeHtml(order.status)}">${status.label}</span></div>
      </div>
    </div>

    <div class="grid">
      <div class="box">
        <h3>الزبون</h3>
        <p><strong>${escapeHtml(order.customer_name || '')}</strong></p>
        <p dir="ltr" style="text-align:right">${escapeHtml(order.phone || '')}</p>
      </div>
      <div class="box">
        <h3>التوصيل</h3>
        <p><strong>${escapeHtml(DELIVERY_LABEL[order.delivery_method] || order.delivery_method || '')}</strong></p>
        ${isPickup
          ? `<p>الاستلام من الصيدلية – ${escapeHtml(PHARMACY.addressAr)}</p>`
          : `<p>${escapeHtml(order.wilaya_name_ar || '')} (${escapeHtml(order.wilaya_code || '')}) · ${escapeHtml(order.commune || '')}</p><p>${escapeHtml(order.address || '')}</p>`}
      </div>
      <div class="box">
        <h3>الدفع</h3>
        <p><strong>${escapeHtml(PAYMENT_LABEL[order.payment_method] || order.payment_method || '')}</strong></p>
        <p>${order.payment_method === 'cod' ? 'يُحصَّل المبلغ نقدًا عند التسليم.' : 'تم اختيار دفع مسبق — يُرجى إرسال وصل الدفع.'}</p>
      </div>
    </div>

    <table class="items">
      <thead>
        <tr><th class="c">#</th><th>المنتج</th><th class="c">الكمية</th><th class="l">سعر الوحدة</th><th class="l">المجموع</th></tr>
      </thead>
      <tbody>${rows || '<tr><td colspan="5" style="text-align:center">لا توجد منتجات</td></tr>'}</tbody>
    </table>

    <div class="totals">
      ${order.notes
        ? `<div class="notes"><h4>ملاحظات الزبون</h4>${escapeHtml(order.notes)}</div>`
        : '<div class="notes" style="border-color:#DCE5E8;background:#F8FAFC;color:#475569"><h4>ملاحظات</h4>لا توجد ملاحظات إضافية على هذا الطلب.</div>'}
      <div class="sum">
        <div><span>مجموع المنتجات</span><strong>${formatDZD(order.subtotal)}</strong></div>
        <div><span>${isPickup ? 'الاستلام من الصيدلية' : 'رسوم التوصيل'}</span><strong>${Number(order.delivery_fee) > 0 ? formatDZD(order.delivery_fee) : 'مجاني'}</strong></div>
        <div class="grand"><span>المجموع الإجمالي</span><span>${formatDZD(order.total)}</span></div>
      </div>
    </div>

    <div class="foot">
      <div class="thanks">شكرًا لثقتكم — صيدلية عبد العزيز إبراهيم</div>
      <div>هذا الوصل وثيقة استلام داخلية وليس فاتورة ضريبية. لا يتضمن الطلب أي أدوية خاضعة للوصفة الطبية؛ الأدوية الموصوفة تُصرف فقط من الصيدلية بوصفة أصلية.</div>
    </div>
  </div>
</body>
</html>`;
}

function printHtml(html) {
  document.getElementById('printFrame')?.remove();
  const frame = document.createElement('iframe');
  frame.id = 'printFrame';
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;inset-inline-start:-10000px;bottom:0;width:160mm;height:230mm;border:0;visibility:hidden;';
  document.body.appendChild(frame);
  const restoreFocus = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
  let started = false;
  const cleanup = () => {
    setTimeout(() => {
      frame.remove();
      // Focus was handed to the print frame; give it back so keyboard shortcuts
      // (Escape to close the open order/inquiry modal) keep working after printing.
      if (restoreFocus && restoreFocus.isConnected && restoreFocus.getClientRects().length) {
        try { restoreFocus.focus({ preventScroll: true }); } catch { /* ignore */ }
      }
    }, 600);
  };
  frame.onload = () => {
    if (started) return;
    started = true;
    try {
      const win = frame.contentWindow;
      if (!win) throw new Error('PRINT_WINDOW_UNAVAILABLE');
      win.addEventListener('afterprint', cleanup);
      win.focus();
      win.print();
    } catch (err) {
      console.warn('[admin] print failed', err);
      showToast('تعذّر فتح نافذة الطباعة في هذا المتصفح.', 'error');
      frame.remove();
      return;
    }
    // Safety net for browsers that never fire afterprint.
    setTimeout(() => frame.remove(), 60000);
  };
  frame.srcdoc = html;
}

function printOrder(id) {
  const order = state.orders.find((o) => o.id === id);
  if (!order) {
    showToast('لم يتم العثور على الطلب لطباعته.', 'error');
    return;
  }
  printHtml(receiptHtml(order));
}

// ---------------------------------------------------------------------------
// Products — list, filters, active toggle, delete, add/edit modal
// ---------------------------------------------------------------------------
function productCounts() {
  const products = state.products;
  return {
    all: products.length,
    active: products.filter((p) => p.is_active !== false).length,
    inactive: products.filter((p) => p.is_active === false).length,
    low: products.filter((p) => { const s = Number(p.stock) || 0; return s > 0 && s <= 5; }).length,
    out: products.filter((p) => (Number(p.stock) || 0) <= 0).length,
  };
}

function renderProductFilterBar() {
  const counts = productCounts();
  const pills = el('productFilters');
  if (pills) {
    pills.innerHTML = PRODUCT_FILTERS.map((f) => `<button type="button" class="pill${ui.products.status === f.key ? ' is-active' : ''}" role="tab" aria-selected="${ui.products.status === f.key}" data-action="product-filter" data-status="${f.key}">
      ${f.label}<span class="pill-count">${formatNumber(counts[f.key] || 0)}</span>
    </button>`).join('');
  }
  const select = el('productCatFilter');
  if (select) {
    select.innerHTML = `<option value="all">كل الفئات (${formatNumber(state.categories.length)})</option>` + state.categories.map((c) =>
      `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name_ar)}</option>`).join('');
    select.value = categoryOf(ui.products.category) ? ui.products.category : 'all';
  }
  const clearBtn = el('productSearchClear');
  if (clearBtn) clearBtn.hidden = !ui.products.q;
}

function renderProducts() {
  renderProductFilterBar();

  const list = state.products.filter((p) => {
    const stock = Number(p.stock) || 0;
    if (ui.products.status === 'active' && p.is_active === false) return false;
    if (ui.products.status === 'inactive' && p.is_active !== false) return false;
    if (ui.products.status === 'low' && !(stock > 0 && stock <= 5)) return false;
    if (ui.products.status === 'out' && stock > 0) return false;
    if (ui.products.category !== 'all' && p.category_id !== ui.products.category) return false;
    const cat = categoryOf(p.category_id);
    return includesQuery([
      p.id, p.name_ar, p.name_fr, p.brand, p.size, Array.isArray(p.tags) ? p.tags.join(' ') : '',
      cat?.name_ar, cat?.name_fr,
    ], ui.products.q);
  });

  const body = el('productsBody');
  const wrap = el('view-products')?.querySelector('.table-wrap');
  const empty = el('productsEmpty');
  if (!body || !wrap || !empty) return;

  if (!list.length) {
    wrap.hidden = true;
    body.innerHTML = '';
    empty.hidden = false;
    if (!state.products.length) {
      empty.innerHTML = `<span class="empty-ic">${icon('package', 24)}</span>
        <h3>لا توجد منتجات بعد</h3>
        <p>ابدأوا بإضافة أول منتج إلى كتالوج المتجر. يُفضَّل الاكتفاء بالمنتجات غير الخاضعة للوصفة الطبية.</p>
        <button type="button" class="btn btn-primary btn-sm" data-action="add-product">${icon('plus', 16)}<span>إضافة منتج</span></button>`;
    } else {
      empty.innerHTML = `<span class="empty-ic">${icon('search', 24)}</span>
        <h3>لا توجد منتجات مطابقة</h3>
        <p>جرّبوا تغيير الفئة أو الحالة أو مسح كلمة البحث.</p>
        <button type="button" class="btn btn-outline btn-sm" data-action="clear-product-filters">${icon('refresh', 15)}<span>إعادة ضبط التصفية</span></button>`;
    }
    return;
  }

  wrap.hidden = false;
  empty.hidden = true;
  empty.innerHTML = '';
  body.innerHTML = list.map(productRowHtml).join('');
}

function productRowHtml(p) {
  const stock = productStockState(p);
  const active = p.is_active !== false;
  const cat = categoryOf(p.category_id);
  const catIcon = cat?.icon && CATEGORY_ICONS[cat.icon] ? CATEGORY_ICONS[cat.icon] : 'package';
  const meta = [p.brand, p.size, p.name_fr].filter(Boolean).map(String).join(' · ');
  const oldPrice = Number(p.old_price);
  const name = String(p.name_ar || '');
  return `<tr class="product-row${active ? '' : ' is-inactive'}" data-product-id="${escapeHtml(p.id)}">
    <td class="cell-main cell-wide" data-label="المنتج">
      <div class="prod-cell">
        <span class="prod-thumb"><img src="${escapeHtml(safeImageSrc(p.image_url))}" alt="" width="50" height="50" loading="lazy"></span>
        <div class="prod-info">
          <strong>${escapeHtml(name)}${p.is_featured ? '<span class="prod-featured" title="منتج مميز" aria-label="منتج مميز">★</span>' : ''}</strong>
          <small>${escapeHtml(meta || '—')}</small>
        </div>
      </div>
    </td>
    <td data-label="الفئة"><span class="chip chip-teal">${icon(catIcon, 13)} ${escapeHtml(cat?.name_ar || p.category_id || '—')}</span></td>
    <td data-label="السعر">
      <div class="price-cell">
        <strong>${formatDZD(p.price)}</strong>
        ${oldPrice > Number(p.price) ? `<span class="price-old">${formatDZD(oldPrice)}</span>` : ''}
      </div>
    </td>
    <td data-label="المخزون"><span class="stock-badge is-${stock.key}" title="${escapeHtml(stock.full)}"><i class="stock-dot"></i>${stock.short}</span></td>
    <td data-label="ظاهر في المتجر">
      <label class="switch" title="${active ? 'المنتج ظاهر للزبائن — اضغطوا لإخفائه' : 'المنتج مخفي عن الزبائن — اضغطوا لإظهاره'}">
        <input type="checkbox" data-toggle-product data-id="${escapeHtml(p.id)}" ${active ? 'checked' : ''} aria-label="إظهار المنتج ${escapeHtml(name)} في المتجر">
        <span class="toggle-track" aria-hidden="true"></span>
        <span class="switch-text">${active ? 'ظاهر' : 'مخفي'}</span>
      </label>
    </td>
    <td class="cell-actions" data-label="إجراءات">
      <div class="row-actions">
        <button type="button" class="act-btn" data-action="edit-product" data-id="${escapeHtml(p.id)}" title="تعديل المنتج" aria-label="تعديل ${escapeHtml(name)}">${icon('edit', 17)}</button>
        <button type="button" class="act-btn is-danger" data-action="delete-product" data-id="${escapeHtml(p.id)}" title="حذف المنتج" aria-label="حذف ${escapeHtml(name)}">${icon('trash', 17)}</button>
      </div>
    </td>
  </tr>`;
}

async function toggleProductActive(id, input) {
  const product = state.products.find((p) => p.id === id);
  if (!product) return;
  const next = Boolean(input.checked);
  const prev = product.is_active !== false;
  if (next === prev) return;
  input.disabled = true;
  try {
    const saved = await backend.setProductActive(id, next);
    const current = state.products.find((p) => p.id === id) || product;
    current.is_active = saved?.is_active ?? next;
    current.updated_at = saved?.updated_at || new Date().toISOString();
    showToast(next ? `تم إظهار «${current.name_ar}» في المتجر` : `تم إخفاء «${current.name_ar}» عن المتجر`, 'success', next ? 'eye' : 'eye-off');
    renderChrome();
    if (state.view === 'products') renderProducts();
    else if (state.view === 'overview') renderOverview();
  } catch (err) {
    console.warn('[admin] product toggle failed', err);
    input.checked = prev;
    input.disabled = false;
    showToast(mapActionError(err, 'تعذّر تحديث حالة ظهور المنتج.'), 'error');
  }
}

function askDeleteProduct(id) {
  const product = state.products.find((p) => p.id === id);
  if (!product) return;
  openConfirm({
    title: 'حذف المنتج نهائيًا؟',
    message: `سيُحذف «${product.name_ar}» من الكتالوج ولن يظهر في المتجر بعد الآن. الطلبات السابقة التي تحتوي عليه لن تتأثر.`,
    confirmLabel: 'حذف المنتج',
    cancelLabel: 'إلغاء',
    tone: 'red',
    iconName: 'trash',
    onConfirm: async () => {
      await backend.deleteProduct(id);
      state.products = state.products.filter((p) => p.id !== id);
      showToast(`تم حذف «${product.name_ar}»`, 'success', 'trash');
      renderChrome();
      if (state.view === 'products') renderProducts();
      else if (state.view === 'overview') renderOverview();
    },
  });
}

// ---------------------------------------------------------------------------
// Product add/edit modal
// ---------------------------------------------------------------------------
function setImageStatus(text, tone = '') {
  const status = el('pfUploadStatus');
  if (!status) return;
  status.textContent = text;
  status.classList.toggle('is-error', tone === 'error');
  status.classList.toggle('is-ok', tone === 'ok');
}

function updateProductPreview() {
  const img = el('pfImagePreview')?.querySelector('img');
  if (img && productDraft) img.src = safeImageSrc(productDraft.image_url);
}

function setProductFormError(message) {
  const box = el('pfError');
  const text = el('pfErrorText');
  if (!box || !text) return;
  text.textContent = message || '';
  box.classList.toggle('is-visible', Boolean(message));
  if (message) box.scrollIntoView({ block: 'nearest' });
}

function clearProductErrors() {
  setProductFormError('');
  for (const node of $$('#productForm .is-invalid')) node.classList.remove('is-invalid');
}

function setProductSubmitting(busy) {
  const btn = el('pfSubmit');
  if (!btn) return;
  const isEdit = Boolean(el('productForm')?.dataset.productId);
  setButtonBusy(btn, busy, busy ? 'جارٍ الحفظ…' : isEdit ? 'حفظ التعديلات' : 'إضافة المنتج');
}

function pv(product, key, fallback = '') {
  const value = product ? product[key] : undefined;
  return value === null || value === undefined ? fallback : String(value);
}

// ---------------------------------------------------------------------------
// Product description AI (BYOK: the key stays in this browser only) & discount
// ---------------------------------------------------------------------------
const AI_CONFIG_KEY = 'pharm_abdelaziz_ai_v1';
const AI_TIMEOUT_MS = 45000;
const AI_MAX_OUTPUT_TOKENS = 2048;
const AI_PROVIDERS = {
  gemini: {
    model: 'gemini-2.5-flash',
    baseUrl: '',
    keyPlaceholder: 'AIza…',
    keyUrl: 'https://aistudio.google.com/app/apikey',
    keyLinkLabel: 'الحصول على مفتاح Gemini مجاني',
  },
  openai: {
    model: 'gpt-4o-mini',
    baseUrl: 'https://api.openai.com/v1',
    keyPlaceholder: 'sk-…',
    keyUrl: '',
    keyLinkLabel: '',
  },
};
const AI_FIELD_LIMITS = {
  short_desc_ar: 140,
  short_desc_fr: 140,
  description_ar: 900,
  description_fr: 900,
  usage_ar: 500,
  usage_fr: 500,
};
const AI_FIELD_IDS = {
  short_desc_ar: 'pfShortAr',
  short_desc_fr: 'pfShortFr',
  description_ar: 'pfDescAr',
  description_fr: 'pfDescFr',
  usage_ar: 'pfUsageAr',
  usage_fr: 'pfUsageFr',
};
const AI_SYSTEM_PROMPT = [
  'أنت مساعد محترف لكتابة بطاقات المنتجات لصيدلية عبد العزيز إبراهيم في غرداية، الجزائر.',
  'تكتب بالعربية الفصحى المبسطة وبالفرنسية الطبيعية بأسلوب واضح ومهني وجذاب.',
  'اعتمد فقط على المعلومات المقدمة عن المنتج، ولا تخترع مكونات أو تركيبة أو جرعات أو أمراضًا أو ادعاءات علاجية.',
  'لا تشخّص ولا تصف علاجًا، ولا تعد بأي نتيجة طبية؛ وعند غياب معلومات الاستعمال اكتفِ بعبارة عامة مثل: يُستعمل حسب إرشادات الطبيب أو الصيدلي.',
  'أعد كائن JSON صالحًا فقط، دون أي شرح أو تنسيق Markdown، بالمفاتيح التالية حصرًا: short_desc_ar, short_desc_fr, description_ar, description_fr, usage_ar, usage_fr.',
  'short_desc_ar و short_desc_fr: جملة تسويقية واحدة قصيرة لكل لغة (140 حرفًا كحد أقصى).',
  'description_ar و description_fr: فقرة من جملتين إلى أربع جمل لكل لغة (900 حرف كحد أقصى) تصف المنتج وفوائده المحتملة انطلاقًا من المعطيات المتاحة.',
  'usage_ar و usage_fr: تعليمات استعمال عملية وموجزة لكل لغة (500 حرف كحد أقصى)، أو نصيحة عامة بمراجعة الطبيب أو الصيدلي.',
  'لا تذكر السعر ولا الخصم ولا اسم المتجر.',
].join(' ');
const DISCOUNT_MAX = 95;
// Reserved product tag that flags a product as "Nouveauté" (new) in the storefront.
const NEW_PRODUCT_TAG = 'new';
const NEW_PRODUCT_TOKENS = ['new', 'nouveau', 'nouveaute', 'nouveautes', 'جديد'];

function foldProductWord(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
}

function isNewBadgeWord(value) {
  const word = foldProductWord(value);
  return NEW_PRODUCT_TOKENS.includes(word) || word.includes('nouveaut');
}

function isReservedNewTag(tag) {
  const word = foldProductWord(tag);
  return NEW_PRODUCT_TOKENS.includes(word) || word.includes('nouveaut');
}

function productIsNew(product) {
  if (!product) return false;
  const tags = Array.isArray(product.tags) ? product.tags : [];
  if (tags.some(isReservedNewTag)) return true;
  return isNewBadgeWord(product.badge_ar) || isNewBadgeWord(product.badge_fr);
}

function formatInputNumber(value, digits = 2) {
  if (!Number.isFinite(value)) return '';
  const factor = 10 ** digits;
  return String(Math.round(value * factor) / factor);
}

function computeDiscountPct(price, oldPrice) {
  if (!Number.isFinite(price) || !Number.isFinite(oldPrice)) return null;
  if (price < 0 || oldPrice <= 0 || oldPrice <= price) return null;
  return Math.round((1 - price / oldPrice) * 1000) / 10;
}

function discountFromPriceOld(price, oldPrice) {
  const pct = computeDiscountPct(price, oldPrice);
  return pct !== null && pct > 0 && pct < 100 ? formatInputNumber(pct, 1) : '';
}

function discountSummaryFor(price, oldPrice, discountRaw) {
  const raw = String(discountRaw ?? '').trim().replace(',', '.');
  const discount = raw === '' ? null : Number(raw);
  if (discount !== null && (!Number.isFinite(discount) || discount < 0 || discount > DISCOUNT_MAX)) {
    return { tone: 'error', text: `نسبة الخصم يجب أن تكون بين 1 و ${DISCOUNT_MAX}%، أو اتركوها فارغة لعدم تطبيق خصم.` };
  }
  if (price !== null && oldPrice !== null && oldPrice <= price) {
    return { tone: 'error', text: 'السعر قبل التخفيض يجب أن يكون أكبر من السعر الحالي.' };
  }
  if (price !== null && oldPrice !== null && oldPrice > price && oldPrice > 0) {
    const pct = formatInputNumber(computeDiscountPct(price, oldPrice), 1);
    return { tone: 'ok', text: `الخصم المطبق: ${pct}% — يوفّر العميل ${formatDZD(oldPrice - price)} (بدل ${formatDZD(oldPrice)}).` };
  }
  if (discount !== null && discount > 0 && (price === null || price === 0)) {
    return { tone: 'error', text: 'أدخلوا السعر الحالي أولًا (أكبر من 0) ليُحسب السعر قبل التخفيض من نسبة الخصم.' };
  }
  if (price === null) {
    return { tone: '', text: 'أدخلوا السعر الحالي ثم نسبة الخصم ليُحسب السعر قبل التخفيض تلقائيًا.' };
  }
  return { tone: '', text: 'لا يوجد خصم مطبق. أدخلوا نسبة الخصم أو السعر قبل التخفيض.' };
}

function parsePriceField(id) {
  const raw = String(el(id)?.value ?? '').trim().replace(',', '.');
  if (raw === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function setFieldValue(id, value) {
  const node = el(id);
  if (node && node.value !== value) {
    node.value = value;
    node.classList.remove('is-invalid');
  }
}

function updateDiscountSummary() {
  const node = el('pfDiscountSummary');
  if (!node) return;
  const summary = discountSummaryFor(parsePriceField('pfPrice'), parsePriceField('pfOldPrice'), el('pfDiscount')?.value);
  node.textContent = summary.text;
  node.classList.toggle('is-ok', summary.tone === 'ok');
  node.classList.toggle('is-error', summary.tone === 'error');
}

function handleDiscountInput(sourceId) {
  const price = parsePriceField('pfPrice');
  const oldPrice = parsePriceField('pfOldPrice');
  const rawDiscount = String(el('pfDiscount')?.value ?? '').trim().replace(',', '.');
  const discount = rawDiscount === '' ? null : Number(rawDiscount);
  const discountValid = discount !== null && Number.isFinite(discount) && discount > 0 && discount <= DISCOUNT_MAX;

  if (sourceId === 'pfDiscount') {
    if (discount === null || discount === 0) {
      setFieldValue('pfOldPrice', '');
    } else if (discount !== null && Number.isFinite(discount) && (discount < 0 || discount > DISCOUNT_MAX)) {
      // Keep the previous old price while the typed percentage is out of range.
    } else if (discountValid) {
      setFieldValue('pfOldPrice', price !== null && price > 0 ? formatInputNumber(price / (1 - discount / 100), 2) : '');
    }
  } else if (sourceId === 'pfOldPrice') {
    if (oldPrice === null) {
      setFieldValue('pfDiscount', '');
    } else if (price !== null && price >= 0 && oldPrice > price) {
      setFieldValue('pfDiscount', discountFromPriceOld(price, oldPrice));
    } else {
      setFieldValue('pfDiscount', '');
    }
  } else if (sourceId === 'pfPrice') {
    if (price === null) {
      setFieldValue('pfDiscount', '');
    } else if (oldPrice !== null && oldPrice > price && price >= 0) {
      setFieldValue('pfDiscount', discountFromPriceOld(price, oldPrice));
    } else if (oldPrice !== null && oldPrice <= price) {
      setFieldValue('pfDiscount', '');
    } else if (discountValid && price > 0) {
      setFieldValue('pfOldPrice', formatInputNumber(price / (1 - discount / 100), 2));
    }
  }
  updateDiscountSummary();
}

function readAiConfig() {
  try {
    const parsed = JSON.parse(localStorage.getItem(AI_CONFIG_KEY) || 'null');
    if (!parsed || typeof parsed !== 'object') return null;
    const provider = parsed.provider === 'openai' ? 'openai' : 'gemini';
    const apiKey = typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '';
    if (!apiKey) return null;
    const defaults = AI_PROVIDERS[provider];
    const model = String(parsed.model || '').trim() || defaults.model;
    const baseUrl = provider === 'openai'
      ? (String(parsed.baseUrl || '').trim().replace(/\/+$/, '') || defaults.baseUrl)
      : '';
    return { provider, apiKey, model, baseUrl };
  } catch {
    return null;
  }
}

function writeAiConfig(config) {
  try {
    if (!config) localStorage.removeItem(AI_CONFIG_KEY);
    else localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(config));
    return true;
  } catch {
    return false;
  }
}

function applyAiProviderUI() {
  const provider = el('pfAiProvider')?.value === 'openai' ? 'openai' : 'gemini';
  const defaults = AI_PROVIDERS[provider];
  const saved = readAiConfig();
  const hasSaved = Boolean(saved);
  const baseField = el('pfAiBaseUrlField');
  if (baseField) baseField.hidden = provider !== 'openai';
  const keyInput = el('pfAiKey');
  if (keyInput) {
    keyInput.placeholder = hasSaved && saved.provider === provider ? '•••••••••••• (مفتاح محفوظ)' : defaults.keyPlaceholder;
    keyInput.classList.remove('is-invalid');
  }
  const stateBadge = el('pfAiKeyState');
  if (stateBadge) {
    stateBadge.textContent = hasSaved ? 'المفتاح محفوظ في هذا المتصفح' : 'لم يُحفظ مفتاح بعد';
    stateBadge.classList.toggle('is-saved', hasSaved);
    stateBadge.classList.toggle('is-missing', !hasSaved);
  }
  const clearBtn = el('pfAiClearBtn');
  if (clearBtn) clearBtn.disabled = !hasSaved;
  const link = el('pfAiKeyLink');
  if (link) {
    link.hidden = !defaults.keyUrl;
    if (defaults.keyUrl) link.href = defaults.keyUrl;
    const label = link.querySelector('span');
    if (label) label.textContent = defaults.keyLinkLabel;
  }
}

function syncAiPanelFields() {
  const provider = el('pfAiProvider');
  if (!provider) return;
  const saved = readAiConfig();
  const activeProvider = saved?.provider || 'gemini';
  const defaults = AI_PROVIDERS[activeProvider];
  provider.value = activeProvider;
  const modelInput = el('pfAiModel');
  if (modelInput) {
    modelInput.value = saved?.model || defaults.model;
    modelInput.classList.remove('is-invalid');
  }
  const baseInput = el('pfAiBaseUrl');
  if (baseInput) {
    baseInput.value = saved?.baseUrl || AI_PROVIDERS.openai.baseUrl;
    baseInput.classList.remove('is-invalid');
  }
  const keyInput = el('pfAiKey');
  if (keyInput) {
    keyInput.value = '';
    keyInput.classList.remove('is-invalid');
  }
  applyAiProviderUI();
}

function setAiPanelOpen(open) {
  const panel = el('pfAiPanel');
  const btn = el('pfAiSettingsBtn');
  if (!panel || !btn) return;
  panel.hidden = !open;
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function toggleAiPanel() {
  const panel = el('pfAiPanel');
  if (!panel) return;
  const willOpen = panel.hidden;
  setAiPanelOpen(willOpen);
  if (willOpen) {
    const keyInput = el('pfAiKey');
    if (keyInput && !readAiConfig()) keyInput.focus();
  }
}

function onAiProviderChange() {
  const provider = el('pfAiProvider')?.value === 'openai' ? 'openai' : 'gemini';
  const defaults = AI_PROVIDERS[provider];
  const saved = readAiConfig();
  const modelInput = el('pfAiModel');
  const baseInput = el('pfAiBaseUrl');
  if (modelInput) modelInput.value = saved && saved.provider === provider ? saved.model : defaults.model;
  if (baseInput) baseInput.value = saved && saved.provider === provider ? saved.baseUrl : (defaults.baseUrl || '');
  const keyInput = el('pfAiKey');
  if (keyInput) keyInput.value = '';
  applyAiProviderUI();
  setAiStatus('');
}

function setAiStatus(text, tone = '') {
  const node = el('pfAiStatus');
  if (!node) return;
  node.textContent = text || '';
  node.hidden = !text;
  node.classList.toggle('is-error', tone === 'error');
  node.classList.toggle('is-ok', tone === 'ok');
  node.classList.toggle('is-info', tone === 'info');
}

function readAiFormDraft() {
  const provider = el('pfAiProvider')?.value === 'openai' ? 'openai' : 'gemini';
  const defaults = AI_PROVIDERS[provider];
  return {
    provider,
    model: String(el('pfAiModel')?.value || '').trim() || defaults.model,
    baseUrl: provider === 'openai'
      ? (String(el('pfAiBaseUrl')?.value || '').trim().replace(/\/+$/, '') || defaults.baseUrl)
      : '',
    typedKey: String(el('pfAiKey')?.value || '').trim(),
  };
}

function saveAiConfigFromPanel() {
  if (!el('pfAiPanel')) return false;
  const draft = readAiFormDraft();
  const defaults = AI_PROVIDERS[draft.provider];
  const keyInput = el('pfAiKey');
  const existing = readAiConfig();
  const previousKey = existing && existing.provider === draft.provider ? existing.apiKey : '';

  for (const node of $$('#pfAiPanel .is-invalid')) node.classList.remove('is-invalid');
  if (draft.model.length > 80 || /\s/.test(draft.model)) {
    el('pfAiModel')?.classList.add('is-invalid');
    setAiStatus('اسم النموذج غير صالح: اكتبوه دون فراغات (مثال: gemini-2.5-flash).', 'error');
    el('pfAiModel')?.focus();
    return false;
  }
  if (draft.provider === 'openai' && !/^https:\/\/[^\s]+$/i.test(draft.baseUrl)) {
    el('pfAiBaseUrl')?.classList.add('is-invalid');
    setAiStatus('عنوان الخدمة (Base URL) يجب أن يكون رابطًا يبدأ بـ https://', 'error');
    el('pfAiBaseUrl')?.focus();
    return false;
  }
  const apiKey = draft.typedKey || previousKey;
  if (!apiKey) {
    keyInput?.classList.add('is-invalid');
    setAiStatus('أدخلوا مفتاح API أولًا ثم اضغطوا «حفظ الإعداد».', 'error');
    keyInput?.focus();
    return false;
  }
  if (apiKey.length < 10 || /\s/.test(apiKey)) {
    keyInput?.classList.add('is-invalid');
    setAiStatus('مفتاح API يبدو غير صالح: يجب أن يتكون من 10 أحرف على الأقل دون فراغات.', 'error');
    keyInput?.focus();
    return false;
  }
  if (!writeAiConfig({ provider: draft.provider, apiKey, model: draft.model, baseUrl: draft.baseUrl })) {
    setAiStatus('تعذّر حفظ الإعداد في متصفح هذا الجهاز (قد يكون التخزين المحلي معطّلًا).', 'error');
    return false;
  }
  syncAiPanelFields();
  setAiStatus('تم حفظ إعداد الذكاء الاصطناعي في متصفح هذا الجهاز. يمكنكم الآن توليد الوصف.', 'ok');
  showToast('تم حفظ إعداد الذكاء الاصطناعي', 'success', 'check-circle');
  return true;
}

function clearAiConfigFromPanel() {
  if (!readAiConfig()) {
    setAiStatus('لا يوجد مفتاح محفوظ لحذفه.', 'info');
    return;
  }
  writeAiConfig(null);
  syncAiPanelFields();
  setAiStatus('تم حذف المفتاح من متصفح هذا الجهاز.', 'ok');
  showToast('تم حذف مفتاح الذكاء الاصطناعي', 'success', 'trash');
}

function collectProductAiInput() {
  const cat = categoryOf(String(el('pfCategory')?.value || ''));
  const value = (id) => String(el(id)?.value || '').trim();
  return {
    name_ar: value('pfNameAr'),
    name_fr: value('pfNameFr'),
    category_ar: cat?.name_ar || '',
    category_fr: cat?.name_fr || '',
    brand: value('pfBrand'),
    size: value('pfSize'),
    tags: value('pfTags'),
    short_desc_ar: value('pfShortAr'),
    short_desc_fr: value('pfShortFr'),
    description_ar: value('pfDescAr'),
    description_fr: value('pfDescFr'),
    usage_ar: value('pfUsageAr'),
    usage_fr: value('pfUsageFr'),
  };
}

function buildAiUserPrompt(info) {
  const lines = [
    'معلومات المنتج:',
    `- الاسم بالعربية: ${info.name_ar || '—'}`,
    `- الاسم بالفرنسية: ${info.name_fr || '—'}`,
    `- الفئة: ${[info.category_ar, info.category_fr].filter(Boolean).join(' / ') || '—'}`,
    `- الماركة: ${info.brand || '—'}`,
    `- الحجم / الوزن: ${info.size || '—'}`,
    `- كلمات مفتاحية: ${info.tags || '—'}`,
  ];
  const existingAr = [
    info.short_desc_ar && `وصف قصير: ${info.short_desc_ar}`,
    info.description_ar && `وصف كامل: ${info.description_ar}`,
    info.usage_ar && `طريقة استعمال: ${info.usage_ar}`,
  ].filter(Boolean);
  if (existingAr.length) {
    lines.push('', 'نصوص عربية حالية (حسّنها أو أكملها مع الحفاظ على المعنى):', ...existingAr.map((line) => `- ${line}`));
  }
  const existingFr = [
    info.short_desc_fr && `Description courte : ${info.short_desc_fr}`,
    info.description_fr && `Description complète : ${info.description_fr}`,
    info.usage_fr && `Mode d’emploi : ${info.usage_fr}`,
  ].filter(Boolean);
  if (existingFr.length) {
    lines.push('', 'Textes français actuels (améliore-les ou complète-les en gardant le sens) :', ...existingFr.map((line) => `- ${line}`));
  }
  lines.push('', 'أعد الآن كائن JSON فقط يحتوي على: short_desc_ar, short_desc_fr, description_ar, description_fr, usage_ar, usage_fr.');
  return lines.join('\n');
}

function createAiError(message) {
  const err = new Error(message);
  err.aiMessage = message;
  return err;
}

function describeAiHttpError(status, detail) {
  const raw = String(detail || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  if (status === 401 || status === 403) return 'مفتاح API غير صالح أو غير مصرّح له باستخدام خدمة الذكاء الاصطناعي. تحققوا من المفتاح في «إعداد».';
  if (status === 429) return 'تم تجاوز حدّ الاستخدام أو الحصة المتاحة لدى مزوّد الذكاء الاصطناعي. حاولوا بعد قليل.';
  if (status === 404) return 'النموذج المحدد غير متوفر لدى مزوّد الذكاء الاصطناعي. تحققوا من اسم النموذج في «إعداد».';
  if (status >= 500) return 'خدمة الذكاء الاصطناعي غير متاحة حاليًا. حاولوا بعد قليل.';
  const base = status === 400
    ? 'رفض مزوّد الذكاء الاصطناعي الطلب. تحققوا من المفتاح واسم النموذج في «إعداد».'
    : `تعذّر إكمال طلب الذكاء الاصطناعي (HTTP ${status}).`;
  return raw ? `${base} (${raw})` : base;
}

async function callGeminiAi(config, system, user, signal) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.model)}:generateContent`;
  const generationConfig = { temperature: 0.65, maxOutputTokens: AI_MAX_OUTPUT_TOKENS, responseMimeType: 'application/json' };
  if (/flash/i.test(config.model)) generationConfig.thinkingConfig = { thinkingBudget: 0 };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig,
    }),
    signal,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw createAiError(describeAiHttpError(res.status, data?.error?.message));
  const text = (data?.candidates?.[0]?.content?.parts || []).map((part) => (typeof part?.text === 'string' ? part.text : '')).join('');
  if (!text.trim()) {
    if (data?.promptFeedback?.blockReason) throw createAiError('رفض مزوّد الذكاء الاصطناعي توليد وصف لهذا المنتج. عدّلوا الاسم أو المعلومات وحاولوا مجددًا.');
    throw createAiError('لم تُرجع خدمة الذكاء الاصطناعي أي نص. حاولوا مرة أخرى.');
  }
  return text;
}

async function callOpenAiCompatibleAi(config, system, user, signal) {
  const url = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
    body: JSON.stringify({
      model: config.model,
      temperature: 0.65,
      max_tokens: 1600,
      response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }),
    signal,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw createAiError(describeAiHttpError(res.status, data?.error?.message));
  const content = data?.choices?.[0]?.message?.content;
  const text = Array.isArray(content)
    ? content.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('')
    : String(content || '');
  if (!text.trim()) throw createAiError('لم تُرجع خدمة الذكاء الاصطناعي أي نص. حاولوا مرة أخرى.');
  return text;
}

function parseAiJson(raw) {
  let text = String(raw || '').trim();
  if (!text) return null;
  text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const candidates = [text];
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) candidates.push(text.slice(start, end + 1));
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch { /* try next shape */ }
  }
  return null;
}

function normalizeAiDescription(parsed) {
  const out = {};
  if (!parsed || typeof parsed !== 'object') return out;
  for (const [key, max] of Object.entries(AI_FIELD_LIMITS)) {
    const raw = parsed[key];
    if (typeof raw !== 'string') continue;
    let value = raw.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    if (!value) continue;
    if (value.length > max) {
      const cut = value.slice(0, max);
      const lastSpace = cut.lastIndexOf(' ');
      value = (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trim();
    }
    if (value) out[key] = value;
  }
  if (Array.isArray(parsed.tags)) {
    const tags = parsed.tags.map((tag) => String(tag ?? '').trim()).filter(Boolean).slice(0, 8);
    if (tags.length) out.tags = tags.join('، ').slice(0, 160);
  }
  return out;
}

function applyAiDescription(result) {
  const filled = [];
  for (const [key, id] of Object.entries(AI_FIELD_IDS)) {
    if (!result[key]) continue;
    const node = el(id);
    if (!node) continue;
    node.value = result[key];
    node.classList.remove('is-invalid');
    node.classList.remove('is-ai-filled');
    void node.offsetWidth;
    node.classList.add('is-ai-filled');
    filled.push(key);
  }
  if (result.tags) {
    const tagsNode = el('pfTags');
    if (tagsNode && !tagsNode.value.trim()) {
      tagsNode.value = result.tags;
      tagsNode.classList.add('is-ai-filled');
    }
  }
  return filled;
}

async function handleAiGenerate() {
  if (!productDraft || productAiBusy || !el('productForm')) return;
  const info = collectProductAiInput();
  if (info.name_ar.length < 2 && info.name_fr.length < 2) {
    setAiStatus('أدخلوا اسم المنتج أولًا (بالعربية أو الفرنسية) ثم اضغطوا «توليد الوصف بالذكاء الاصطناعي».', 'error');
    el(info.name_ar.length < 2 ? 'pfNameAr' : 'pfNameFr')?.focus();
    return;
  }
  const keyInput = el('pfAiKey');
  const panel = el('pfAiPanel');
  const saved = readAiConfig();
  if (panel && !panel.hidden) {
    const draft = readAiFormDraft();
    const dirty = Boolean(draft.typedKey)
      || !saved
      || draft.provider !== saved.provider
      || draft.model !== saved.model
      || draft.baseUrl !== saved.baseUrl;
    if (dirty && !saveAiConfigFromPanel()) return;
  }
  const config = readAiConfig();
  if (!config) {
    setAiPanelOpen(true);
    setAiStatus('لتوليد الوصف بالذكاء الاصطناعي، أدخلوا مفتاح API في «إعداد الذكاء الاصطناعي» ثم اضغطوا «حفظ الإعداد».', 'error');
    keyInput?.focus();
    return;
  }
  const runId = ++productAiRun;
  productAiBusy = true;
  const btn = el('pfAiGenerate');
  setButtonBusy(btn, true, 'جارٍ توليد الوصف…');
  setAiStatus('جارٍ توليد الوصف والاستعمال بالذكاء الاصطناعي…', 'info');
  const controller = new AbortController();
  productAiAbort = controller;
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
  try {
    const userPrompt = buildAiUserPrompt(info);
    const raw = config.provider === 'openai'
      ? await callOpenAiCompatibleAi(config, AI_SYSTEM_PROMPT, userPrompt, controller.signal)
      : await callGeminiAi(config, AI_SYSTEM_PROMPT, userPrompt, controller.signal);
    if (runId !== productAiRun || !el('productForm')) return;
    const parsed = parseAiJson(raw);
    if (!parsed) throw createAiError('تعذّر قراءة رد خدمة الذكاء الاصطناعي. أعيدوا المحاولة.');
    const fields = normalizeAiDescription(parsed);
    const filled = applyAiDescription(fields);
    if (!filled.length) throw createAiError('لم تُرجع خدمة الذكاء الاصطناعي نصوصًا صالحة. حاولوا مرة أخرى.');
    const saveLabel = productDraft?.id ? 'حفظ التعديلات' : 'إضافة المنتج';
    setAiStatus(`تم توليد الوصف والاستعمال. راجعوا النصوص ثم اضغطوا «${saveLabel}».`, 'ok');
  } catch (err) {
    if (runId !== productAiRun || !el('productForm')) return;
    console.warn('[admin] AI description failed', err?.aiMessage || err?.name || 'error');
    const message = err?.aiMessage
      ? err.aiMessage
      : err?.name === 'AbortError'
        ? 'انتهت مهلة الاتصال بخدمة الذكاء الاصطناعي. حاولوا مرة أخرى.'
        : 'تعذّر الاتصال بخدمة الذكاء الاصطناعي. تحققوا من اتصال الإنترنت ثم حاولوا مجددًا.';
    setAiStatus(message, 'error');
  } finally {
    clearTimeout(timer);
    if (productAiAbort === controller) productAiAbort = null;
    if (runId === productAiRun) {
      productAiBusy = false;
      if (btn && btn.isConnected) setButtonBusy(btn, false, 'توليد الوصف بالذكاء الاصطناعي');
    }
  }
}

function productModalHtml(product) {
  const isEdit = Boolean(product);
  const tags = Array.isArray(product?.tags) ? product.tags.filter((tag) => !isReservedNewTag(tag)).join('، ') : '';
  const initIsNew = productIsNew(product);
  const catId = product?.category_id && categoryOf(product.category_id) ? product.category_id : (state.categories[0]?.id || '');
  const defaultImgNote = isDemo && isEdit && String(product.image_url || '').startsWith('data:')
    ? 'الصورة الحالية مرفوعة محليًا (وضع تجريبي).'
    : 'صورة SVG أو JPG/PNG/WEBP بحجم أقصى 5 ميغابايت؛ تُضغط الصور تلقائيًا.';
  const rawPrice = product && product.price !== null && product.price !== undefined && product.price !== '' ? Number(product.price) : NaN;
  const rawOldPrice = product && product.old_price !== null && product.old_price !== undefined && product.old_price !== '' ? Number(product.old_price) : NaN;
  const initPrice = Number.isFinite(rawPrice) ? rawPrice : null;
  const initOldPrice = Number.isFinite(rawOldPrice) ? rawOldPrice : null;
  const initDiscount = discountFromPriceOld(initPrice ?? NaN, initOldPrice ?? NaN);
  const initDiscountSummary = discountSummaryFor(initPrice, initOldPrice, initDiscount);

  const catOptions = state.categories.map((c) => `<option value="${escapeHtml(c.id)}"${c.id === catId ? ' selected' : ''}>${escapeHtml(c.name_ar)}</option>`).join('');

  const body = `
    <form id="productForm" novalidate autocomplete="off" data-product-id="${escapeHtml(product?.id || '')}">
      <div class="notice notice-red form-error-box" id="pfError" role="alert">
        ${icon('alert-circle', 18)}<span id="pfErrorText"></span>
      </div>

      <div class="form-section">
        <div class="form-section-title"><span class="fs-ic">${icon('package', 15)}</span><span>المعلومات الأساسية</span></div>
        <div class="form-grid">
          <div class="field">
            <label for="pfNameAr">الاسم بالعربية <span class="req" aria-hidden="true">*</span></label>
            <input id="pfNameAr" name="pfNameAr" class="input" type="text" maxlength="90" required placeholder="مثال: جل غسول لطيف للبشرة" value="${escapeHtml(pv(product, 'name_ar'))}">
          </div>
          <div class="field">
            <label for="pfNameFr">الاسم بالفرنسية <span class="req" aria-hidden="true">*</span></label>
            <input id="pfNameFr" name="pfNameFr" class="input" type="text" dir="ltr" maxlength="90" required placeholder="Ex. : Gel lavant doux" value="${escapeHtml(pv(product, 'name_fr'))}">
          </div>
          <div class="field">
            <label for="pfCategory">الفئة <span class="req" aria-hidden="true">*</span></label>
            <select id="pfCategory" name="pfCategory" class="select" required>
              ${catOptions || '<option value="">لا توجد فئات متاحة</option>'}
            </select>
          </div>
          <div class="field">
            <label for="pfBrand">الماركة <span class="opt">اختياري</span></label>
            <input id="pfBrand" name="pfBrand" class="input" type="text" maxlength="40" placeholder="مثال: DermoCare" value="${escapeHtml(pv(product, 'brand'))}">
          </div>
          <div class="field">
            <label for="pfSize">الحجم / الوزن <span class="opt">اختياري</span></label>
            <input id="pfSize" name="pfSize" class="input" type="text" maxlength="40" placeholder="مثال: 200 مل أو 30 كبسولة" value="${escapeHtml(pv(product, 'size'))}">
          </div>
          <div class="field">
            <label for="pfTags">الكلمات المفتاحية <span class="opt">اختياري</span></label>
            <input id="pfTags" name="pfTags" class="input" type="text" maxlength="160" placeholder="ترطيب، بشرة حساسة، استعمال يومي" value="${escapeHtml(tags)}">
          </div>
        </div>
      </div>

      <div class="form-section">
        <div class="form-section-title"><span class="fs-ic">${icon('banknote', 15)}</span><span>السعر والمخزون</span><small>الأسعار بالدينار الجزائري (د.ج)</small></div>
        <div class="form-grid">
          <div class="field">
            <label for="pfPrice">السعر الحالي <span class="req" aria-hidden="true">*</span></label>
            <div class="input-suffix">
              <input id="pfPrice" name="pfPrice" class="input" type="number" inputmode="decimal" min="0" step="0.01" required placeholder="0" value="${escapeHtml(pv(product, 'price'))}">
              <span>د.ج</span>
            </div>
          </div>
          <div class="field">
            <label for="pfDiscount">الخصم <span class="opt">اختياري</span></label>
            <div class="input-suffix">
              <input id="pfDiscount" name="pfDiscount" class="input" type="number" inputmode="decimal" min="0" max="${DISCOUNT_MAX}" step="0.1" placeholder="0" value="${escapeHtml(initDiscount)}" aria-describedby="pfDiscountSummary">
              <span>%</span>
            </div>
          </div>
          <div class="field">
            <label for="pfOldPrice">السعر قبل التخفيض <span class="opt">اختياري</span></label>
            <div class="input-suffix">
              <input id="pfOldPrice" name="pfOldPrice" class="input" type="number" inputmode="decimal" min="0" step="0.01" placeholder="—" value="${escapeHtml(pv(product, 'old_price'))}" aria-describedby="pfDiscountSummary">
              <span>د.ج</span>
            </div>
          </div>
          <div class="field">
            <label for="pfStock">الكمية المتوفرة <span class="req" aria-hidden="true">*</span></label>
            <div class="input-suffix">
              <input id="pfStock" name="pfStock" class="input" type="number" inputmode="numeric" min="0" step="1" required placeholder="0" value="${escapeHtml(pv(product, 'stock', isEdit ? '' : '10'))}">
              <span>وحدة</span>
            </div>
          </div>
        </div>
        <p class="discount-summary${initDiscountSummary.tone ? ` is-${initDiscountSummary.tone}` : ''}" id="pfDiscountSummary" aria-live="polite">${escapeHtml(initDiscountSummary.text)}</p>
      </div>

      <div class="form-section" id="pfDescriptionSection">
        <div class="form-section-title product-desc-head">
          <span class="fs-ic">${icon('file-text', 15)}</span>
          <div class="fs-title-text">
            <span>الوصف والاستعمال</span>
            <small>يظهر في بطاقة المنتج ونافذة التفاصيل</small>
          </div>
          <span class="fs-actions">
            <button type="button" class="btn btn-ghost btn-sm" id="pfAiSettingsBtn" data-action="product-ai-settings" aria-expanded="false" aria-controls="pfAiPanel" title="إعداد الذكاء الاصطناعي">${icon('settings', 15)}<span>إعداد AI</span></button>
            <button type="button" class="btn btn-outline btn-sm pf-ai-generate" id="pfAiGenerate" data-action="product-ai-generate" title="توليد الوصف وطريقة الاستعمال تلقائيًا من معلومات المنتج">${icon('sparkles', 15)}<span class="btn-label">توليد الوصف بالذكاء الاصطناعي</span><span class="spinner" hidden aria-hidden="true"></span></button>
          </span>
        </div>
        <div class="ai-panel" id="pfAiPanel" hidden>
          <div class="ai-panel-head">
            <strong>${icon('sparkles', 16)}<span>إعداد الذكاء الاصطناعي</span></strong>
            <span class="ai-state is-missing" id="pfAiKeyState">لم يُحفظ مفتاح بعد</span>
          </div>
          <p class="ai-panel-note">يُرسل اسم المنتج وبياناته إلى مزوّد الذكاء الاصطناعي الذي تختارونه لتوليد الوصف والاستعمال بالعربية والفرنسية. يُحفظ المفتاح في متصفح هذا الجهاز فقط، ولا يُرسل إلى موقع الصيدلية ولا يُكتب داخل ملفات الموقع.</p>
          <div class="form-grid">
            <div class="field">
              <label for="pfAiProvider">المزوّد</label>
              <select id="pfAiProvider" class="select">
                <option value="gemini">Google Gemini (مفتاح مجاني)</option>
                <option value="openai">OpenAI-compatible (متقدم)</option>
              </select>
            </div>
            <div class="field">
              <label for="pfAiModel">النموذج</label>
              <input id="pfAiModel" class="input" type="text" dir="ltr" autocomplete="off" spellcheck="false" maxlength="80" placeholder="gemini-2.5-flash" value="${escapeHtml(AI_PROVIDERS.gemini.model)}">
            </div>
            <div class="field span-2" id="pfAiBaseUrlField" hidden>
              <label for="pfAiBaseUrl">عنوان الخدمة (Base URL)</label>
              <input id="pfAiBaseUrl" class="input" type="url" dir="ltr" autocomplete="off" spellcheck="false" maxlength="200" placeholder="https://api.openai.com/v1" value="${escapeHtml(AI_PROVIDERS.openai.baseUrl)}">
            </div>
            <div class="field span-2">
              <label for="pfAiKey">مفتاح API</label>
              <input id="pfAiKey" class="input" type="password" dir="ltr" autocomplete="off" spellcheck="false" maxlength="300" placeholder="${escapeHtml(AI_PROVIDERS.gemini.keyPlaceholder)}" aria-describedby="pfAiKeyHelp">
            </div>
          </div>
          <div class="ai-panel-actions">
            <button type="button" class="btn btn-primary btn-sm" id="pfAiSaveBtn" data-action="product-ai-save">${icon('check', 15)}<span>حفظ الإعداد</span></button>
            <button type="button" class="btn btn-ghost btn-sm" id="pfAiClearBtn" data-action="product-ai-clear" disabled>${icon('trash', 15)}<span>حذف المفتاح</span></button>
            <a class="ai-key-link" id="pfAiKeyLink" href="${escapeHtml(AI_PROVIDERS.gemini.keyUrl)}" target="_blank" rel="noopener noreferrer">${icon('external-link', 13)}<span>الحصول على مفتاح Gemini مجاني</span></a>
          </div>
          <p class="ai-panel-note is-small" id="pfAiKeyHelp">مفتاح Gemini المجاني يُستخرج من Google AI Studio. لاستعمال خدمة متوافقة مع OpenAI (مثل OpenRouter أو Groq) اختاروا المزوّد الثاني وأدخلوا عنوان الخدمة واسم النموذج.</p>
        </div>
        <p class="ai-status" id="pfAiStatus" role="status" aria-live="polite" hidden></p>
        <div class="form-grid">
          <div class="field">
            <label for="pfShortAr">وصف قصير بالعربية <span class="opt">اختياري</span></label>
            <input id="pfShortAr" name="pfShortAr" class="input" type="text" maxlength="140" placeholder="جملة قصيرة تظهر تحت اسم المنتج" value="${escapeHtml(pv(product, 'short_desc_ar'))}">
          </div>
          <div class="field">
            <label for="pfShortFr">وصف قصير بالفرنسية <span class="opt">اختياري</span></label>
            <input id="pfShortFr" name="pfShortFr" class="input" type="text" dir="ltr" maxlength="140" placeholder="Courte description affichée sous le nom" value="${escapeHtml(pv(product, 'short_desc_fr'))}">
          </div>
          <div class="field">
            <label for="pfDescAr">الوصف الكامل بالعربية <span class="opt">اختياري</span></label>
            <textarea id="pfDescAr" name="pfDescAr" class="textarea" rows="3" maxlength="900" placeholder="مكونات المنتج، فوائده والفئة التي يناسبها...">${escapeHtml(pv(product, 'description_ar'))}</textarea>
          </div>
          <div class="field">
            <label for="pfDescFr">الوصف الكامل بالفرنسية <span class="opt">اختياري</span></label>
            <textarea id="pfDescFr" name="pfDescFr" class="textarea" rows="3" dir="ltr" maxlength="900" placeholder="Description complète du produit...">${escapeHtml(pv(product, 'description_fr'))}</textarea>
          </div>
          <div class="field">
            <label for="pfUsageAr">طريقة الاستعمال بالعربية <span class="opt">اختياري</span></label>
            <textarea id="pfUsageAr" name="pfUsageAr" class="textarea" rows="2" maxlength="500" placeholder="مثال: يُطبَّق مرة إلى مرتين يوميًا على بشرة نظيفة.">${escapeHtml(pv(product, 'usage_ar'))}</textarea>
          </div>
          <div class="field">
            <label for="pfUsageFr">طريقة الاستعمال بالفرنسية <span class="opt">اختياري</span></label>
            <textarea id="pfUsageFr" name="pfUsageFr" class="textarea" rows="2" dir="ltr" maxlength="500" placeholder="Mode d'emploi...">${escapeHtml(pv(product, 'usage_fr'))}</textarea>
          </div>
        </div>
      </div>

      <div class="form-section">
        <div class="form-section-title"><span class="fs-ic">${icon('sparkles', 15)}</span><span>العرض في المتجر</span><small>الشارات والظهور والتمييز</small></div>
        <div class="form-grid">
          <div class="field">
            <label for="pfBadgeAr">شارة المنتج بالعربية <span class="opt">اختياري</span></label>
            <input id="pfBadgeAr" name="pfBadgeAr" class="input" type="text" maxlength="24" placeholder="مثال: جديد، عرض خاص" value="${escapeHtml(pv(product, 'badge_ar'))}">
          </div>
          <div class="field">
            <label for="pfBadgeFr">شارة المنتج بالفرنسية <span class="opt">اختياري</span></label>
            <input id="pfBadgeFr" name="pfBadgeFr" class="input" type="text" dir="ltr" maxlength="24" placeholder="Ex. : Nouveau, Promo" value="${escapeHtml(pv(product, 'badge_fr'))}">
          </div>
          <div class="check-cards span-2">
            <label class="check-card">
              <input type="checkbox" id="pfActive" name="pfActive" ${!product || product.is_active !== false ? 'checked' : ''}>
              <span class="toggle-track" aria-hidden="true"></span>
              <span class="check-copy"><strong>ظاهر في المتجر</strong><small>أوقفوا التفعيل لإخفاء المنتج مؤقتًا دون حذفه.</small></span>
            </label>
            <label class="check-card">
              <input type="checkbox" id="pfFeatured" name="pfFeatured" ${product?.is_featured ? 'checked' : ''}>
              <span class="toggle-track" aria-hidden="true"></span>
              <span class="check-copy"><strong>منتج مميز</strong><small>يظهر ضمن المنتجات المميزة في الصفحة الرئيسية.</small></span>
            </label>
            <label class="check-card">
              <input type="checkbox" id="pfNew" name="pfNew" ${initIsNew ? 'checked' : ''}>
              <span class="toggle-track" aria-hidden="true"></span>
              <span class="check-copy"><strong>منتج جديد (Nouveauté)</strong><small>يظهر في صفحة «جديد Nouveautés» بالمتجر.</small></span>
            </label>
          </div>
          <p class="field-hint span-2" id="pfCollectionsHint">${icon('tag', 14)}<span>صفحة «عروض PROMO» تعرض تلقائيًا كل منتج له سعر قبل التخفيض أكبر من سعره الحالي (يُضبط من حقل الخصم).</span></p>
        </div>
      </div>

      <div class="form-section">
        <div class="form-section-title"><span class="fs-ic">${icon('image', 15)}</span><span>صورة المنتج</span><small>ارفعوا صورة أو ألصقوا رابطًا</small></div>
        <div class="img-picker">
          <div class="img-preview" id="pfImagePreview">
            <img src="${escapeHtml(safeImageSrc(productDraft?.image_url))}" alt="معاينة صورة المنتج" width="88" height="88">
          </div>
          <div class="img-picker-actions">
            <div class="img-picker-btns">
              <input type="file" id="pfImageFile" class="sr-only" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" tabindex="-1" aria-label="اختيار صورة المنتج">
              <label for="pfImageFile" class="btn btn-outline btn-sm" style="cursor:pointer">${icon('upload', 16)}<span>رفع صورة</span></label>
              <button type="button" class="btn btn-ghost btn-sm" id="pfImageReset" data-action="product-image-reset">${icon('refresh', 15)}<span>استعادة الافتراضية</span></button>
            </div>
            <input id="pfImageUrl" class="input" style="min-height:38px;font-size:12.4px;padding:6px 11px" type="url" dir="ltr" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://… أو assets/products/…" aria-label="رابط صورة المنتج" value="${escapeHtml(String(productDraft?.image_url || '').startsWith('data:') ? '' : String(productDraft?.image_url || ''))}">
            <p class="img-upload-status" id="pfUploadStatus" aria-live="polite">${escapeHtml(defaultImgNote)}</p>
          </div>
        </div>
      </div>
    </form>`;

  const footer = `
    <button type="button" class="btn btn-ghost" data-modal-close>إلغاء</button>
    <button type="submit" form="productForm" class="btn btn-primary" id="pfSubmit">
      <span class="btn-label">${isEdit ? 'حفظ التعديلات' : 'إضافة المنتج'}</span>
      <span class="spinner" hidden aria-hidden="true"></span>
    </button>`;

  return modalShell({
    size: 'is-xl',
    iconName: 'package',
    iconTone: 'is-teal',
    title: isEdit ? 'تعديل المنتج' : 'إضافة منتج جديد',
    subtitle: isEdit ? `تعديل بيانات «${escapeHtml(product.name_ar || '')}» في كتالوج المتجر.` : 'أضيفوا منتجًا جديدًا (غير خاضع للوصفة الطبية) إلى كتالوج المتجر.',
    body,
    footer,
  });
}

function openProductModal(id = null) {
  if (!state.categories.length) {
    showToast('لا توجد فئات متاحة. تحققوا من إعدادات الفئات في قاعدة البيانات.', 'error');
    return;
  }
  const product = id ? state.products.find((p) => p.id === id) : null;
  if (id && !product) {
    showToast('لم يتم العثور على المنتج المطلوب.', 'error');
    return;
  }
  productDraft = {
    id: product?.id || null,
    image_url: product?.image_url || PLACEHOLDER_IMAGE,
  };
  productSaving = false;
  productUploading = false;
  productAiBusy = false;
  productAiRun += 1;
  if (productAiAbort) {
    try { productAiAbort.abort(); } catch { /* ignore */ }
    productAiAbort = null;
  }
  openModal(productModalHtml(product), { type: 'product', id: product?.id || null, focus: '#pfNameAr' });
  syncAiPanelFields();
  updateDiscountSummary();
}

async function handleProductImageFile(file) {
  if (!file || !productDraft) return;
  if (productUploading) return;
  if (!file.type || !file.type.startsWith('image/')) {
    setImageStatus('الملف المختار ليس صورة. اختاروا ملفًا بصيغة PNG أو JPG أو WEBP أو SVG.', 'error');
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    setImageStatus('حجم الصورة يتجاوز 5 ميغابايت. اختاروا صورة أصغر.', 'error');
    return;
  }
  productUploading = true;
  const resetBtn = el('pfImageReset');
  if (resetBtn) resetBtn.disabled = true;
  setImageStatus(isDemo ? 'جارٍ تجهيز الصورة وضغطها…' : 'جارٍ رفع الصورة…');
  try {
    const url = await backend.uploadProductImage(file);
    if (!productDraft) return;
    const safeUrl = safeImageSrc(url, '');
    if (!safeUrl) throw Object.assign(new Error('INVALID_IMAGE'), { code: 'INVALID_IMAGE' });
    productDraft.image_url = safeUrl;
    const urlInput = el('pfImageUrl');
    if (urlInput) {
      urlInput.value = safeUrl.startsWith('data:') ? '' : safeUrl;
      urlInput.classList.remove('is-invalid');
    }
    updateProductPreview();
    setImageStatus(isDemo ? 'تم تجهيز الصورة وضغطها محليًا (الوضع التجريبي). لا تنسوا حفظ المنتج.' : 'تم رفع الصورة بنجاح. لا تنسوا حفظ المنتج.', 'ok');
  } catch (err) {
    console.warn('[admin] product image upload failed', err);
    setImageStatus(mapProductError(err), 'error');
  } finally {
    productUploading = false;
    if (resetBtn && resetBtn.isConnected) resetBtn.disabled = false;
    const fileInput = el('pfImageFile');
    if (fileInput) fileInput.value = '';
  }
}

function handleProductImageUrlInput(rawValue) {
  if (!productDraft) return;
  const input = el('pfImageUrl');
  const value = String(rawValue || '').trim();
  if (!value) {
    productDraft.image_url = PLACEHOLDER_IMAGE;
    input?.classList.remove('is-invalid');
    updateProductPreview();
    setImageStatus('تمت استعادة الصورة الافتراضية.', 'ok');
    return;
  }
  const isHttps = /^https:\/\/[^\s]+$/i.test(value);
  const isLocal = /^assets\/[\w./-]+$/i.test(value) && !value.includes('..');
  if (!isHttps && !isLocal) {
    input?.classList.add('is-invalid');
    setImageStatus('رابط الصورة يجب أن يبدأ بـ https:// أو يكون مسارًا محليًا مثل assets/products/placeholder.svg', 'error');
    return;
  }
  input?.classList.remove('is-invalid');
  productDraft.image_url = value;
  updateProductPreview();
  setImageStatus('سيُستخدم هذا الرابط كصورة للمنتج.', 'ok');
}

function resetProductImage() {
  if (!productDraft) return;
  productDraft.image_url = PLACEHOLDER_IMAGE;
  const input = el('pfImageUrl');
  if (input) {
    input.value = PLACEHOLDER_IMAGE;
    input.classList.remove('is-invalid');
  }
  updateProductPreview();
  setImageStatus('تمت استعادة الصورة الافتراضية.', 'ok');
}

function readProductForm() {
  const val = (id) => String(el(id)?.value ?? '').trim();
  const toNumber = (raw) => {
    const text = String(raw ?? '').trim().replace(',', '.');
    return text === '' ? NaN : Number(text);
  };
  const oldRaw = val('pfOldPrice');
  const wantNew = Boolean(el('pfNew')?.checked);
  const baseTags = val('pfTags').split(/[,،\n]+/).map((t) => t.trim()).filter(Boolean).filter((t) => !isReservedNewTag(t));
  const tags = baseTags.slice(0, wantNew ? 11 : 12);
  if (wantNew) tags.push(NEW_PRODUCT_TAG);
  let badgeAr = val('pfBadgeAr') || null;
  let badgeFr = val('pfBadgeFr') || null;
  if (!wantNew) {
    if (isNewBadgeWord(badgeAr)) badgeAr = null;
    if (isNewBadgeWord(badgeFr)) badgeFr = null;
  }
  return {
    id: productDraft?.id || undefined,
    name_ar: val('pfNameAr'),
    name_fr: val('pfNameFr'),
    category_id: val('pfCategory'),
    brand: val('pfBrand'),
    size: val('pfSize'),
    tags,
    price: toNumber(val('pfPrice')),
    old_price: oldRaw === '' ? null : toNumber(oldRaw),
    stock: toNumber(val('pfStock')),
    badge_ar: badgeAr,
    badge_fr: badgeFr,
    short_desc_ar: val('pfShortAr'),
    short_desc_fr: val('pfShortFr'),
    description_ar: val('pfDescAr'),
    description_fr: val('pfDescFr'),
    usage_ar: val('pfUsageAr'),
    usage_fr: val('pfUsageFr'),
    is_active: Boolean(el('pfActive')?.checked),
    is_featured: Boolean(el('pfFeatured')?.checked),
    image_url: safeImageSrc(productDraft?.image_url, PLACEHOLDER_IMAGE),
  };
}

function validateProduct(p) {
  const errors = [];
  if (p.name_ar.length < 2) errors.push({ fields: ['pfNameAr'], message: 'الاسم بالعربية مطلوب (حرفان على الأقل).' });
  if (p.name_fr.length < 2) errors.push({ fields: ['pfNameFr'], message: 'الاسم بالفرنسية مطلوب (حرفان على الأقل).' });
  if (!categoryOf(p.category_id)) errors.push({ fields: ['pfCategory'], message: 'اختاروا فئة صالحة للمنتج.' });
  if (!Number.isFinite(p.price) || p.price < 0 || p.price > 9999999) errors.push({ fields: ['pfPrice'], message: 'أدخلوا سعرًا صالحًا (0 أو أكثر).' });
  if (p.old_price !== null && (!Number.isFinite(p.old_price) || (Number.isFinite(p.price) && p.old_price <= p.price))) {
    errors.push({ fields: ['pfOldPrice'], message: 'السعر القديم يجب أن يكون أكبر من السعر الحالي، أو اتركوه فارغًا.' });
  }
  const discountRaw = String(el('pfDiscount')?.value ?? '').trim().replace(',', '.');
  if (discountRaw !== '') {
    const discount = Number(discountRaw);
    if (!Number.isFinite(discount) || discount < 0 || discount > DISCOUNT_MAX) {
      errors.push({ fields: ['pfDiscount'], message: `نسبة الخصم يجب أن تكون بين 1 و ${DISCOUNT_MAX}%، أو اتركوها فارغة لعدم تطبيق خصم.` });
    } else if (discount > 0 && Number.isFinite(p.price) && p.price === 0 && (p.old_price === null || !Number.isFinite(p.old_price))) {
      errors.push({ fields: ['pfDiscount', 'pfOldPrice'], message: 'لا يمكن حساب السعر قبل التخفيض من نسبة الخصم عندما يكون السعر الحالي 0 د.ج؛ أدخلوا السعر قبل التخفيض يدويًا أو امسحوا نسبة الخصم.' });
    }
  }
  if (!Number.isInteger(p.stock) || p.stock < 0 || p.stock > 99999) {
    errors.push({ fields: ['pfStock'], message: 'الكمية في المخزون يجب أن تكون عددًا صحيحًا (0 أو أكثر).' });
  }
  if (p.badge_ar && p.badge_ar.length > 24) errors.push({ fields: ['pfBadgeAr'], message: 'شارة المنتج بالعربية طويلة جدًا (24 حرفًا كحد أقصى).' });
  if (p.badge_fr && p.badge_fr.length > 24) errors.push({ fields: ['pfBadgeFr'], message: 'شارة المنتج بالفرنسية طويلة جدًا (24 حرفًا كحد أقصى).' });
  return errors;
}

async function handleProductSubmit(event) {
  event.preventDefault();
  if (productSaving || !productDraft) return;
  if (productUploading) {
    setProductFormError('يرجى الانتظار حتى ينتهي رفع الصورة ثم أعيدوا المحاولة.');
    return;
  }
  if (productAiBusy) {
    setProductFormError('يرجى الانتظار حتى ينتهي توليد الوصف بالذكاء الاصطناعي ثم أعيدوا المحاولة.');
    return;
  }
  clearProductErrors();
  const payload = readProductForm();
  const errors = validateProduct(payload);
  if (errors.length) {
    for (const error of errors) for (const field of error.fields) el(field)?.classList.add('is-invalid');
    setProductFormError(errors.map((e) => e.message).join(' '));
    el(errors[0].fields[0])?.focus();
    return;
  }
  const isNew = !productDraft.id;
  productSaving = true;
  setProductSubmitting(true);
  try {
    const saved = await backend.saveProduct(payload);
    const savedName = saved?.name_ar || payload.name_ar;
    closeModal();
    showToast(isNew ? `تمت إضافة «${savedName}» إلى المتجر` : `تم حفظ تعديلات «${savedName}»`, 'success', 'check-circle');
    await refreshData({ silent: true });
  } catch (err) {
    console.warn('[admin] save product failed', err);
    setProductFormError(mapProductError(err));
    productSaving = false;
    setProductSubmitting(false);
  }
}

// ---------------------------------------------------------------------------
// Inquiries — list, detail modal, WhatsApp quick replies, attachment preview
// ---------------------------------------------------------------------------
function waGreeting(inquiry) {
  return `السلام عليكم ${inquiry.customer_name || ''}، معكم صيدلية عبد العزيز إبراهيم – بونورة.`;
}

function waMedicine(inquiry) {
  return inquiry.medicine_name ? `«${inquiry.medicine_name}»` : 'الدواء المطلوب';
}

function defaultInquiryReply(inquiry) {
  return `${waGreeting(inquiry)} شكرًا لتواصلكم؛ تم الرد على استفساركم. لأي سؤال إضافي نحن في خدمتكم.`;
}

const REPLY_TEMPLATES = {
  availability: [
    { key: 'available', label: 'متوفر', status: 'available', build: (i) => `${waGreeting(i)} يسعدنا إخباركم أن ${waMedicine(i)} متوفر حاليًا في الصيدلية. يمكنكم استلامه من الصيدلية (${PICKUP_ADDRESS}) أو طلبه عبر موقعنا مع خدمة التوصيل.` },
    { key: 'unavailable', label: 'غير متوفر حاليًا', status: 'unavailable', build: (i) => `${waGreeting(i)} نعتذر، ${waMedicine(i)} غير متوفر حاليًا. يمكننا إبلاغكم فور توفره، أو اقتراح بديل مناسب بعد استشارة الصيدلي.` },
    { key: 'need_rx', label: 'يتطلب وصفة طبية', status: 'answered', build: (i) => `${waGreeting(i)} ${waMedicine(i)} دواء يُصرف بوصفة طبية فقط. يمكنكم إرسال صورة الوصفة عبر الموقع أو واتساب للتحقق من التوفر، مع إحضار الوصفة الأصلية عند الاستلام.` },
    { key: 'answered', label: 'تم الرد', status: 'answered', build: (i) => defaultInquiryReply(i) },
  ],
  prescription: [
    { key: 'available', label: 'الوصفة مقبولة – متوفر', status: 'available', build: (i) => `${waGreeting(i)} اطّلعنا على الوصفة المرفقة، و${waMedicine(i)} متوفر حاليًا. يرجى إحضار الوصفة الأصلية عند الاستلام.` },
    { key: 'unavailable', label: 'غير متوفر حاليًا', status: 'unavailable', build: (i) => `${waGreeting(i)} اطّلعنا على الوصفة المرفقة، لكن ${waMedicine(i)} غير متوفر حاليًا. سنوافيكم فور توفره أو نقترح بديلًا بعد مراجعة الطبيب.` },
    { key: 'need_rx', label: 'الوصفة غير واضحة', status: 'answered', build: (i) => `${waGreeting(i)} تعذّر علينا قراءة الوصفة المرفقة بوضوح. يرجى إرسال صورة أوضح للوصفة لنتمكن من التحقق من التوفر.` },
    { key: 'answered', label: 'تم الرد', status: 'answered', build: (i) => defaultInquiryReply(i) },
  ],
  consultation: [
    { key: 'answered', label: 'تم الرد على الاستشارة', status: 'answered', build: (i) => `${waGreeting(i)} شكرًا لاستشارتكم؛ تمت الإجابة على سؤالكم. المعلومات المقدمة إرشادية ولا تُغني عن استشارة الطبيب.` },
    { key: 'ask_doctor', label: 'ننصح بمراجعة الطبيب', status: 'answered', build: (i) => `${waGreeting(i)} شكرًا لاستشارتكم. ننصحكم بمراجعة الطبيب المختص لتقييم حالتكم قبل استخدام أي دواء.` },
  ],
};

function renderInquiries() {
  const list = state.inquiries;
  const counts = { all: list.length };
  for (const key of INQUIRY_STATUS_KEYS) counts[key] = list.filter((i) => i.status === key).length;

  const pills = el('inquiryFilters');
  if (pills) {
    const all = [{ key: 'all', label: 'الكل', dot: '#94A3B8' }, ...INQUIRY_STATUS_KEYS.map((key) => ({ key, label: INQUIRY_STATUS[key].label, dot: INQUIRY_STATUS[key].dot }))];
    pills.innerHTML = all.map(({ key, label, dot }) => `<button type="button" class="pill${ui.inquiries.status === key ? ' is-active' : ''}" role="tab" aria-selected="${ui.inquiries.status === key}" data-action="inquiry-filter" data-status="${key}">
      <span class="pill-dot" style="background:${dot}"></span>${label}<span class="pill-count">${formatNumber(counts[key] || 0)}</span>
    </button>`).join('');
  }
  const clearBtn = el('inquirySearchClear');
  if (clearBtn) clearBtn.hidden = !ui.inquiries.q;

  const filtered = list.filter((i) => {
    if (ui.inquiries.status !== 'all' && i.status !== ui.inquiries.status) return false;
    return includesQuery([
      i.reference, i.customer_name, i.phone, i.medicine_name, i.message, i.admin_note,
      INQUIRY_TYPE[i.inquiry_type]?.label, INQUIRY_STATUS[i.status]?.label,
    ], ui.inquiries.q);
  });

  const grid = el('inquiryList');
  const empty = el('inquiriesEmpty');
  if (!grid || !empty) return;

  if (!filtered.length) {
    grid.innerHTML = '';
    empty.hidden = false;
    if (!list.length) {
      empty.innerHTML = `<span class="empty-ic">${icon('message', 24)}</span>
        <h3>لا توجد استفسارات بعد</h3>
        <p>عندما يرسل الزبائن استفساراتهم حول توفر الأدوية أو الوصفات عبر المتجر ستظهر هنا مباشرة.</p>`;
    } else {
      empty.innerHTML = `<span class="empty-ic">${icon('search', 24)}</span>
        <h3>لا توجد استفسارات مطابقة</h3>
        <p>جرّبوا تغيير الحالة أو مسح كلمة البحث لعرض جميع الاستفسارات.</p>
        <button type="button" class="btn btn-outline btn-sm" data-action="clear-inquiry-filters">${icon('refresh', 15)}<span>إعادة ضبط التصفية</span></button>`;
    }
    return;
  }

  empty.hidden = true;
  empty.innerHTML = '';
  grid.innerHTML = filtered.map(inquiryCardHtml).join('');
}

function inquiryCardHtml(i) {
  const status = INQUIRY_STATUS[i.status] || INQUIRY_STATUS.new;
  const type = INQUIRY_TYPE[i.inquiry_type] || INQUIRY_TYPE.availability;
  const hasAttachment = Boolean(i.attachment_path || i.attachment_data);
  const name = i.customer_name || 'زبون';
  const waHref = waLink(i.phone, defaultInquiryReply(i));
  return `<article class="inquiry-card${i.status === 'new' ? ' is-new' : ''}" data-inquiry-id="${escapeHtml(i.id)}">
    <div class="inquiry-top">
      <span class="chip ${type.cls}">${icon(type.icon, 13)} ${type.label}</span>
      <span class="badge ${status.cls}">${status.label}</span>
      <span class="inquiry-time" title="${escapeHtml(formatDate(i.created_at))}">${escapeHtml(timeAgo(i.created_at))}</span>
    </div>
    <div class="inquiry-name">
      <span class="inquiry-avatar">${escapeHtml(firstChar(name, 'ز'))}</span>
      <span class="inquiry-name-copy">
        <strong>${escapeHtml(name)}</strong>
        <small><span dir="ltr">${escapeHtml(i.phone || '')}</span> · <span dir="ltr">${escapeHtml(i.reference || '')}</span></small>
      </span>
    </div>
    ${i.medicine_name ? `<div class="inquiry-med">${icon('pill', 15)}<span>${escapeHtml(i.medicine_name)}</span></div>` : ''}
    <p class="inquiry-msg">${escapeHtml(i.message || '—')}</p>
    <div class="inquiry-foot">
      <div class="inquiry-foot-meta">
        ${hasAttachment ? `<span class="chip chip-blue">${icon('file-text', 12)} مرفق</span>` : ''}
        ${i.admin_note ? `<span class="chip chip-slate" title="${escapeHtml(i.admin_note)}">${icon('edit', 12)} ملاحظة داخلية</span>` : ''}
      </div>
      <div class="inquiry-foot-actions">
        <a class="act-btn is-wa" href="${escapeHtml(waHref)}" target="_blank" rel="noopener" title="رد سريع عبر واتساب" aria-label="رد سريع عبر واتساب إلى ${escapeHtml(name)}">${icon('whatsapp', 17)}</a>
        <button type="button" class="btn btn-outline btn-sm" style="min-height:32px;padding:5px 11px;font-size:11.8px;border-radius:10px" data-action="open-inquiry" data-id="${escapeHtml(i.id)}">عرض التفاصيل</button>
      </div>
    </div>
  </article>`;
}

function currentInquiry() {
  if (currentModal?.type !== 'inquiry') return null;
  return state.inquiries.find((i) => i.id === currentModal.id) || null;
}

function inquiryModalHtml(i) {
  const type = INQUIRY_TYPE[i.inquiry_type] || INQUIRY_TYPE.availability;
  const status = INQUIRY_STATUS[i.status] || INQUIRY_STATUS.new;
  const templates = REPLY_TEMPLATES[i.inquiry_type] || REPLY_TEMPLATES.availability;
  const phone = i.phone || '';
  const name = i.customer_name || 'زبون';

  const statusRadios = INQUIRY_STATUS_KEYS.map((key) => `<label class="status-radio">
      <input type="radio" name="imStatus" value="${key}"${key === i.status ? ' checked' : ''}>
      <span class="badge ${INQUIRY_STATUS[key].cls}">${INQUIRY_STATUS[key].label}</span>
    </label>`).join('');

  const chips = templates.map((t) => `<button type="button" class="reply-chip" data-action="reply-template" data-template="${t.key}">${icon('whatsapp', 13)}<span>${escapeHtml(t.label)}</span></button>`).join('');

  const body = `
    <div class="inq-detail-grid">
      <div class="inq-panel">
        <div class="detail-card">
          <h4>${icon('user', 14)} بيانات الزبون</h4>
          <p><strong class="is-lg-name">${escapeHtml(name)}</strong></p>
          <p><a class="contact-line" href="tel:${escapeHtml(phoneToIntl(phone))}" dir="ltr">${icon('phone', 14)} ${escapeHtml(phone)}</a></p>
          <p><a class="contact-line" href="${escapeHtml(waLink(phone, ''))}" target="_blank" rel="noopener" dir="ltr">${icon('whatsapp', 14)} ${escapeHtml(phone)}</a></p>
        </div>
        <div class="detail-card">
          <h4>${icon('info', 14)} تفاصيل الاستفسار</h4>
          <p><span class="chip ${type.cls}">${icon(type.icon, 13)} ${type.label}</span> <span class="badge ${status.cls}">${status.label}</span></p>
          <p><strong>الدواء / الموضوع:</strong> ${i.medicine_name ? escapeHtml(i.medicine_name) : '—'}</p>
          <p><strong>المرجع:</strong> <span dir="ltr">${escapeHtml(i.reference || '')}</span></p>
          <p><strong>تاريخ الإرسال:</strong> ${escapeHtml(formatDate(i.created_at))}</p>
        </div>
        <div class="detail-card">
          <h4>${icon('message', 14)} نص الرسالة</h4>
          <div class="inq-message-box">${escapeHtml(i.message || '—')}</div>
        </div>
        <div class="attach-box" id="imAttachBox" aria-live="polite"></div>
      </div>

      <div class="inq-panel">
        <div class="detail-card">
          <h4>${icon('check-circle', 14)} حالة الاستفسار</h4>
          <div class="status-radio-group" role="radiogroup" aria-label="حالة الاستفسار">${statusRadios}</div>
          <p class="attach-note" style="margin-top:8px">تُحفظ الحالة مع الملاحظة الداخلية عند الضغط على «حفظ» أو تلقائيًا عند الرد عبر واتساب.</p>
        </div>

        <div class="detail-card">
          <h4>${icon('whatsapp', 14)} الرد السريع عبر واتساب</h4>
          <div class="reply-chips" aria-label="قوالب الرد الجاهزة">${chips}</div>
          <div class="field" style="margin-top:10px">
            <label for="imReply" class="sr-only">نص الرد عبر واتساب</label>
            <textarea id="imReply" class="textarea" rows="5" maxlength="950" placeholder="اختاروا قالبًا جاهزًا أو اكتبوا ردًا مخصصًا…" aria-label="نص الرد عبر واتساب"></textarea>
            <p class="field-hint">سيُفتح واتساب برسالة جاهزة إلى الرقم <span dir="ltr">${escapeHtml(phone)}</span> ويمكنكم تعديلها قبل الإرسال. اتركوها فارغة لاستخدام رد عام مهذب.</p>
          </div>
        </div>

        <div class="detail-card">
          <h4>${icon('edit', 14)} ملاحظة داخلية</h4>
          <div class="field">
            <label for="imNote" class="sr-only">ملاحظة داخلية للفريق</label>
            <textarea id="imNote" class="textarea" rows="2" maxlength="500" style="min-height:70px" placeholder="ملاحظات للفريق فقط (لا تظهر للزبون)…" aria-label="ملاحظة داخلية للفريق">${escapeHtml(i.admin_note || '')}</textarea>
          </div>
        </div>
      </div>
    </div>`;

  const footer = `
    <button type="button" class="btn btn-wa" id="imWaBtn">
      ${icon('whatsapp', 17)}<span class="btn-label">رد عبر واتساب</span><span class="spinner" hidden aria-hidden="true"></span>
    </button>
    <div class="am-foot-group">
      <button type="button" class="btn btn-outline" id="imSaveBtn">
        ${icon('check', 16)}<span class="btn-label">حفظ</span><span class="spinner is-dark" hidden aria-hidden="true"></span>
      </button>
      <a class="btn btn-outline" href="tel:${escapeHtml(phoneToIntl(phone))}">${icon('phone', 16)}<span>اتصال</span></a>
      <button type="button" class="btn btn-ghost" data-modal-close>إغلاق</button>
    </div>`;

  return modalShell({
    size: 'is-xl',
    iconName: 'message',
    iconTone: 'is-blue',
    title: `استفسار <span dir="ltr">${escapeHtml(i.reference || '')}</span>`,
    subtitle: `أُرسل ${escapeHtml(formatDate(i.created_at))} · ${escapeHtml(timeAgo(i.created_at))}`,
    body,
    footer,
  });
}

function openInquiryModal(id) {
  const inquiry = state.inquiries.find((i) => i.id === id);
  if (!inquiry) {
    showToast('لم يتم العثور على الاستفسار. حدّثوا البيانات وأعيدوا المحاولة.', 'error');
    return;
  }
  inquirySaving = false;
  openModal(inquiryModalHtml(inquiry), { type: 'inquiry', id });
  loadInquiryAttachment(inquiry);
}

function setInquiryBusy(busy) {
  inquirySaving = Boolean(busy);
  for (const id of ['imSaveBtn', 'imWaBtn']) {
    const btn = el(id);
    if (!btn) continue;
    btn.disabled = Boolean(busy);
    btn.classList.toggle('is-loading', Boolean(busy));
    btn.setAttribute('aria-busy', busy ? 'true' : 'false');
    const spinner = btn.querySelector('.spinner');
    if (spinner) spinner.hidden = !busy;
  }
}

function applyReplyTemplate(key) {
  const inquiry = currentInquiry();
  if (!inquiry) return;
  const list = REPLY_TEMPLATES[inquiry.inquiry_type] || REPLY_TEMPLATES.availability;
  const template = list.find((t) => t.key === key);
  if (!template) return;
  const reply = el('imReply');
  if (reply) {
    reply.value = template.build(inquiry);
    reply.focus({ preventScroll: true });
    try { reply.setSelectionRange(reply.value.length, reply.value.length); } catch { /* ignore */ }
    reply.scrollTop = reply.scrollHeight;
  }
  const radio = el('adminModalRoot')?.querySelector(`input[name="imStatus"][value="${template.status}"]`);
  if (radio) radio.checked = true;
}

function selectedInquiryStatus(fallback = 'new') {
  return el('adminModalRoot')?.querySelector('input[name="imStatus"]:checked')?.value || fallback;
}

async function persistInquiry() {
  const inquiry = currentInquiry();
  if (!inquiry) return null;
  const status = selectedInquiryStatus(inquiry.status);
  const note = String(el('imNote')?.value || '').trim();
  const saved = await backend.updateInquiry(inquiry.id, { status, admin_note: note });
  const current = state.inquiries.find((i) => i.id === inquiry.id) || inquiry;
  current.status = saved?.status ?? status;
  current.admin_note = saved?.admin_note ?? note;
  current.updated_at = saved?.updated_at || new Date().toISOString();
  renderChrome();
  if (state.view === 'inquiries') renderInquiries();
  else if (state.view === 'overview') renderOverview();
  return current;
}

async function handleInquirySave() {
  if (inquirySaving) return;
  const inquiry = currentInquiry();
  if (!inquiry) return;
  setInquiryBusy(true);
  try {
    await persistInquiry();
    showToast('تم حفظ حالة الاستفسار والملاحظة الداخلية', 'success', 'check-circle');
    closeModal();
  } catch (err) {
    console.warn('[admin] inquiry save failed', err);
    showToast(mapActionError(err, 'تعذّر حفظ الاستفسار. حاولوا مرة أخرى.'), 'error');
    setInquiryBusy(false);
  }
}

async function handleInquiryWa() {
  if (inquirySaving) return;
  const inquiry = currentInquiry();
  if (!inquiry) return;
  const text = String(el('imReply')?.value || '').trim() || defaultInquiryReply(inquiry);
  const url = waLink(inquiry.phone, text);
  let win = null;
  try { win = window.open(url, '_blank'); } catch { win = null; }
  if (win) { try { win.opener = null; } catch { /* ignore */ } }
  if (!win) {
    showToast('منع المتصفح فتح واتساب. اسمحوا بالنوافذ المنبثقة لهذا الموقع ثم حاولوا مجددًا.', 'error');
    return;
  }
  setInquiryBusy(true);
  try {
    await persistInquiry();
    showToast('فُتح واتساب وتم تحديث حالة الاستفسار', 'success', 'whatsapp');
    closeModal();
  } catch (err) {
    console.warn('[admin] inquiry save after WhatsApp failed', err);
    showToast('فُتح واتساب، لكن تعذّر حفظ حالة الاستفسار. اضغطوا «حفظ» للمحاولة مجددًا.', 'error');
    setInquiryBusy(false);
  }
}

function attachmentErrorText(err) {
  const code = err?.code || '';
  const msg = String(err?.message || '');
  if (code === 'ATTACHMENT_MISSING') return 'لم يتم العثور على ملف المرفق. ربما لم يكتمل رفعه أو حُذف من المخزن.';
  if (code === '42501' || /permission|row-level|not authorized|jwt|invalid/i.test(msg)) return 'ليس لديكم صلاحية الوصول إلى هذا المرفق، أو انتهت صلاحية الرابط. سجّلوا الدخول مجددًا وحاولوا.';
  if (/fetch|network|failed|timeout/i.test(msg)) return 'تعذّر الاتصال بالخادم لتحميل المرفق. تحققوا من اتصالكم بالإنترنت.';
  return 'تعذّر تحميل المرفق. حاولوا مرة أخرى.';
}

async function loadInquiryAttachment(inquiry) {
  const box = el('imAttachBox');
  if (!box || !inquiry) return;
  const hasAttachment = Boolean(inquiry.attachment_path || inquiry.attachment_data);
  if (!hasAttachment) {
    box.classList.add('is-empty');
    box.innerHTML = `${icon('image', 22)}<span>لا يوجد مرفق (وصفة) مع هذا الاستفسار.</span>`;
    return;
  }
  box.classList.remove('is-empty');
  const name = inquiry.attachment_name || 'مرفق الوصفة';

  if (isDemo && inquiry.attachment_path && !inquiry.attachment_data) {
    box.innerHTML = `<div class="attach-head"><strong>${icon('file-text', 15)} ${escapeHtml(name)}</strong><span class="chip chip-amber">وضع تجريبي</span></div>
      <p class="attach-note">وصل الملف باسم «${escapeHtml(name)}»، لكن الوضع التجريبي يحفظ صور الوصفات فقط داخل المتصفح. بعد ربط Supabase تُخزَّن ملفات PDF والصور في مخزن خاص (prescriptions) ويمكن فتحها من هنا بأمان.</p>`;
    return;
  }

  box.innerHTML = `<div class="attach-head"><strong>${icon('file-text', 15)} ${escapeHtml(name)}</strong></div>
    <div class="loading-state" style="padding:14px 0">${loadingHtml('جارٍ تحميل المرفق…')}</div>`;

  try {
    const rawUrl = await backend.getAttachmentUrl(inquiry);
    if (currentModal?.type !== 'inquiry' || currentModal.id !== inquiry.id) return;
    const url = safeAttachmentUrl(rawUrl);
    if (!url) throw Object.assign(new Error('ATTACHMENT_MISSING'), { code: 'ATTACHMENT_MISSING' });
    renderAttachment(box, inquiry, url, name);
  } catch (err) {
    if (currentModal?.type !== 'inquiry' || currentModal.id !== inquiry.id) return;
    console.warn('[admin] attachment load failed', err);
    box.classList.remove('is-empty');
    box.innerHTML = `<div class="attach-head"><strong>${icon('alert-circle', 15)} تعذّر تحميل المرفق</strong><span class="chip chip-slate">${escapeHtml(name)}</span></div>
      <p class="attach-note">${escapeHtml(attachmentErrorText(err))}</p>
      <div class="attach-actions">
        <button type="button" class="btn btn-outline" data-action="retry-attachment">${icon('refresh', 15)}<span>إعادة المحاولة</span></button>
      </div>`;
  }
}

function renderAttachment(box, inquiry, url, name) {
  const path = String(inquiry.attachment_path || '');
  const isPdf = /\.pdf$/i.test(name) || /\.pdf(\?|#|$)/i.test(path) || /\.pdf(\?|#|$)/i.test(url) || /^data:application\/pdf/i.test(url);
  const isImage = !isPdf && (/^data:image\//i.test(url) || /\.(png|jpe?g|webp|gif|bmp|svg)(\?|#|$)/i.test(url) || /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(name));
  const safeUrl = escapeHtml(url);

  box.innerHTML = `
    <div class="attach-head">
      <strong>${icon('file-text', 15)} ${escapeHtml(name)}</strong>
      <span class="chip ${isPdf ? 'chip-red' : 'chip-blue'}">${isPdf ? 'ملف PDF' : isImage ? 'صورة الوصفة' : 'مرفق'}</span>
    </div>
    ${isImage ? `<div class="attach-preview"><img src="${safeUrl}" alt="معاينة ${escapeHtml(name)}" loading="lazy"></div>` : ''}
    ${isPdf ? `<a class="attach-pdf" href="${safeUrl}" target="_blank" rel="noopener">
        <span class="attach-pdf-ic">${icon('file-text', 20)}</span>
        <span><strong>${escapeHtml(name)}</strong><small>اضغطوا لفتح ملف الوصفة في تبويب جديد</small></span>
      </a>` : ''}
    <div class="attach-actions">
      <a class="btn btn-outline" href="${safeUrl}" target="_blank" rel="noopener">${icon('external-link', 15)}<span>فتح المرفق في تبويب جديد</span></a>
    </div>
    <p class="attach-note">${isDemo
      ? 'وضع تجريبي: المرفق محفوظ محليًا في هذا المتصفح فقط. بعد ربط Supabase تُخزَّن الوصفات في مخزن خاص لا يصل إليه إلا الصيدلي المصرح له.'
      : 'المرفق مخزّن في مخزن خاص ومحمي برابط موقّع مؤقت. لا تشاركوا صور الوصفات خارج قنوات الصيدلية.'}</p>`;

  // Open image attachments in a new tab when clicked.
  const previewImg = box.querySelector('.attach-preview img');
  if (previewImg && /^https?:/i.test(url)) {
    previewImg.style.cursor = 'zoom-in';
    previewImg.title = 'اضغطوا لفتح الصورة بحجمها الكامل';
    previewImg.addEventListener('click', () => window.open(url, '_blank', 'noopener'));
  }
}

// ---------------------------------------------------------------------------
// Settings — store state, hours, contact, delivery fees & payment methods
// ---------------------------------------------------------------------------
function hideSettingsError() {
  const box = el('settingsError');
  if (!box) return;
  box.classList.remove('is-visible');
  const text = el('settingsErrorText');
  if (text) text.textContent = '';
}

function showSettingsError(message) {
  const box = el('settingsError');
  const text = el('settingsErrorText');
  if (!box || !text) return;
  text.textContent = message;
  box.classList.add('is-visible');
  box.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

function updateSavebar() {
  const info = el('savebarInfo');
  const text = el('savebarText');
  const discard = el('settingsDiscardBtn');
  const save = el('settingsSaveBtn');
  if (info) info.classList.toggle('is-dirty', settingsDirty);
  if (text) text.textContent = settingsDirty ? 'لديكم تغييرات غير محفوظة.' : 'جميع التغييرات محفوظة.';
  if (discard) discard.disabled = !settingsDirty || settingsSaving;
  if (save) {
    save.disabled = !settingsDirty || settingsSaving;
    save.classList.toggle('is-loading', settingsSaving);
    const spinner = save.querySelector('.spinner');
    if (spinner) spinner.hidden = !settingsSaving;
    const label = save.querySelector('.btn-label');
    if (label) label.textContent = settingsSaving ? 'جارٍ الحفظ…' : 'حفظ الإعدادات';
  }
}

function markSettingsDirty(field) {
  if (field && field.classList && field.classList.contains('is-invalid')) field.classList.remove('is-invalid');
  hideSettingsError();
  if (settingsSaving) return;
  if (!settingsDirty) settingsDirty = true;
  updateSavebar();
}

function renderSettings() {
  const root = el('settingsRoot');
  if (!root) return;
  settingsDirty = false;
  settingsSaving = false;
  settingsRenderedJSON = JSON.stringify(state.settings || null);
  const s = state.settings || {};
  const stateKey = s.is_open ? 'open' : s.is_on_call ? 'on_call' : 'closed';
  const homeDeliveryEnabled = s.delivery_home_enabled !== false;

  const stateOption = (key, ic, title, desc) => `<label class="state-option">
      <input type="radio" name="store_state" value="${key}"${stateKey === key ? ' checked' : ''}>
      <span class="state-option-box">
        <span class="state-ic is-${key}">${icon(ic, 18)}</span>
        <span class="state-option-text"><strong>${title}</strong><small>${desc}</small></span>
        <span class="state-check" aria-hidden="true">${icon('check', 12)}</span>
      </span>
    </label>`;

  const feeField = (id, label, value, hint) => `<div class="field">
      <label for="${id}">${label}</label>
      <div class="input-suffix">
        <input id="${id}" name="${id}" class="input" type="number" inputmode="numeric" min="0" step="10" value="${escapeHtml(value ?? '')}">
        <span>د.ج</span>
      </div>
      <p class="field-hint">${hint}</p>
    </div>`;

  const payToggle = (id, name, checked, title, desc, tag = '') => `<label class="pay-toggle">
      <input type="checkbox" id="${id}" name="${name}"${checked ? ' checked' : ''}>
      <span class="toggle-track" aria-hidden="true"></span>
      <span class="pay-copy">
        <strong>${title}${tag ? ` <span class="pay-primary-tag">${tag}</span>` : ''}</strong>
        <small>${desc}</small>
      </span>
    </label>`;

  const mobilePhone = normalizePhoneLocal(s.phone || PHARMACY.mobile || '0559784153');
  const pharmacyStaticHtml = `
    <section class="panel pharmacy-static" aria-label="معطيات الصيدلية الثابتة">
      <div class="panel-head">
        <div class="sp-head"><span class="sp-ic">${icon('store', 18)}</span><h3>معطيات الصيدلية</h3></div>
        <a class="btn btn-outline btn-sm" href="${escapeHtml(PHARMACY.mapsUrl)}" target="_blank" rel="noopener">${icon('map-pin', 15)}<span>عرض الموقع على خرائط Google</span></a>
      </div>
      <div class="panel-body">
        <div class="pharmacy-info-grid">
          <div class="pharmacy-info-item">
            <span class="pharmacy-info-ic">${icon('map-pin', 17)}</span>
            <div><small>العنوان</small><strong>${escapeHtml(PHARMACY.addressAr)}</strong></div>
          </div>
          <div class="pharmacy-info-item">
            <span class="pharmacy-info-ic">${icon('phone', 17)}</span>
            <div><small>الهاتف الثابت</small><a href="tel:+${escapeHtml(phoneToIntl(PHARMACY.landline))}" dir="ltr">${escapeHtml(PHARMACY.landline)}</a></div>
          </div>
          <div class="pharmacy-info-item">
            <span class="pharmacy-info-ic">${icon('phone', 17)}</span>
            <div><small>الهاتف المحمول (يُعدَّل من «أرقام التواصل»)</small><a href="tel:+${escapeHtml(phoneToIntl(mobilePhone))}" dir="ltr">${escapeHtml(mobilePhone)}</a></div>
          </div>
          <div class="pharmacy-info-item">
            <span class="pharmacy-info-ic">${icon('shield', 17)}</span>
            <div><small>التغطية الاجتماعية</small><strong>متعاقدة مع صندوق الضمان الاجتماعي CNAS و CASNOS</strong></div>
          </div>
        </div>
        <p class="fee-note">${icon('info', 15)}<span>هذه المعطيات ثابتة في <code>config.js</code> (العنوان، الهاتف الثابت، التغطية الاجتماعية، رابط الخريطة) وتظهر في واجهة المتجر، صفحة الدخول ووصولات الطلبات.</span></p>
      </div>
    </section>`;

  const html = `
    <div class="view-head">
      <div>
        <h2>إعدادات المتجر</h2>
        <p>تحكّموا في حالة الصيدلية، أوقات العمل، أرقام التواصل، تفعيل التوصيل إلى المنزل، رسوم التوصيل وطرق الدفع. تنعكس التغييرات فور حفظها على واجهة المتجر.</p>
      </div>
    </div>

    ${pharmacyStaticHtml}

    <form id="settingsForm" novalidate autocomplete="off">
      <div class="settings-two-col">
        <div style="display:flex;flex-direction:column;gap:16px;min-width:0">
          <section class="panel">
            <div class="panel-head">
              <div class="sp-head"><span class="sp-ic">${icon('store', 18)}</span><h3>حالة الصيدلية وأوقات العمل</h3></div>
              <span class="settings-updated">${icon('clock', 14)} آخر تحديث: ${escapeHtml(formatDate(s.updated_at))}</span>
            </div>
            <div class="panel-body">
              <div class="state-options" role="radiogroup" aria-label="حالة الصيدلية">
                ${stateOption('open', 'check-circle', 'مفتوح الآن', 'المتجر يستقبل الطلبات بشكل طبيعي.')}
                ${stateOption('on_call', 'clock', 'صيدلية مناوبة', 'خارج أوقات العمل؛ الزبائن يتواصلون عبر واتساب.')}
                ${stateOption('closed', 'lock', 'مغلق حاليًا', 'المتجر يعرض المنتجات دون استقبال طلبات جديدة.')}
              </div>
              <div class="hours-grid">
                <div class="field">
                  <label for="stHoursAr">أوقات العمل بالعربية</label>
                  <textarea id="stHoursAr" name="hours_ar" class="textarea" rows="3" maxlength="400" placeholder="السبت – الخميس: 08:00 – 22:00">${escapeHtml(s.hours_ar || '')}</textarea>
                </div>
                <div class="field">
                  <label for="stHoursFr">أوقات العمل بالفرنسية</label>
                  <textarea id="stHoursFr" name="hours_fr" class="textarea" rows="3" dir="ltr" maxlength="400" placeholder="Samedi – Jeudi : 08h00 – 22h00">${escapeHtml(s.hours_fr || '')}</textarea>
                </div>
                <div class="field">
                  <label for="stNoteAr">ملاحظة فترة المناوبة بالعربية <span class="opt">تظهر عند اختيار «صيدلية مناوبة»</span></label>
                  <textarea id="stNoteAr" name="on_call_note_ar" class="textarea" rows="2" style="min-height:78px" maxlength="300" placeholder="خارج أوقات العمل، تواصلوا معنا عبر واتساب لمعرفة الصيدلية المناوبة.">${escapeHtml(s.on_call_note_ar || '')}</textarea>
                </div>
                <div class="field">
                  <label for="stNoteFr">ملاحظة فترة المناوبة بالفرنسية <span class="opt">اختياري</span></label>
                  <textarea id="stNoteFr" name="on_call_note_fr" class="textarea" rows="2" dir="ltr" style="min-height:78px" maxlength="300" placeholder="En dehors des heures d'ouverture, contactez-nous sur WhatsApp…">${escapeHtml(s.on_call_note_fr || '')}</textarea>
                </div>
              </div>
            </div>
          </section>

          <section class="panel">
            <div class="panel-head">
              <div class="sp-head"><span class="sp-ic">${icon('phone', 18)}</span><h3>أرقام التواصل</h3></div>
            </div>
            <div class="panel-body">
              <div class="form-grid">
                <div class="field">
                  <label for="stPhone">هاتف الصيدلية</label>
                  <input id="stPhone" name="phone" class="input" type="tel" dir="ltr" inputmode="tel" maxlength="20" placeholder="0559784153" value="${escapeHtml(s.phone || '')}">
                  <p class="field-hint">الرقم المحلي الظاهر للزبائن (يبدأ بـ 05 أو 06 أو 07).</p>
                </div>
                <div class="field">
                  <label for="stWhatsapp">رقم واتساب (صيغة دولية)</label>
                  <input id="stWhatsapp" name="whatsapp" class="input" type="tel" dir="ltr" inputmode="tel" maxlength="20" placeholder="213559784153" value="${escapeHtml(s.whatsapp || '')}">
                  <p class="field-hint">يُستخدم لزر واتساب «تحقق من التوفر / تواصل مع الصيدلي». الصيغة: 213 ثم الرقم دون الصفر.</p>
                </div>
              </div>
            </div>
          </section>
        </div>

        <div style="display:flex;flex-direction:column;gap:16px;min-width:0">
          <section class="panel">
            <div class="panel-head">
              <div class="sp-head"><span class="sp-ic">${icon('truck', 18)}</span><h3>رسوم التوصيل</h3></div>
              <span class="settings-updated">${icon('map-pin', 14)} ولاية غرداية رمز 47</span>
            </div>
            <div class="panel-body">
              <div class="pay-list home-toggle-list">
                ${payToggle('stHomeDelivery', 'delivery_home_enabled', homeDeliveryEnabled, 'خدمة التوصيل إلى المنزل', 'عند التعطيل يبقى الاستلام المجاني من الصيدلية متاحًا، وتُخفى خيارات التوصيل والعناوين من المتجر ونموذج الطلب.', `<span class="pay-primary-tag${homeDeliveryEnabled ? '' : ' is-off'}" id="stHomeDeliveryTag">${homeDeliveryEnabled ? 'مفعّلة' : 'معطّلة'}</span>`)}
              </div>
              <div class="fee-grid">
                ${feeField('stFeePickup', 'الاستلام من الصيدلية', s.delivery_fee_pickup, 'غالبًا 0 د.ج (مجاني).')}
                ${feeField('stFeeLocal', 'التوصيل المحلي – غرداية', s.delivery_fee_local, 'لطلبات ولاية غرداية.')}
                ${feeField('stFeeWilaya', 'التوصيل لباقي الولايات', s.delivery_fee_wilaya, 'لباقي الولايات الـ 57.')}
              </div>
              <p class="fee-note">${icon('info', 15)}<span>تُطبَّق رسوم التوصيل المحلي على طلبات ولاية غرداية (رمز 47)، ورسوم باقي الولايات على الولايات الأخرى. الاستلام من الصيدلية مجاني دائمًا. عند تعطيل خدمة التوصيل إلى المنزل تبقى الرسوم محفوظة لاستعادتها عند إعادة التفعيل. لا تُفرض أي رسوم على الأدوية الموصوفة لأنها لا تُباع عبر الموقع.</span></p>
            </div>
          </section>

          <section class="panel">
            <div class="panel-head">
              <div class="sp-head"><span class="sp-ic">${icon('banknote', 18)}</span><h3>طرق الدفع</h3></div>
              <span class="settings-updated">${icon('shield', 14)} COD أساسي دائمًا</span>
            </div>
            <div class="panel-body">
              <div class="pay-list">
                ${payToggle('payCod', 'payment_cod', s.payment_cod !== false, 'الدفع عند الاستلام (COD)', 'يدفع الزبون نقدًا عند استلام الطلب من الصيدلية أو عند التوصيل.', 'الأساسي')}
                ${payToggle('payBaridimob', 'payment_baridimob', Boolean(s.payment_baridimob), 'BaridiMob', 'تحويل عبر تطبيق بريدي موب بعد تأكيد الطلب.')}
                ${payToggle('payCib', 'payment_cib', Boolean(s.payment_cib), 'بطاقة CIB', 'دفع إلكتروني ببطاقة CIB (يتطلب تفعيل الخدمة لدى البنك).')}
                ${payToggle('payCcp', 'payment_ccp', Boolean(s.payment_ccp), 'حساب CCP', 'تحويل بريدي إلى الحساب البريدي الجاري للصيدلية.')}
              </div>
              <div class="pay-details">
                <div class="field">
                  <label for="stPayDetailsAr">تفاصيل الدفع للزبون بالعربية <span class="opt">تظهر عند تفعيل دفع غير COD</span></label>
                  <textarea id="stPayDetailsAr" name="payment_details_ar" class="textarea" rows="3" maxlength="600" placeholder="بعد تأكيد الطلب، يتم تزويدكم بمعلومات الحساب البريدي/البنكي عبر واتساب…">${escapeHtml(s.payment_details_ar || '')}</textarea>
                </div>
                <div class="field">
                  <label for="stPayDetailsFr">تفاصيل الدفع للزبون بالفرنسية <span class="opt">اختياري</span></label>
                  <textarea id="stPayDetailsFr" name="payment_details_fr" class="textarea" rows="3" dir="ltr" maxlength="600" placeholder="Après confirmation de la commande, les coordonnées du compte vous sont communiquées sur WhatsApp…">${escapeHtml(s.payment_details_fr || '')}</textarea>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>

      <div class="settings-error" id="settingsError" role="alert">${icon('alert-circle', 18)}<span id="settingsErrorText"></span></div>

      <div class="settings-savebar">
        <div class="savebar-info" id="savebarInfo">${icon('check-circle', 16)}<span id="savebarText">جميع التغييرات محفوظة.</span></div>
        <div class="savebar-actions">
          <button type="button" class="btn btn-outline" id="settingsDiscardBtn" data-action="settings-discard" disabled>${icon('refresh', 15)}<span>تجاهل التغييرات</span></button>
          <button type="submit" class="btn btn-primary" id="settingsSaveBtn" disabled>
            <span class="btn-label">حفظ الإعدادات</span><span class="spinner" hidden aria-hidden="true"></span>
          </button>
        </div>
      </div>
    </form>

    ${isDemo ? `
    <section class="panel danger-panel">
      <div>
        <h3>إعادة تعيين البيانات التجريبية</h3>
        <p>يحذف كل التغييرات المحلية في هذا المتصفح (الطلبات، الاستفسارات، المنتجات، الإعدادات) ويعيد بيانات العرض الأصلية. لا يمكن التراجع عن هذا الإجراء.</p>
      </div>
      <button type="button" class="btn btn-danger" data-action="reset-demo">${icon('refresh', 16)}<span>إعادة تعيين البيانات</span></button>
    </section>` : ''}`;

  root.innerHTML = html;
  updateSavebar();
}

function collectSettingsForm() {
  const group = el('settingsForm');
  if (!group) return null;
  const val = (id) => String(el(id)?.value ?? '').trim();
  const num = (id) => {
    const text = val(id).replace(',', '.');
    return text === '' ? NaN : Number(text);
  };
  return {
    storeState: group.querySelector('input[name="store_state"]:checked')?.value || 'closed',
    phone: val('stPhone'),
    whatsappRaw: val('stWhatsapp'),
    hours_ar: val('stHoursAr'),
    hours_fr: val('stHoursFr'),
    on_call_note_ar: val('stNoteAr'),
    on_call_note_fr: val('stNoteFr'),
    feePickup: num('stFeePickup'),
    feeLocal: num('stFeeLocal'),
    feeWilaya: num('stFeeWilaya'),
    delivery_home_enabled: Boolean(el('stHomeDelivery')?.checked),
    payment_cod: Boolean(el('payCod')?.checked),
    payment_baridimob: Boolean(el('payBaridimob')?.checked),
    payment_cib: Boolean(el('payCib')?.checked),
    payment_ccp: Boolean(el('payCcp')?.checked),
    payment_details_ar: val('stPayDetailsAr'),
    payment_details_fr: val('stPayDetailsFr'),
  };
}

function validateSettingsForm() {
  const v = collectSettingsForm();
  if (!v) return { errors: [], patch: null };
  const errors = [];
  const add = (fields, message) => errors.push({ fields, message });
  const wa = formatWhatsapp(v.whatsappRaw);
  const feeOk = (n) => Number.isInteger(n) && n >= 0 && n <= 200000;
  const nonePayment = !v.payment_cod && !v.payment_baridimob && !v.payment_cib && !v.payment_ccp;
  const nonCod = v.payment_baridimob || v.payment_cib || v.payment_ccp;

  if (!isValidDzPhone(v.phone)) add(['stPhone'], 'رقم الهاتف غير صحيح. أدخلوا رقمًا جزائريًا صالحًا مثل 0559784153.');
  if (!/^213[567]\d{8}$/.test(wa)) add(['stWhatsapp'], 'رقم واتساب غير صحيح. الصيغة المتوقعة: 213559784153 (رمز الجزائر 213 ثم الرقم دون الصفر).');
  if (!v.hours_ar) add(['stHoursAr'], 'أدخلوا أوقات العمل بالعربية.');
  if (!v.hours_fr) add(['stHoursFr'], 'أدخلوا أوقات العمل بالفرنسية.');
  const badFees = [];
  if (!feeOk(v.feePickup)) badFees.push('stFeePickup');
  if (!feeOk(v.feeLocal)) badFees.push('stFeeLocal');
  if (!feeOk(v.feeWilaya)) badFees.push('stFeeWilaya');
  if (badFees.length) add(badFees, 'رسوم التوصيل يجب أن تكون أعدادًا صحيحة أكبر من أو تساوي صفر (0 د.ج للاستلام المجاني).');
  if (nonePayment) add(['payCod', 'payBaridimob', 'payCib', 'payCcp'], 'فعّلوا طريقة دفع واحدة على الأقل (الدفع عند الاستلام موصى به).');
  if (nonCod && !v.payment_details_ar) add(['stPayDetailsAr'], 'أضيفوا تفاصيل الدفع بالعربية للزبون عند تفعيل دفع إلكتروني أو تحويل بريدي.');

  return {
    errors,
    patch: {
      phone: normalizePhoneLocal(v.phone),
      whatsapp: wa,
      is_open: v.storeState === 'open',
      is_on_call: v.storeState === 'on_call',
      hours_ar: v.hours_ar,
      hours_fr: v.hours_fr,
      on_call_note_ar: v.on_call_note_ar,
      on_call_note_fr: v.on_call_note_fr,
      delivery_fee_pickup: v.feePickup,
      delivery_fee_local: v.feeLocal,
      delivery_fee_wilaya: v.feeWilaya,
      delivery_home_enabled: v.delivery_home_enabled,
      payment_cod: v.payment_cod,
      payment_baridimob: v.payment_baridimob,
      payment_cib: v.payment_cib,
      payment_ccp: v.payment_ccp,
      payment_details_ar: v.payment_details_ar,
      payment_details_fr: v.payment_details_fr,
    },
  };
}

async function handleSettingsSubmit(event) {
  event.preventDefault();
  if (settingsSaving) return;
  hideSettingsError();
  for (const node of $$('#settingsForm .is-invalid')) node.classList.remove('is-invalid');
  const { errors, patch } = validateSettingsForm();
  if (errors.length) {
    for (const error of errors) for (const field of error.fields) el(field)?.classList.add('is-invalid');
    showSettingsError(errors.map((e) => e.message).join(' '));
    const first = el(errors[0].fields[0]);
    if (first && first.offsetParent !== null) first.focus({ preventScroll: true });
    return;
  }
  settingsSaving = true;
  updateSavebar();
  try {
    const saved = await backend.updateSettings(patch);
    settingsEpoch += 1;
    state.settings = { ...(state.settings || {}), ...(saved || patch) };
    notifyStorefrontSettingsUpdated();
    showToast('تم حفظ إعدادات المتجر بنجاح', 'success', 'check-circle');
    renderSettings();
    renderChrome();
    if (state.view === 'overview') renderOverview();
  } catch (err) {
    console.warn('[admin] settings save failed', err);
    settingsSaving = false;
    updateSavebar();
    showSettingsError(mapActionError(err, 'تعذّر حفظ الإعدادات. حاولوا مرة أخرى.'));
    showToast('تعذّر حفظ الإعدادات', 'error');
  }
}

function discardSettings() {
  if (settingsSaving) return;
  const hadChanges = settingsDirty;
  settingsDirty = false;
  renderSettings();
  if (hadChanges) showToast('تم تجاهل التغييرات غير المحفوظة', 'info', 'refresh');
}

function askResetDemo() {
  if (!isDemo) return;
  openConfirm({
    title: 'إعادة تعيين البيانات التجريبية؟',
    message: 'سيتم حذف جميع التغييرات المحلية (الطلبات، الاستفسارات، المنتجات، الإعدادات) واستعادة بيانات العرض الأصلية. لا يمكن التراجع عن هذا الإجراء.',
    confirmLabel: 'نعم، إعادة التعيين',
    cancelLabel: 'إلغاء',
    tone: 'red',
    iconName: 'refresh',
    onConfirm: async () => {
      await backend.resetDemoData();
      notifyStorefrontSettingsUpdated();
      settingsDirty = false;
      settingsSaving = false;
      state.loaded = false;
      state.loadError = null;
      await refreshData({ silent: false });
      showToast('تمت إعادة تعيين البيانات التجريبية', 'success', 'check-circle');
    },
  });
}

// ---------------------------------------------------------------------------
// Event wiring (all delegated from the document + a few static controls)
// ---------------------------------------------------------------------------
function bindEvents() {
  // --- Login view ---------------------------------------------------------
  el('loginForm')?.addEventListener('submit', handleLoginSubmit);

  el('fillDemoBtn')?.addEventListener('click', () => {
    const email = el('loginEmail');
    const phone = el('loginPhone');
    const password = el('loginPassword');
    const admin = getAdminIdentity();
    if (email) email.value = DEMO_ADMIN.email;
    if (phone) phone.value = admin.phone;
    if (password) password.value = DEMO_ADMIN.password;
    setLoginError('');
    el('loginSubmit')?.focus({ preventScroll: true });
  });

  el('togglePassword')?.addEventListener('click', () => {
    const input = el('loginPassword');
    const btn = el('togglePassword');
    if (!input || !btn) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.setAttribute('aria-pressed', show ? 'true' : 'false');
    btn.setAttribute('aria-label', show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور');
    btn.classList.toggle('is-active', show);
    input.focus({ preventScroll: true });
    try { input.setSelectionRange(input.value.length, input.value.length); } catch { /* ignore */ }
  });

  // --- App shell controls -------------------------------------------------
  el('logoutBtn')?.addEventListener('click', handleLogout);
  el('refreshBtn')?.addEventListener('click', manualRefresh);
  el('menuBtn')?.addEventListener('click', openSidebar);
  el('sidebarClose')?.addEventListener('click', closeSidebar);
  el('sidebarBackdrop')?.addEventListener('click', closeSidebar);
  el('addProductBtn')?.addEventListener('click', () => openProductModal(null));

  el('sidebarStatusEdit')?.addEventListener('click', () => {
    const wasSettings = state.view === 'settings';
    requestSwitchView('settings');
    if (wasSettings) {
      const options = el('settingsRoot')?.querySelector('.state-options');
      options?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });

  // --- Sidebar navigation -------------------------------------------------
  for (const btn of $$('.nav-item[data-view]')) {
    btn.addEventListener('click', (event) => {
      event.preventDefault();
      requestSwitchView(btn.dataset.view);
    });
  }

  // --- Search inputs: clear buttons --------------------------------------
  const clearSearch = (key, inputId) => {
    ui[key].q = '';
    const input = el(inputId);
    if (input) {
      input.value = '';
      input.focus({ preventScroll: true });
    }
    if (state.authorized) renderCurrentView();
  };
  el('orderSearchClear')?.addEventListener('click', () => clearSearch('orders', 'orderSearch'));
  el('productSearchClear')?.addEventListener('click', () => clearSearch('products', 'productSearch'));
  el('inquirySearchClear')?.addEventListener('click', () => clearSearch('inquiries', 'inquirySearch'));

  // --- Modal root: backdrop / close buttons -------------------------------
  el('adminModalRoot')?.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (confirmBusy) return;
    if (target.closest('[data-modal-close]') || target.matches('[data-modal-backdrop]')) {
      closeModal();
    }
  });

  // --- Global delegated events -------------------------------------------
  document.addEventListener('click', handleDocumentClick);
  document.addEventListener('submit', handleDocumentSubmit);
  document.addEventListener('change', handleDocumentChange);
  document.addEventListener('input', handleDocumentInput);
  document.addEventListener('keydown', handleDocumentKeydown);
  window.addEventListener('hashchange', handleHashChange);
}

function handleDocumentClick(event) {
  const origin = event.target instanceof Element ? event.target : null;
  if (!origin) return;

  // Text fields & buttons inside the inquiry modal (no data-action).
  if (origin.closest('#imSaveBtn')) {
    event.preventDefault();
    handleInquirySave();
    return;
  }
  if (origin.closest('#imWaBtn')) {
    event.preventDefault();
    handleInquiryWa();
    return;
  }

  const trigger = origin.closest('[data-action]');
  if (!trigger) return;
  const action = trigger.dataset.action;
  const id = trigger.dataset.id || '';

  switch (action) {
    case 'goto-view': {
      const view = trigger.dataset.view;
      const preset = trigger.dataset.preset || '';
      if (!VIEWS.includes(view)) return;
      if (preset) applyPreset(view, preset);
      closeSidebar();
      if (view === state.view) renderCurrentView();
      else requestSwitchView(view);
      break;
    }
    case 'retry-load':
      retryLoad();
      break;
    case 'confirm-ok':
      runConfirm();
      break;
    case 'open-order':
      openOrderModal(id);
      break;
    case 'print-order':
      printOrder(id);
      break;
    case 'add-product':
      openProductModal(null);
      break;
    case 'edit-product':
      openProductModal(id);
      break;
    case 'delete-product':
      askDeleteProduct(id);
      break;
    case 'product-image-reset':
      resetProductImage();
      break;
    case 'product-ai-generate':
      handleAiGenerate();
      break;
    case 'product-ai-settings':
      toggleAiPanel();
      break;
    case 'product-ai-save':
      saveAiConfigFromPanel();
      break;
    case 'product-ai-clear':
      clearAiConfigFromPanel();
      break;
    case 'open-inquiry':
      openInquiryModal(id);
      break;
    case 'reply-template':
      applyReplyTemplate(trigger.dataset.template);
      break;
    case 'retry-attachment': {
      const inquiry = currentInquiry();
      if (inquiry) loadInquiryAttachment(inquiry);
      break;
    }
    case 'reset-demo':
      askResetDemo();
      break;
    case 'settings-discard':
      discardSettings();
      break;
    case 'order-filter':
      if (trigger.dataset.status === 'all' || ORDER_STATUS[trigger.dataset.status]) {
        ui.orders.status = trigger.dataset.status;
        if (state.authorized) renderOrders();
      }
      break;
    case 'product-filter':
      if (trigger.dataset.status === 'all' || PRODUCT_FILTERS.some((f) => f.key === trigger.dataset.status)) {
        ui.products.status = trigger.dataset.status;
        if (state.authorized) renderProducts();
      }
      break;
    case 'inquiry-filter':
      if (trigger.dataset.status === 'all' || INQUIRY_STATUS[trigger.dataset.status]) {
        ui.inquiries.status = trigger.dataset.status;
        if (state.authorized) renderInquiries();
      }
      break;
    case 'clear-order-filters':
      ui.orders.status = 'all';
      ui.orders.q = '';
      if (el('orderSearch')) el('orderSearch').value = '';
      if (state.authorized) renderOrders();
      break;
    case 'clear-product-filters':
      ui.products.status = 'all';
      ui.products.category = 'all';
      ui.products.q = '';
      if (el('productSearch')) el('productSearch').value = '';
      if (state.authorized) renderProducts();
      break;
    case 'clear-inquiry-filters':
      ui.inquiries.status = 'all';
      ui.inquiries.q = '';
      if (el('inquirySearch')) el('inquirySearch').value = '';
      if (state.authorized) renderInquiries();
      break;
    default:
      break;
  }
}

function handleDocumentSubmit(event) {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  if (form.id === 'productForm') handleProductSubmit(event);
  else if (form.id === 'settingsForm') handleSettingsSubmit(event);
}

function handleDocumentChange(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;

  if (target.matches('select[data-order-status]')) {
    changeOrderStatus(target.dataset.id, target.value, target);
    return;
  }
  if (target.matches('input[data-toggle-product]')) {
    toggleProductActive(target.dataset.id, target);
    return;
  }
  if (target.id === 'pfImageFile') {
    const file = target.files && target.files[0];
    if (file) handleProductImageFile(file);
    return;
  }
  if (target.id === 'pfImageUrl') {
    handleProductImageUrlInput(target.value);
    return;
  }
  if (target.id === 'pfAiProvider') {
    onAiProviderChange();
    return;
  }
  if (target.id === 'productCatFilter') {
    ui.products.category = target.value || 'all';
    if (state.authorized) renderProducts();
    return;
  }
  if (target.id === 'pfNew') {
    if (!target.checked) {
      ['pfBadgeAr', 'pfBadgeFr'].forEach((id) => {
        const input = el(id);
        if (input && isNewBadgeWord(input.value)) input.value = '';
      });
    }
    return;
  }
  if (target.id === 'stHomeDelivery') {
    const tag = el('stHomeDeliveryTag');
    if (tag) {
      tag.textContent = target.checked ? 'مفعّلة' : 'معطّلة';
      tag.classList.toggle('is-off', !target.checked);
    }
    markSettingsDirty(target);
    return;
  }
  if (target.closest('#settingsForm')) {
    markSettingsDirty(target);
    return;
  }
  if (target.closest('#productForm')) {
    target.classList.remove('is-invalid');
  }
}

function handleDocumentInput(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;

  if (target.id === 'orderSearch') {
    ui.orders.q = target.value;
    if (state.authorized) renderOrders();
    return;
  }
  if (target.id === 'productSearch') {
    ui.products.q = target.value;
    if (state.authorized) renderProducts();
    return;
  }
  if (target.id === 'inquirySearch') {
    ui.inquiries.q = target.value;
    if (state.authorized) renderInquiries();
    return;
  }
  if (target.closest('#settingsForm')) {
    // `imReply` / `imNote` live outside this form; only real settings fields mark the form dirty.
    if (target.matches('input, select, textarea')) markSettingsDirty(target);
    return;
  }
  if (target.closest('#productForm')) {
    if (target.id === 'pfPrice' || target.id === 'pfOldPrice' || target.id === 'pfDiscount') {
      handleDiscountInput(target.id);
    }
    target.classList.remove('is-invalid');
  }
}

function handleDocumentKeydown(event) {
  const target = event.target;
  if (event.key === 'Enter' && target instanceof HTMLElement && target.matches('#pfAiPanel input')) {
    event.preventDefault();
    saveAiConfigFromPanel();
    return;
  }
  if (event.key !== 'Escape' && event.key !== 'Esc') return;

  const modalOpen = Boolean(el('adminModalRoot')?.firstElementChild);
  if (modalOpen) {
    if (confirmBusy || productSaving || productAiBusy) return;
    event.preventDefault();
    closeModal();
    return;
  }

  if (el('adminApp')?.classList.contains('is-sidebar-open')) {
    event.preventDefault();
    closeSidebar();
    el('menuBtn')?.focus({ preventScroll: true });
  }
}

function handleHashChange() {
  if (!state.authorized) return;
  const view = (location.hash || '').replace(/^#\/?/, '');
  if (!VIEWS.includes(view) || view === state.view) return;
  requestSwitchView(view, { updateHash: false, fromHash: true });
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
boot().catch((err) => {
  console.error('[admin] boot failed', err);
  setupModeUI();
  showLogin();
  showSetupProblem(mapActionError(err, 'تعذّر تشغيل لوحة التحكم. تحققوا من إعدادات الاتصال ثم أعيدوا تحميل الصفحة.'));
});
