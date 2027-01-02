// Storefront controller for صيدلية عبد العزيز إبراهيم – حي إيدر، بني يزقن، بنورة، غرداية
// Works against the Supabase backend in production and the local Demo backend out of the box.
import {
  $, $$, escapeHtml, normalizeText, normalizePhoneLocal, isValidDzPhone, phoneToIntl,
  waLink, consultLink, formatDZD, formatNumber, formatDate, generateRef, productImage, localized,
  debounce, formatFileSize,
} from './utils.js';
import { icon, CATEGORY_ICONS } from './icons.js';
import { t, getLang, setLang, initI18n } from './i18n.js';
import { backend, initBackend } from './backend.js';
import { SEED } from './seed.js';
import { initPWA, initHeaderOffset } from './pwa.js';
import {
  USER_SESSION_KEY, clearUserSession, getAdminIdentity, getPharmacyInfo, getUserSession,
  isAdminUserSession, normalizeEmail,
} from './account.js';

const CART_KEY = 'pharm_abdelaziz_cart_v1';
const CACHE_KEY = 'pharm_abdelaziz_catalog_cache_v1';
// Same-browser instant sync with the admin dashboard (posted right after a successful settings save).
const SETTINGS_SYNC_CHANNEL = 'pharm_abdelaziz_settings_sync_v1';
// Low-frequency fallback poll so a missed Realtime event still reaches the open storefront.
const SETTINGS_POLL_MS = 30000;
const MAX_QTY = 20;
const ALLOWED_ATTACHMENT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

// Special storefront catalog modes (PROMO / Nouveautés) — virtual categories, no schema change.
const PROMO_CAT = 'promo';
const NEW_CAT = 'new';
const NEW_PRODUCT_TAG = 'new';
const NEW_WORD_TOKENS = ['new', 'nouveau', 'nouveaute', 'nouveautes', 'جديد'];
const SPECIAL_MODES = {
  [PROMO_CAT]: {
    hash: '#promo',
    icon: 'tag',
    label: 'nav.promo',
    title: 'promo.title',
    desc: 'promo.desc',
    cardDesc: 'promo.cardDesc',
    emptyTitle: 'promo.emptyTitle',
    emptyDesc: 'promo.emptyDesc',
  },
  [NEW_CAT]: {
    hash: '#nouveautes',
    icon: 'sparkles',
    label: 'nav.new',
    title: 'new.title',
    desc: 'new.desc',
    cardDesc: 'new.cardDesc',
    emptyTitle: 'new.emptyTitle',
    emptyDesc: 'new.emptyDesc',
  },
};

const state = {
  settings: null,
  categories: [],
  products: [],
  cart: [],
  cat: 'all',
  search: '',
  sort: 'featured',
};

let inquiryFile = null;
let inquirySubmitting = false;
let suggestIndex = -1;
let currentModal = null;
let modalReturnFocus = null;
let cartReturnFocus = null;
let menuReturnFocus = null;
let accountAdminVerified = false;
let settingsSyncChannel = null;
let settingsPollTimer = null;
let settingsRefreshSeq = 0;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
const el = (id) => document.getElementById(id);
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const scrollBehavior = () => (reducedMotion() ? 'auto' : 'smooth');

function fold(value) {
  return normalizeText(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function showToast(message, type = '', iconName = 'check-circle') {
  const root = el('toastRoot');
  if (!root) return;
  const node = document.createElement('div');
  node.className = `toast${type === 'error' ? ' is-error' : ''}`;
  node.setAttribute('role', type === 'error' ? 'alert' : 'status');
  node.innerHTML = `${icon(type === 'error' ? 'alert-circle' : iconName, 16)}<span>${escapeHtml(message)}</span>`;
  root.appendChild(node);
  while (root.children.length > 3) root.firstElementChild.remove();
  setTimeout(() => {
    node.classList.add('is-out');
    setTimeout(() => node.remove(), 280);
  }, 3000);
}

async function copyText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through to legacy */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Data loading, cache & normalization
// ---------------------------------------------------------------------------
function normalizeCategories(list) {
  return (Array.isArray(list) ? list : [])
    .filter((c) => c && c.is_active !== false)
    .slice()
    .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));
}

function normalizeProducts(list) {
  return (Array.isArray(list) ? list : [])
    .filter((p) => p && p.is_active !== false)
    .slice()
    .sort((a, b) => (Number(a.sort_order) || 99) - (Number(b.sort_order) || 99));
}

function fallbackData() {
  return {
    settings: { ...SEED.settings },
    categories: normalizeCategories(SEED.categories),
    products: normalizeProducts(SEED.products),
  };
}

function writeCache() {
  if (!state.settings) return;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({
      v: 1,
      cachedAt: Date.now(),
      settings: state.settings,
      categories: state.categories,
      products: state.products,
    }));
  } catch { /* storage may be full or disabled */ }
}

function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.v !== 1 || !parsed.settings || !Array.isArray(parsed.products) || !Array.isArray(parsed.categories)) return null;
    return {
      settings: parsed.settings,
      categories: normalizeCategories(parsed.categories),
      products: normalizeProducts(parsed.products),
    };
  } catch {
    return null;
  }
}

function applyData(data) {
  state.settings = data.settings || { ...SEED.settings };
  state.categories = normalizeCategories(data.categories);
  state.products = normalizeProducts(data.products);
}

function renderCatalogUI() {
  syncCatalogHash();
  renderCategoryNav();
  renderCategoryCards();
  renderCatalog();
}

async function loadInitialData() {
  let data = null;
  try {
    const [settings, categories, products] = await Promise.all([
      backend.getSettings(),
      backend.getCategories(),
      backend.getProducts(),
    ]);
    data = { settings, categories, products };
    applyData(data);
    writeCache();
  } catch (err) {
    console.warn('[store] catalog load failed, falling back to cache/seed', err);
    data = readCache() || fallbackData();
    applyData(data);
  }
  const changed = reconcileCart(false);
  renderCatalogUI();
  renderCart();
  if (changed) writeCache();
  applySettingsUI();
}

async function refreshCatalog() {
  try {
    const [categories, products] = await Promise.all([backend.getCategories(), backend.getProducts()]);
    state.categories = normalizeCategories(categories);
    state.products = normalizeProducts(products);
    const changed = reconcileCart(true);
    writeCache();
    renderCatalogUI();
    if (changed) renderCart();
    syncProductModal();
    if (currentModal?.type === 'checkout' && el('checkoutForm')) {
      if (!getCartLines().length) {
        closeModal();
        showToast(t('cart.adjusted'), 'error');
      } else {
        updateCheckoutUI();
      }
    }
  } catch (err) {
    console.warn('[store] refreshCatalog failed', err);
  }
}

async function refreshSettings() {
  const seq = ++settingsRefreshSeq;
  try {
    const settings = await backend.getSettings();
    if (!settings || seq !== settingsRefreshSeq) return;
    state.settings = settings;
    writeCache();
    applySettingsUI();
    if (currentModal?.type === 'checkout' && el('checkoutForm')) syncCheckoutWithSettings();
    if (currentModal?.type === 'product') syncProductModal();
  } catch (err) {
    console.warn('[store] refreshSettings failed', err);
  }
}

// ---------------------------------------------------------------------------
// Settings-driven UI (header status, phone, WhatsApp, fees, payments, footer)
// ---------------------------------------------------------------------------
function getEnabledPayments(settings = state.settings) {
  const s = settings || {};
  const list = [];
  if (s.payment_cod !== false) list.push('cod');
  if (s.payment_baridimob) list.push('baridimob');
  if (s.payment_cib) list.push('cib');
  if (s.payment_ccp) list.push('ccp');
  return list;
}

function paymentLabel(method, short = false) {
  if (method === 'cod') return short ? t('checkout.payment.cod') : t('delivery.cod');
  return t(`checkout.payment.${method}`);
}

function paymentIcon(method) {
  return { cod: 'banknote', baridimob: 'smartphone', cib: 'credit-card', ccp: 'landmark' }[method] || 'banknote';
}

function currentStatus() {
  const s = state.settings || {};
  if (s.is_open) return { key: 'open', label: t('status.open'), sub: t('status.subOpen') };
  if (s.is_on_call) return { key: 'on_call', label: t('status.on_call'), sub: t('status.subOnCall') };
  return { key: 'closed', label: t('status.closed'), sub: t('status.subClosed') };
}

function updateWhatsAppLinks() {
  const href = consultLink(state.settings, getLang());
  ['headerWa', 'verifyWaBtn', 'faqWa', 'footerWa'].forEach((id) => {
    const node = el(id);
    if (node) {
      node.href = href;
      node.target = '_blank';
      node.rel = 'noopener';
    }
  });
}

function updatePhoneUI() {
  const local = normalizePhoneLocal(state.settings?.phone || SEED.settings.phone);
  const intl = phoneToIntl(local);
  const telHref = `tel:+${intl}`;
  ['verifyCallBtn', 'verifyPhoneLink', 'faqPhone', 'footerPhone', 'pharmacyMobile'].forEach((id) => {
    const node = el(id);
    if (node) node.href = telHref;
  });
  ['verifyPhoneLink', 'faqPhone', 'footerPhone', 'pharmacyMobile'].forEach((id) => {
    const node = el(id);
    if (node) node.textContent = local || '0559784153';
  });
}

// Static pharmacy facts from config.js: landline (additional fixed line, kept apart
// from the editable mobile number) and the Google Maps location links.
function applyPharmacyInfo() {
  const info = getPharmacyInfo();
  const landlineIntl = phoneToIntl(info.landline);
  ['verifyLandlineLink', 'faqLandline', 'pharmacyLandline', 'footerLandline'].forEach((id) => {
    const node = el(id);
    if (!node) return;
    node.href = `tel:+${landlineIntl}`;
    node.textContent = info.landline;
  });
  ['verifyMapLink', 'pickupMapLink', 'pharmacyMapLink', 'footerMapLink'].forEach((id) => {
    const node = el(id);
    if (node) {
      node.href = info.mapsUrl;
      node.target = '_blank';
      node.rel = 'noopener';
    }
  });
}

function updateFeesUI() {
  const lang = getLang();
  const s = state.settings || SEED.settings;
  const pickup = Number(s.delivery_fee_pickup) || 0;
  const local = Number(s.delivery_fee_local) || 0;
  const other = Number(s.delivery_fee_wilaya) || 0;
  const pickupEl = el('dynPickupFee');
  if (pickupEl) pickupEl.textContent = pickup <= 0 ? t('delivery.pickup.fee') : formatDZD(pickup, lang);
  if (el('dynLocalFee')) el('dynLocalFee').textContent = formatDZD(local, lang);
  if (el('dynOtherFee')) el('dynOtherFee').textContent = formatDZD(other, lang);
}

function renderDeliveryPayments() {
  const node = el('deliveryPayList');
  if (!node) return;
  const methods = getEnabledPayments();
  node.innerHTML = methods.map((m) => (
    `<span class="pay-pill ${m === 'cod' ? 'is-cod' : 'is-local'}">${icon(paymentIcon(m), 16)}<span>${escapeHtml(paymentLabel(m))}</span></span>`
  )).join('');
}

function updateFooterUI() {
  const lang = getLang();
  const s = state.settings || SEED.settings;
  if (el('footerAddress')) el('footerAddress').textContent = t('footer.address');
  if (el('footerHours')) el('footerHours').textContent = localized(s, 'hours', lang) || '';
  if (el('footerRights')) el('footerRights').textContent = t('footer.rights', { year: new Date().getFullYear() });
  if (el('footerLegal')) el('footerLegal').textContent = t('footer.legal');
}

function isHomeDeliveryEnabled(settings = state.settings || SEED.settings) {
  return settings?.delivery_home_enabled !== false;
}

function updateDeliveryUI() {
  const enabled = isHomeDeliveryEnabled();
  const topbarText = document.querySelector('.topbar-item [data-i18n="topbar.text"]');
  if (topbarText) topbarText.textContent = enabled ? t('topbar.text') : t('topbar.textPickup');
  el('deliveryGrid')?.classList.toggle('is-home-off', !enabled);
  el('featuresGrid')?.classList.toggle('is-home-off', !enabled);
  ['deliveryHomeCard', 'deliveryOtherCard', 'heroDeliveryFloat', 'heroTrustDelivery', 'featureDelivery', 'featureWilayas'].forEach((id) => {
    const node = el(id);
    if (node) node.hidden = !enabled;
  });
  const notice = el('deliveryHomeOffNotice');
  if (notice) notice.hidden = enabled;
  const desc = el('deliveryDesc');
  if (desc) desc.textContent = enabled ? t('delivery.desc') : t('delivery.descPickup');
}

function applySettingsUI() {
  const st = currentStatus();
  const pill = el('statusPill');
  if (pill) pill.dataset.state = st.key;
  if (el('statusLabel')) el('statusLabel').textContent = st.label;
  if (el('statusSub')) el('statusSub').textContent = st.sub;
  if (el('heroStatusLabel')) el('heroStatusLabel').textContent = st.label;
  if (el('heroStatusSub')) el('heroStatusSub').textContent = st.sub;
  updateWhatsAppLinks();
  updatePhoneUI();
  applyPharmacyInfo();
  updateFeesUI();
  renderDeliveryPayments();
  updateFooterUI();
  updateDeliveryUI();
}

// ---------------------------------------------------------------------------
// Categories & catalog rendering
// ---------------------------------------------------------------------------
function isPromoProduct(product) {
  const oldPrice = Number(product?.old_price);
  const price = Number(product?.price);
  return Number.isFinite(oldPrice) && Number.isFinite(price) && oldPrice > price;
}

function isNewWord(value) {
  const word = fold(value);
  if (!word) return false;
  return NEW_WORD_TOKENS.includes(word) || word.includes('nouveaut');
}

function isNewProduct(product) {
  if (!product) return false;
  const tags = Array.isArray(product.tags) ? product.tags : [];
  if (tags.some((tag) => fold(tag) === NEW_PRODUCT_TAG || isNewWord(tag))) return true;
  return isNewWord(product.badge_ar) || isNewWord(product.badge_fr);
}

function productInCategory(product, cat) {
  if (cat === PROMO_CAT) return isPromoProduct(product);
  if (cat === NEW_CAT) return isNewProduct(product);
  return cat === 'all' || product.category_id === cat;
}

function specialCatFromHash(hash = window.location.hash) {
  const value = String(hash || '').toLowerCase();
  if (value === '#promo') return PROMO_CAT;
  if (value === '#nouveautes' || value === '#new') return NEW_CAT;
  return null;
}

function syncCatalogHash() {
  const mode = SPECIAL_MODES[state.cat];
  const current = window.location.hash;
  try {
    if (mode) {
      if (current !== mode.hash) {
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${mode.hash}`);
      }
    } else if (current === '#promo' || current === '#nouveautes' || current === '#new') {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
  } catch { /* history may be unavailable in sandboxed contexts */ }
}

function displayBadges(product, lang) {
  const badges = [];
  const promo = isPromoProduct(product);
  const isNew = isNewProduct(product);
  const custom = localized(product, 'badge', lang);
  const customText = custom && !isNewWord(custom) ? custom : '';
  if (promo) badges.push({ cls: 'is-promo', text: customText || t('product.offer') });
  if (isNew) badges.push({ cls: 'is-new', text: t('product.new') });
  if (!promo && customText) badges.push({ cls: 'is-featured', text: customText });
  else if (!promo && !isNew && !customText && product.is_featured) badges.push({ cls: 'is-featured', text: t('product.featured') });
  return badges.map((b) => `<span class="p-badge ${b.cls}">${escapeHtml(b.text)}</span>`).join('');
}

function badgesHtml(product, lang) {
  const html = displayBadges(product, lang);
  return html ? `<div class="product-badges">${html}</div>` : '';
}

function renderCategoryNav() {
  const container = el('categoryNav');
  if (!container) return;
  const lang = getLang();
  const parts = [
    `<button type="button" class="cat-link ${state.cat === 'all' && !state.search ? 'is-active' : ''}" data-cat="all">${escapeHtml(t('nav.catalog'))}</button>`,
  ];
  Object.entries(SPECIAL_MODES).forEach(([mode, cfg]) => {
    const active = state.cat === mode && !state.search;
    parts.push(`<button type="button" class="cat-link cat-link-${mode} ${active ? 'is-active' : ''}" data-cat="${mode}">${icon(cfg.icon, 13)}${escapeHtml(t(cfg.label))}</button>`);
  });
  state.categories.forEach((c) => {
    parts.push(`<button type="button" class="cat-link ${state.cat === c.id ? 'is-active' : ''}" data-cat="${escapeHtml(c.id)}">${escapeHtml(localized(c, 'name', lang))}</button>`);
  });
  container.innerHTML = parts.join('');
}

function specialCategoryCardHtml(mode, lang) {
  const cfg = SPECIAL_MODES[mode];
  const items = state.products.filter((p) => productInCategory(p, mode));
  const thumbs = items.slice(0, 2).map((p) => (
    `<img class="category-thumb" src="${escapeHtml(productImage(p))}" alt="" loading="lazy" width="82" height="82">`
  )).join('');
  const active = state.cat === mode && !state.search;
  const arrow = lang === 'ar' ? 'arrow-left' : 'arrow-right';
  return `<article class="category-card is-special is-${mode} ${active ? 'is-active' : ''}" role="button" tabindex="0" data-cat="${mode}" aria-pressed="${active}">
    <span class="category-top">
      <span class="category-ic">${icon(cfg.icon, 21)}</span>
      <span class="category-count">${escapeHtml(t('categories.count', { count: formatNumber(items.length, lang) }))}</span>
    </span>
    <h3>${escapeHtml(t(cfg.title))}</h3>
    <p>${escapeHtml(t(cfg.cardDesc))}</p>
    <span class="category-thumbs">${thumbs || `<span class="category-empty-thumb">${icon(cfg.icon, 26)}</span>`}</span>
    <span class="category-cta">${escapeHtml(t('categories.browse'))}${icon(arrow, 15)}</span>
  </article>`;
}

function renderCategoryCards() {
  const container = el('categoryCards');
  if (!container) return;
  const lang = getLang();
  const specials = Object.keys(SPECIAL_MODES).map((mode) => specialCategoryCardHtml(mode, lang));
  const cards = state.categories.map((c) => {
    const items = state.products.filter((p) => p.category_id === c.id);
    const thumbs = items.slice(0, 2).map((p) => (
      `<img class="category-thumb" src="${escapeHtml(productImage(p))}" alt="" loading="lazy" width="82" height="82">`
    )).join('');
    const active = state.cat === c.id && !state.search;
    const arrow = lang === 'ar' ? 'arrow-left' : 'arrow-right';
    return `<article class="category-card ${active ? 'is-active' : ''}" role="button" tabindex="0" data-cat="${escapeHtml(c.id)}" aria-pressed="${active}">
      <span class="category-top">
        <span class="category-ic">${icon(c.icon || CATEGORY_ICONS[c.id] || 'package', 21)}</span>
        <span class="category-count">${escapeHtml(t('categories.count', { count: formatNumber(items.length, lang) }))}</span>
      </span>
      <h3>${escapeHtml(localized(c, 'name', lang))}</h3>
      <p>${escapeHtml(localized(c, 'desc', lang))}</p>
      <span class="category-thumbs">${thumbs || `<span class="category-empty-thumb">${icon('package', 26)}</span>`}</span>
      <span class="category-cta">${escapeHtml(t('categories.browse'))}${icon(arrow, 15)}</span>
    </article>`;
  });
  container.innerHTML = [...specials, ...cards].join('');
}

function searchHaystack(product) {
  const cat = state.categories.find((c) => c.id === product.category_id);
  return fold([
    product.name_ar, product.name_fr, product.short_desc_ar, product.short_desc_fr,
    product.description_ar, product.description_fr, product.brand, product.size,
    Array.isArray(product.tags) ? product.tags.join(' ') : '',
    product.usage_ar, product.usage_fr,
    cat ? `${cat.name_ar} ${cat.name_fr}` : '',
  ].filter(Boolean).join(' '));
}

function searchTokens(query) {
  return fold(query).split(/\s+/).map((s) => s.trim()).filter(Boolean);
}

function productMatches(product, tokens) {
  if (!tokens.length) return true;
  const hay = searchHaystack(product);
  return tokens.every((tok) => hay.includes(tok));
}

function getFilteredProducts() {
  const tokens = searchTokens(state.search);
  let list = state.products.filter((p) => productInCategory(p, state.cat) && productMatches(p, tokens));
  const lang = getLang();
  const byOrder = (a, b) => (Number(a.sort_order) || 99) - (Number(b.sort_order) || 99);
  list = list.slice();
  if (state.sort === 'priceAsc') list.sort((a, b) => (Number(a.price) - Number(b.price)) || byOrder(a, b));
  else if (state.sort === 'priceDesc') list.sort((a, b) => (Number(b.price) - Number(a.price)) || byOrder(a, b));
  else if (state.sort === 'name') {
    list.sort((a, b) => localized(a, 'name', lang).localeCompare(localized(b, 'name', lang), lang === 'ar' ? 'ar' : 'fr'));
  } else {
    list.sort((a, b) => (Number(Boolean(b.is_featured)) - Number(Boolean(a.is_featured))) || byOrder(a, b));
  }
  return list;
}

function renderProductCard(product, index) {
  const lang = getLang();
  const cat = state.categories.find((c) => c.id === product.category_id);
  const name = localized(product, 'name', lang);
  const desc = localized(product, 'short_desc', lang);
  const oldPrice = Number(product.old_price);
  const hasOld = Number.isFinite(oldPrice) && oldPrice > Number(product.price);
  const stock = Math.max(0, Math.floor(Number(product.stock) || 0));
  const out = stock <= 0;
  const delay = Math.min(index, 8) * 22;
  return `<article class="product-card ${out ? 'is-out' : ''}" data-product-card="${escapeHtml(product.id)}" style="animation-delay:${delay}ms">
    <div class="product-media" data-open-product="${escapeHtml(product.id)}" role="button" tabindex="0" aria-label="${escapeHtml(`${name} — ${t('product.details')}`)}">
      ${badgesHtml(product, lang)}
      <img src="${escapeHtml(productImage(product))}" alt="${escapeHtml(name)}" loading="lazy" width="360" height="360">
      ${out ? `<span class="product-unavailable">${escapeHtml(t('product.outOfStock'))}</span>` : ''}
    </div>
    <div class="product-body">
      <span class="product-cat">${escapeHtml(cat ? localized(cat, 'name', lang) : '')}</span>
      <h3 class="product-name" data-open-product="${escapeHtml(product.id)}">${escapeHtml(name)}</h3>
      <p class="product-desc">${escapeHtml(desc)}</p>
      <div class="product-price-row">
        <span class="product-price">
          <span class="price-current">${escapeHtml(formatDZD(product.price, lang))}</span>
          ${hasOld ? `<span class="price-old">${escapeHtml(formatDZD(oldPrice, lang))}</span>` : ''}
        </span>
        <span class="product-free">${escapeHtml(t('product.freeSale'))}</span>
      </div>
      ${out
    ? `<button type="button" class="product-add is-notify" data-notify="${escapeHtml(product.id)}">${icon('bell', 15)}<span>${escapeHtml(t('product.notify'))}</span></button>`
    : `<button type="button" class="product-add" data-add="${escapeHtml(product.id)}">${icon('plus', 15)}<span>${escapeHtml(t('product.add'))}</span></button>`}
    </div>
  </article>`;
}

function renderCatalog() {
  const lang = getLang();
  const grid = el('productGrid');
  const empty = el('catalogEmpty');
  const meta = el('catalogMeta');
  const heading = el('catalogHeading');
  const description = el('catalogDescription');
  if (!grid) return;
  const all = state.products;
  const list = getFilteredProducts();
  const category = state.categories.find((c) => c.id === state.cat);
  const special = SPECIAL_MODES[state.cat] || null;
  const activeSpecial = special && !state.search ? special : null;

  if (state.search) {
    if (heading) heading.textContent = t('catalog.resultsFor', { q: state.search });
    if (description) description.textContent = t('catalog.desc');
  } else if (special) {
    if (heading) heading.textContent = t(special.title);
    if (description) description.textContent = t(special.desc);
  } else if (category) {
    if (heading) heading.textContent = localized(category, 'name', lang);
    if (description) description.textContent = localized(category, 'desc', lang);
  } else {
    if (heading) heading.textContent = t('catalog.title');
    if (description) description.textContent = t('catalog.desc');
  }

  const emptyTitle = el('catalogEmptyTitle');
  const emptyDesc = el('catalogEmptyDesc');
  if (emptyTitle) emptyTitle.textContent = activeSpecial ? t(activeSpecial.emptyTitle) : t('catalog.emptyTitle');
  if (emptyDesc) emptyDesc.textContent = activeSpecial ? t(activeSpecial.emptyDesc) : t('catalog.emptyDesc');

  if (meta) {
    const parts = [
      `<span><strong>${escapeHtml(t('catalog.showing', { shown: formatNumber(list.length, lang), total: formatNumber(all.length, lang) }))}</strong></span>`,
    ];
    if (state.search) {
      parts.push(`<span class="meta-chip is-query">${icon('search', 13)}<span>${escapeHtml(state.search)}</span><button type="button" data-meta-clear="search" aria-label="${escapeHtml(t('catalog.clearSearch'))}">${icon('x', 11)}</button></span>`);
    }
    if (category) {
      parts.push(`<span class="meta-chip">${escapeHtml(localized(category, 'name', lang))}<button type="button" data-meta-clear="cat" aria-label="${escapeHtml(t('catalog.reset'))}">${icon('x', 11)}</button></span>`);
    } else if (special) {
      parts.push(`<span class="meta-chip is-special">${icon(special.icon, 12)}${escapeHtml(t(special.label))}<button type="button" data-meta-clear="cat" aria-label="${escapeHtml(t('catalog.reset'))}">${icon('x', 11)}</button></span>`);
    }
    if (state.search || state.cat !== 'all') {
      parts.push(`<span class="catalog-meta-spacer"></span><button type="button" class="meta-reset" data-meta-clear="all">${escapeHtml(t('catalog.reset'))}</button>`);
    }
    meta.innerHTML = parts.join('');
    meta.hidden = false;
  }

  grid.setAttribute('aria-busy', 'false');
  if (!list.length) {
    grid.innerHTML = '';
    grid.hidden = true;
    if (empty) empty.hidden = false;
    return;
  }
  if (empty) empty.hidden = true;
  grid.hidden = false;
  grid.innerHTML = list.map((p, i) => renderProductCard(p, i)).join('');
}

function scrollToCatalog() {
  el('catalog')?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
}

function resetFilters(scope = 'all') {
  if (scope === 'search') {
    state.search = '';
    if (el('searchInput')) el('searchInput').value = '';
    if (el('searchClear')) el('searchClear').hidden = true;
  } else if (scope === 'cat') {
    state.cat = 'all';
  } else {
    state.search = '';
    state.cat = 'all';
    if (el('searchInput')) el('searchInput').value = '';
    if (el('searchClear')) el('searchClear').hidden = true;
  }
  closeSuggest();
  renderCatalogUI();
  if (scope !== 'search') renderCart();
}

function applyCategory(catId) {
  state.cat = catId;
  state.search = '';
  if (el('searchInput')) el('searchInput').value = '';
  if (el('searchClear')) el('searchClear').hidden = true;
  closeSuggest();
  renderCatalogUI();
  scrollToCatalog();
}

// ---------------------------------------------------------------------------
// Instant search & suggestions
// ---------------------------------------------------------------------------
function closeSuggest() {
  const box = el('searchSuggest');
  if (!box) return;
  box.hidden = true;
  box.innerHTML = '';
  if (el('searchInput')) el('searchInput').setAttribute('aria-expanded', 'false');
  suggestIndex = -1;
}

function renderSuggestActive() {
  const box = el('searchSuggest');
  if (!box) return;
  const items = $$('.suggest-item', box);
  items.forEach((node, i) => {
    const active = i === suggestIndex;
    node.classList.toggle('is-active', active);
    node.setAttribute('aria-selected', active ? 'true' : 'false');
    const input = el('searchInput');
    if (active && input) input.setAttribute('aria-activedescendant', node.id);
  });
  if (suggestIndex < 0 && el('searchInput')) el('searchInput').removeAttribute('aria-activedescendant');
}

function openSuggestions(raw) {
  const box = el('searchSuggest');
  const input = el('searchInput');
  if (!box || !input) return;
  const query = String(raw || '').trim();
  if (!query) { closeSuggest(); return; }
  const lang = getLang();
  const tokens = searchTokens(query);
  const matches = state.products.filter((p) => productMatches(p, tokens));
  const top = matches.slice(0, 5);
  const parts = [];
  if (top.length) {
    parts.push(`<div class="suggest-head"><span>${escapeHtml(t('header.searchLabel'))}</span><span>${escapeHtml(t('catalog.resultsCount', { count: formatNumber(matches.length, lang) }))}</span></div>`);
    parts.push(top.map((p, i) => {
      const cat = state.categories.find((c) => c.id === p.category_id);
      const name = localized(p, 'name', lang);
      const out = (Number(p.stock) || 0) <= 0;
      return `<button type="button" class="suggest-item ${out ? 'is-out' : ''}" role="option" id="suggestOpt${i}" aria-selected="false" data-suggest-id="${escapeHtml(p.id)}">
        <img class="suggest-thumb" src="${escapeHtml(productImage(p))}" alt="" width="46" height="46">
        <span class="suggest-copy"><strong>${escapeHtml(name)}</strong><small>${escapeHtml(cat ? localized(cat, 'name', lang) : '')}${p.brand ? ` · ${escapeHtml(p.brand)}` : ''}</small></span>
        <span class="suggest-price">${out ? escapeHtml(t('product.outOfStock')) : escapeHtml(formatDZD(p.price, lang))}</span>
      </button>`;
    }).join(''));
    parts.push(`<button type="button" class="suggest-all" data-suggest-all>${icon('search', 14)}<span>${escapeHtml(t('search.showAll', { count: formatNumber(matches.length, lang) }))}</span></button>`);
  } else {
    parts.push(`<div class="suggest-empty"><strong>${escapeHtml(t('catalog.emptyTitle'))}</strong>${escapeHtml(t('catalog.emptyDesc'))}</div>`);
    parts.push(`<button type="button" class="suggest-all" data-suggest-verify>${icon('shield', 14)}<span>${escapeHtml(t('search.verifyCta'))}</span></button>`);
  }
  box.innerHTML = parts.join('');
  box.hidden = false;
  input.setAttribute('aria-expanded', 'true');
  suggestIndex = -1;
  renderSuggestActive();
}

function applySearchFromInput(raw) {
  const query = String(raw ?? el('searchInput')?.value ?? '').trim();
  state.search = query;
  state.cat = 'all';
  closeSuggest();
  renderCatalogUI();
  el('searchInput')?.blur();
  scrollToCatalog();
}

function chooseSuggestion(productId) {
  const product = state.products.find((p) => p.id === productId);
  if (!product) return;
  const name = localized(product, 'name', getLang());
  state.search = name;
  state.cat = 'all';
  if (el('searchInput')) {
    el('searchInput').value = name;
    el('searchClear').hidden = false;
  }
  closeSuggest();
  renderCatalogUI();
  el('searchInput')?.blur();
  scrollToCatalog();
}

// ---------------------------------------------------------------------------
// Cart
// ---------------------------------------------------------------------------
function loadCart() {
  try {
    const raw = localStorage.getItem(CART_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    state.cart = Array.isArray(parsed)
      ? parsed
        .filter((line) => line && typeof line.id === 'string' && Number.isFinite(Number(line.qty)))
        .map((line) => ({ id: line.id, qty: Math.max(1, Math.min(MAX_QTY, Math.floor(Number(line.qty)))) }))
      : [];
  } catch {
    state.cart = [];
  }
}

function saveCart() {
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(state.cart));
  } catch { /* storage may be unavailable */ }
}

function getCartLines() {
  const lines = [];
  for (const line of state.cart) {
    const product = state.products.find((p) => p.id === line.id);
    if (!product) continue;
    const price = Number(product.price) || 0;
    lines.push({
      id: product.id,
      qty: line.qty,
      product,
      unitPrice: price,
      lineTotal: price * line.qty,
    });
  }
  return lines;
}

function getCartTotals() {
  const lines = getCartLines();
  const count = lines.reduce((sum, l) => sum + l.qty, 0);
  const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  return { lines, count, subtotal };
}

/** Reconciles the saved cart with the live catalog. Returns true when the cart changed. */
function reconcileCart(announce = false) {
  const previous = state.cart;
  const next = [];
  let removedOrClamped = false;
  for (const line of previous) {
    const product = state.products.find((p) => p.id === line.id);
    if (!product) { removedOrClamped = true; continue; }
    const stock = Math.max(0, Math.floor(Number(product.stock) || 0));
    if (stock <= 0) { removedOrClamped = true; continue; }
    const qty = Math.max(1, Math.min(MAX_QTY, stock, Math.floor(line.qty)));
    if (qty !== line.qty) removedOrClamped = true;
    next.push({ id: line.id, qty });
  }
  const changed = JSON.stringify(next) !== JSON.stringify(previous);
  if (changed) {
    state.cart = next;
    saveCart();
    if (announce && removedOrClamped) showToast(t('cart.adjusted'), 'error', 'alert-circle');
  }
  return changed;
}

function addToCart(productId, qty = 1, { silent = false } = {}) {
  const product = state.products.find((p) => p.id === productId);
  if (!product) return false;
  const stock = Math.max(0, Math.floor(Number(product.stock) || 0));
  if (stock <= 0) {
    showToast(t('product.outOfStock'), 'error', 'alert-circle');
    return false;
  }
  const maxQty = Math.min(MAX_QTY, stock);
  const line = state.cart.find((l) => l.id === productId);
  const current = line ? line.qty : 0;
  const target = Math.min(maxQty, current + Math.max(1, Math.floor(qty)));
  if (target <= current) {
    const maxMessage = maxQty >= MAX_QTY ? t('cart.max') : t('cart.stockIssue', { n: formatNumber(maxQty, getLang()) });
    showToast(maxMessage, 'error', 'alert-circle');
    return false;
  }
  if (line) line.qty = target;
  else state.cart.push({ id: productId, qty: target });
  saveCart();
  renderCart();
  if (!silent) showToast(t('product.added'), '', 'check-circle');
  return true;
}

function changeCartQty(productId, delta) {
  const line = state.cart.find((l) => l.id === productId);
  const product = state.products.find((p) => p.id === productId);
  if (!line || !product) return;
  const maxQty = Math.min(MAX_QTY, Math.max(0, Math.floor(Number(product.stock) || 0)));
  const target = line.qty + delta;
  if (target < 1) {
    removeCartItem(productId);
    return;
  }
  if (target > maxQty) {
    const maxMessage = maxQty >= MAX_QTY ? t('cart.max') : t('cart.stockIssue', { n: formatNumber(maxQty, getLang()) });
    showToast(maxMessage, 'error', 'alert-circle');
    return;
  }
  line.qty = target;
  saveCart();
  renderCart();
}

function removeCartItem(productId) {
  const idx = state.cart.findIndex((l) => l.id === productId);
  if (idx < 0) return;
  state.cart.splice(idx, 1);
  saveCart();
  renderCart();
  showToast(t('toast.removed'), '', 'trash');
}

function bumpCartCount() {
  ['cartCount', 'mobileCartCount'].forEach((id) => {
    const node = el(id);
    if (!node) return;
    node.classList.remove('is-bump');
    // Force restart of the bump animation.
    void node.offsetWidth;
    node.classList.add('is-bump');
  });
}

function cartItemHtml(line) {
  const lang = getLang();
  const { product, qty } = line;
  const name = localized(product, 'name', lang);
  const stock = Math.max(0, Math.floor(Number(product.stock) || 0));
  const maxQty = Math.min(MAX_QTY, stock);
  const meta = [product.brand, localized(product, 'size', lang)].filter(Boolean).join(' · ');
  return `<div class="cart-item" data-cart-id="${escapeHtml(product.id)}">
    <img class="cart-item-img" src="${escapeHtml(productImage(product))}" alt="" width="66" height="66" data-open-product="${escapeHtml(product.id)}" role="button" tabindex="0">
    <div class="cart-item-info">
      <div class="cart-item-name" data-open-product="${escapeHtml(product.id)}" role="button" tabindex="0">${escapeHtml(name)}</div>
      <div class="cart-item-meta">${escapeHtml(meta)}</div>
      <div class="cart-item-price">${escapeHtml(formatDZD(line.lineTotal, lang))}</div>
    </div>
    <div class="cart-item-side">
      <button type="button" class="cart-remove" data-cart-remove="${escapeHtml(product.id)}" aria-label="${escapeHtml(t('cart.remove'))}" title="${escapeHtml(t('cart.remove'))}">${icon('trash', 15)}</button>
      <div class="qty-control" role="group" aria-label="${escapeHtml(t('product.qty'))}">
        <button type="button" data-cart-dec="${escapeHtml(product.id)}" aria-label="${escapeHtml(t('cart.decrease'))}" ${qty <= 1 ? 'disabled' : ''}>${icon('minus', 13)}</button>
        <span>${escapeHtml(formatNumber(qty, lang))}</span>
        <button type="button" data-cart-inc="${escapeHtml(product.id)}" aria-label="${escapeHtml(t('cart.increase'))}" ${qty >= maxQty ? 'disabled' : ''}>${icon('plus', 13)}</button>
      </div>
    </div>
  </div>`;
}

function renderCart() {
  const lang = getLang();
  const { lines, count, subtotal } = getCartTotals();
  const cartBody = el('cartBody');
  const cartFoot = el('cartFoot');
  if (!cartBody || !cartFoot) return;

  const countLabel = `${formatNumber(count, lang)} ${count === 1 ? t('cart.item') : t('cart.items')}`;
  const headerCount = el('cartCount');
  if (headerCount) {
    headerCount.textContent = count > 99 ? '99+' : formatNumber(count, lang);
    headerCount.hidden = count === 0;
  }
  const mobileCount = el('mobileCartCount');
  if (mobileCount) {
    mobileCount.textContent = count > 99 ? '99+' : formatNumber(count, lang);
    mobileCount.hidden = count === 0;
  }
  const headCount = el('cartHeadCount');
  if (headCount) {
    headCount.textContent = count ? countLabel : '';
    headCount.hidden = count === 0;
  }
  const bar = el('mobileCartBar');
  if (bar) bar.hidden = count === 0;
  document.body.classList.toggle('has-mobile-cart', count > 0);
  if (el('mobileCartSummary')) el('mobileCartSummary').textContent = count ? `${countLabel} · ${t('cart.checkout')}` : '';
  if (el('mobileCartTotal')) el('mobileCartTotal').textContent = formatDZD(subtotal, lang);

  if (!lines.length) {
    cartBody.innerHTML = `<div class="cart-empty">
      <span class="cart-empty-ic">${icon('shopping-bag', 34)}</span>
      <h4>${escapeHtml(t('cart.emptyTitle'))}</h4>
      <p>${escapeHtml(t('cart.emptyDesc'))}</p>
      <button type="button" class="btn btn-primary" data-action="cart-continue">${icon('bag', 17)}<span>${escapeHtml(t('cart.emptyCta'))}</span></button>
    </div>`;
    cartFoot.innerHTML = '';
    return;
  }

  cartBody.innerHTML = lines.map(cartItemHtml).join('');
  cartFoot.innerHTML = `
    <div class="cart-summary">
      <div class="summary-row is-total"><span>${escapeHtml(t('cart.subtotal'))}</span><strong>${escapeHtml(formatDZD(subtotal, lang))}</strong></div>
    </div>
    <p class="cart-note">${icon('info', 14)}<span>${escapeHtml(t('cart.note'))}</span></p>
    <button type="button" class="btn btn-primary btn-lg btn-block" id="cartCheckout" data-action="cart-checkout">
      ${icon('shield', 18)}<span>${escapeHtml(t('cart.checkout'))}</span>${icon('arrow-left', 18, getLang() === 'fr' ? 'is-flip' : '')}
    </button>
    <button type="button" class="cart-continue" data-action="cart-continue">${escapeHtml(t('cart.continue'))}</button>`;
}

// ---------------------------------------------------------------------------
// App menu drawer & local account card
// ---------------------------------------------------------------------------
function paintAccountUI() {
  const session = getUserSession();
  const adminIdentity = getAdminIdentity();
  const isAdmin = Boolean(
    session &&
    accountAdminVerified &&
    session.email === adminIdentity.email &&
    isAdminUserSession(session),
  );
  const guest = el('menuGuest');
  const user = el('menuUser');
  const footerAdmin = el('footerAdminLink');
  const dashboard = el('menuDashboardLink');
  const roleNote = el('menuRoleNote');
  const switchLink = el('menuSwitchLink');

  if (footerAdmin) footerAdmin.hidden = !isAdmin;
  if (!session) {
    if (guest) guest.hidden = false;
    if (user) user.hidden = true;
    return;
  }

  if (guest) guest.hidden = true;
  if (user) user.hidden = false;
  if (el('menuAvatar')) el('menuAvatar').textContent = (Array.from(session.email)[0] || 'م').toUpperCase();
  if (el('menuUserName')) el('menuUserName').textContent = isAdmin ? t('menu.adminName') : t('menu.userName');
  if (el('menuUserEmail')) el('menuUserEmail').textContent = session.email;
  if (el('menuUserPhone')) el('menuUserPhone').textContent = session.phone;
  if (roleNote) roleNote.hidden = !isAdmin;
  if (dashboard) dashboard.hidden = !isAdmin;
  if (switchLink) switchLink.hidden = isAdmin;
}

async function refreshAccountUI() {
  const session = getUserSession();
  let verified = false;
  if (session && isAdminUserSession(session)) {
    try {
      const adminIdentity = getAdminIdentity();
      const supaSession = await backend.getSession();
      verified = Boolean(
        supaSession &&
        session.email === adminIdentity.email &&
        normalizeEmail(supaSession.user?.email) === adminIdentity.email &&
        (await backend.isAdmin()),
      );
    } catch {
      verified = false;
    }
  }
  accountAdminVerified = verified;
  paintAccountUI();
}

async function handleMenuLogout() {
  const btn = el('menuLogout');
  if (btn?.disabled) return;
  if (btn) btn.disabled = true;
  try {
    const session = getUserSession();
    if (session?.role === 'admin') {
      try {
        await backend.signOut();
      } catch (err) {
        console.warn('[store] admin sign-out failed', err);
      }
    }
    clearUserSession();
    accountAdminVerified = false;
    paintAccountUI();
    closeMenu({ restoreFocus: false });
    showToast(t('menu.logoutDone'), '', 'check-circle');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function openMenu() {
  const drawer = el('menuDrawer');
  const overlay = el('overlay');
  if (!drawer || !overlay) return;
  if (el('cartDrawer')?.classList.contains('is-open')) closeCart({ restoreFocus: false });
  menuReturnFocus = document.activeElement && document.activeElement.getClientRects().length ? document.activeElement : el('menuOpen');
  overlay.hidden = false;
  drawer.classList.add('is-open');
  drawer.setAttribute('aria-hidden', 'false');
  el('menuOpen')?.setAttribute('aria-expanded', 'true');
  syncScrollLock();
  setTimeout(() => el('menuClose')?.focus({ preventScroll: true }), 60);
}

function closeMenu({ restoreFocus = true } = {}) {
  const drawer = el('menuDrawer');
  const overlay = el('overlay');
  if (!drawer || !drawer.classList.contains('is-open')) return;
  drawer.classList.remove('is-open');
  drawer.setAttribute('aria-hidden', 'true');
  el('menuOpen')?.setAttribute('aria-expanded', 'false');
  if (!el('cartDrawer')?.classList.contains('is-open') && overlay) overlay.hidden = true;
  syncScrollLock();
  if (restoreFocus && menuReturnFocus && menuReturnFocus.getClientRects().length) {
    menuReturnFocus.focus({ preventScroll: true });
  }
  if (restoreFocus) menuReturnFocus = null;
}

function openCart() {
  const drawer = el('cartDrawer');
  const overlay = el('overlay');
  if (!drawer || !overlay) return;
  if (el('menuDrawer')?.classList.contains('is-open')) closeMenu({ restoreFocus: false });
  cartReturnFocus = document.activeElement && document.activeElement.getClientRects().length ? document.activeElement : el('cartOpen');
  overlay.hidden = false;
  drawer.classList.add('is-open');
  drawer.setAttribute('aria-hidden', 'false');
  syncScrollLock();
  renderCart();
  setTimeout(() => el('cartClose')?.focus({ preventScroll: true }), 60);
}

function closeCart({ restoreFocus = true } = {}) {
  const drawer = el('cartDrawer');
  const overlay = el('overlay');
  if (!drawer || !overlay || !drawer.classList.contains('is-open')) return;
  drawer.classList.remove('is-open');
  drawer.setAttribute('aria-hidden', 'true');
  if (!el('menuDrawer')?.classList.contains('is-open')) overlay.hidden = true;
  syncScrollLock();
  if (restoreFocus && cartReturnFocus && cartReturnFocus.getClientRects().length) {
    cartReturnFocus.focus({ preventScroll: true });
  }
  if (restoreFocus) cartReturnFocus = null;
}

// ---------------------------------------------------------------------------
// Modal infrastructure
// ---------------------------------------------------------------------------
function syncScrollLock() {
  const locked = Boolean(el('modalRoot')?.firstElementChild) ||
    Boolean(el('cartDrawer')?.classList.contains('is-open')) ||
    Boolean(el('menuDrawer')?.classList.contains('is-open'));
  document.documentElement.classList.toggle('no-scroll', locked);
}

function openModalHtml(html, { type = 'generic', data = {}, returnFocus = null, autofocus = null } = {}) {
  const root = el('modalRoot');
  if (!root) return;
  if (!root.firstElementChild) {
    modalReturnFocus = returnFocus || (document.activeElement && document.activeElement.getClientRects().length ? document.activeElement : null);
  }
  currentModal = { type, ...data };
  root.innerHTML = html;
  syncScrollLock();
  setTimeout(() => {
    // Keep focus where the user already placed it inside the freshly opened modal.
    const active = document.activeElement;
    if (active && active !== document.body && root.contains(active)) return;
    const target = (autofocus && root.querySelector(autofocus)) || root.querySelector('.modal-close') || root.querySelector('button, a[href], input, select, textarea');
    target?.focus({ preventScroll: true });
  }, 40);
}

function closeModal({ restoreFocus = true } = {}) {
  const root = el('modalRoot');
  if (!root || !root.firstElementChild) { currentModal = null; return; }
  root.innerHTML = '';
  currentModal = null;
  syncScrollLock();
  if (restoreFocus && modalReturnFocus && modalReturnFocus.getClientRects().length) {
    modalReturnFocus.focus({ preventScroll: true });
  }
  modalReturnFocus = null;
}

// ---------------------------------------------------------------------------
// Product detail modal
// ---------------------------------------------------------------------------
function productModalHtml(product, qty) {
  const lang = getLang();
  const cat = state.categories.find((c) => c.id === product.category_id);
  const name = localized(product, 'name', lang);
  const desc = localized(product, 'description', lang) || localized(product, 'short_desc', lang);
  const usage = localized(product, 'usage', lang);
  const oldPrice = Number(product.old_price);
  const hasOld = Number.isFinite(oldPrice) && oldPrice > Number(product.price);
  const stock = Math.max(0, Math.floor(Number(product.stock) || 0));
  const maxQty = Math.min(MAX_QTY, stock);
  const safeQty = stock > 0 ? Math.max(1, Math.min(maxQty, qty)) : 1;
  const savePct = hasOld ? Math.round((1 - Number(product.price) / oldPrice) * 100) : 0;
  const isSupplement = product.category_id === 'supplements';
  const brand = product.brand || '—';
  const askText = t('wa.productAsk', { name, brand });
  const askHref = waLink(state.settings?.whatsapp || SEED.settings.whatsapp, askText);
  const brandLabel = t('product.brand');
  const sizeLabel = t('product.size');

  return `<div class="modal-backdrop" data-modal-backdrop>
    <div class="modal product-modal" role="dialog" aria-modal="true" aria-labelledby="pmTitle">
      <div class="modal-header">
        <div>
          <h3 id="pmTitle">${escapeHtml(t('product.details'))}</h3>
        </div>
        <button type="button" class="modal-close" data-close-modal aria-label="${escapeHtml(t('common.close'))}">
          ${icon('x', 19)}
        </button>
      </div>
      <div class="modal-body">
        <div class="pm-body">
          <div class="pm-media">
            ${badgesHtml(product, lang)}
            <img src="${escapeHtml(productImage(product))}" alt="${escapeHtml(name)}" width="640" height="640">
          </div>
          <div class="pm-info">
            <div class="pm-info-top">
              <span class="badge badge-teal">${escapeHtml(cat ? localized(cat, 'name', lang) : '')}</span>
              <span class="pm-free">${icon('shield', 12)}${escapeHtml(t('product.freeSale'))}</span>
            </div>
            <h2>${escapeHtml(name)}</h2>
            <div class="pm-sub">
              <span>${escapeHtml(brandLabel)}: <strong>${escapeHtml(brand)}</strong></span>
              <span>${escapeHtml(sizeLabel)}: <strong>${escapeHtml(localized(product, 'size', lang))}</strong></span>
            </div>
            <div class="pm-price">
              <span class="price-current">${escapeHtml(formatDZD(product.price, lang))}</span>
              ${hasOld ? `<span class="price-old">${escapeHtml(formatDZD(oldPrice, lang))}</span><span class="pm-save">-${escapeHtml(formatNumber(savePct, lang))}%</span>` : ''}
            </div>
            <p class="pm-desc">${escapeHtml(desc)}</p>
            ${stock <= 0 ? `<div class="pm-note">${icon('alert-circle', 16)}<span>${escapeHtml(t('product.outOfStock'))} — ${escapeHtml(t('product.notify'))}.</span></div>` : ''}
            ${stock > 0 && stock <= 5 ? `<span class="pm-low">${icon('alert-circle', 13)}${escapeHtml(t('product.lowStock', { n: formatNumber(stock, lang) }))}</span>` : ''}
            ${usage ? `<div class="pm-section"><h4>${icon('file-text', 15)}${escapeHtml(t('product.usage'))}</h4><p>${escapeHtml(usage)}</p></div>` : ''}
            <div class="pm-section">
              <h4>${icon('heart-pulse', 15)}${escapeHtml(t('product.noteTitle'))}</h4>
              <p>${escapeHtml(t('product.note'))}</p>
              ${isSupplement ? `<p style="margin-top:4px">${escapeHtml(t('product.supplementNote'))}</p>` : ''}
            </div>
            <a class="pm-ask" href="${escapeHtml(askHref)}" target="_blank" rel="noopener">${icon('whatsapp', 15)}${escapeHtml(t('product.ask'))}</a>
          </div>
        </div>
      </div>
      <div class="modal-footer pm-footer">
        <div class="pm-footer-total">
          <span>${escapeHtml(t('checkout.total'))}</span>
          <strong id="pmTotal">${escapeHtml(formatDZD(Number(product.price) * safeQty, lang))}</strong>
        </div>
        ${stock > 0
    ? `<div class="pm-buy">
            <div class="qty-control" role="group" aria-label="${escapeHtml(t('product.qty'))}">
              <button type="button" data-pm-dec aria-label="${escapeHtml(t('cart.decrease'))}" ${safeQty <= 1 ? 'disabled' : ''}>${icon('minus', 14)}</button>
              <span id="pmQty">${escapeHtml(formatNumber(safeQty, lang))}</span>
              <button type="button" data-pm-inc aria-label="${escapeHtml(t('cart.increase'))}" ${safeQty >= maxQty ? 'disabled' : ''}>${icon('plus', 14)}</button>
            </div>
            <button type="button" class="btn btn-primary" data-pm-add>${icon('cart', 17)}<span>${escapeHtml(t('product.add'))}</span></button>
          </div>`
    : `<div class="pm-buy"><button type="button" class="btn btn-amber" data-pm-notify>${icon('bell', 16)}<span>${escapeHtml(t('product.notify'))}</span></button></div>`}
      </div>
    </div>
  </div>`;
}

function openProductModal(productId) {
  const product = state.products.find((p) => p.id === productId);
  if (!product) return;
  if (el('cartDrawer')?.classList.contains('is-open')) closeCart({ restoreFocus: false });
  openModalHtml(productModalHtml(product, 1), {
    type: 'product',
    data: { productId, qty: 1 },
    autofocus: '.modal-close',
  });
}

function updateProductModalQty() {
  if (currentModal?.type !== 'product') return;
  const product = state.products.find((p) => p.id === currentModal.productId);
  if (!product) return;
  const stock = Math.max(0, Math.floor(Number(product.stock) || 0));
  const maxQty = Math.min(MAX_QTY, stock);
  const qty = Math.max(1, Math.min(Math.max(1, maxQty), currentModal.qty));
  currentModal.qty = qty;
  const root = el('modalRoot');
  const qtyNode = root?.querySelector('#pmQty');
  const totalNode = root?.querySelector('#pmTotal');
  const dec = root?.querySelector('[data-pm-dec]');
  const inc = root?.querySelector('[data-pm-inc]');
  if (qtyNode) qtyNode.textContent = formatNumber(qty, getLang());
  if (totalNode) totalNode.textContent = formatDZD(Number(product.price) * qty, getLang());
  if (dec) dec.disabled = qty <= 1;
  if (inc) inc.disabled = qty >= maxQty;
}

function syncProductModal() {
  if (currentModal?.type !== 'product') return;
  const product = state.products.find((p) => p.id === currentModal.productId);
  if (!product) { closeModal({ restoreFocus: false }); return; }
  const stock = Math.max(0, Math.floor(Number(product.stock) || 0));
  currentModal.qty = stock > 0 ? Math.min(Math.max(1, currentModal.qty), Math.min(MAX_QTY, stock)) : 1;
  el('modalRoot').innerHTML = productModalHtml(product, currentModal.qty);
}

// ---------------------------------------------------------------------------
// Checkout
// ---------------------------------------------------------------------------
function deliveryFeeFor(method, wilayaCode, settings = state.settings) {
  const s = settings || SEED.settings;
  if (method === 'pickup') return Number(s.delivery_fee_pickup) || 0;
  if (String(wilayaCode) === '47') return Number(s.delivery_fee_local) || 0;
  return Number(s.delivery_fee_wilaya) || 0;
}

function paymentOptionsHtml(selected) {
  const methods = getEnabledPayments();
  const sel = methods.includes(selected) ? selected : (methods[0] || '');
  if (!methods.length) {
    return `<div class="notice notice-amber">${icon('alert-circle', 18)}<span>${escapeHtml(t('checkout.errPayment'))}</span></div>`;
  }
  return methods.map((m) => {
    const label = paymentLabel(m, true);
    const desc = m === 'cod' ? t('checkout.payment.codDesc') : t(`checkout.payment.${m}Desc`);
    return `<label class="payment-option">
      <input type="radio" name="coPayment" value="${m}" ${m === sel ? 'checked' : ''}>
      <span class="radio-dot"></span>
      <span class="payment-opt-ic">${icon(paymentIcon(m), 18)}</span>
      <span class="payment-opt-copy"><strong>${escapeHtml(label)}</strong><small>${escapeHtml(desc)}</small></span>
    </label>`;
  }).join('');
}

function wilayaOptionsHtml(selectedCode) {
  const lang = getLang();
  return SEED.wilayas.map((w) => (
    `<option value="${escapeHtml(w.code)}" ${String(w.code) === String(selectedCode) ? 'selected' : ''}>${escapeHtml(w.code)} – ${escapeHtml(lang === 'ar' ? w.name_ar : w.name_fr)}</option>`
  )).join('');
}

function coItemHtml(line) {
  const lang = getLang();
  const product = line.product;
  const name = localized(product, 'name', lang);
  return `<div class="co-item">
    <img class="co-item-img" src="${escapeHtml(productImage(product))}" alt="" width="40" height="40">
    <div class="co-item-copy">
      <strong>${escapeHtml(name)}</strong>
      <small>${escapeHtml(formatNumber(line.qty, lang))} × ${escapeHtml(formatDZD(line.unitPrice, lang))}</small>
    </div>
    <span class="co-item-total">${escapeHtml(formatDZD(line.lineTotal, lang))}</span>
  </div>`;
}

function methodOptionsHtml(selected = '') {
  const lang = getLang();
  const homeEnabled = isHomeDeliveryEnabled();
  const pickupFee = Number(state.settings?.delivery_fee_pickup) || 0;
  const sel = homeEnabled && selected !== 'pickup' ? 'home' : 'pickup';
  const homeCard = homeEnabled
    ? `<label class="method-card">
        <input type="radio" name="coMethod" value="home" ${sel === 'home' ? 'checked' : ''}>
        <span class="radio-dot"></span>
        <span class="method-ic">${icon('truck', 20)}</span>
        <span class="method-copy">
          <strong>${escapeHtml(t('checkout.method.home'))}</strong>
          <small>${escapeHtml(t('checkout.method.homeLocal'))} / ${escapeHtml(t('checkout.method.homeWilaya'))}</small>
        </span>
      </label>`
    : '';
  return `${homeCard}
      <label class="method-card">
        <input type="radio" name="coMethod" value="pickup" ${sel === 'pickup' ? 'checked' : ''}>
        <span class="radio-dot"></span>
        <span class="method-ic">${icon('store', 20)}</span>
        <span class="method-copy">
          <strong>${escapeHtml(t('checkout.method.pickup'))}</strong>
          <small>${escapeHtml(t('checkout.method.pickupDesc'))}</small>
          <span class="method-price">${escapeHtml(pickupFee <= 0 ? t('delivery.pickup.fee') : formatDZD(pickupFee, lang))}</span>
        </span>
      </label>`;
}

function checkoutModalHtml() {
  const lang = getLang();
  const { lines, count, subtotal } = getCartTotals();
  const defaultWilaya = '47';
  const homeEnabled = isHomeDeliveryEnabled();
  const method = homeEnabled ? 'home' : 'pickup';
  const fee = deliveryFeeFor(method, defaultWilaya);
  const feeText = fee <= 0 ? t('delivery.pickup.fee') : formatDZD(fee, lang);
  const total = subtotal + fee;
  const payment = getEnabledPayments()[0] || '';

  const html = `<div class="modal-backdrop" data-modal-backdrop>
    <div class="modal checkout-modal" role="dialog" aria-modal="true" aria-labelledby="coTitle">
      <div class="modal-header">
        <div>
          <h3 id="coTitle">${escapeHtml(t('checkout.title'))}</h3>
          <p>${escapeHtml(t('checkout.subtitle'))}</p>
        </div>
        <button type="button" class="modal-close" data-close-modal aria-label="${escapeHtml(t('common.close'))}">
          ${icon('x', 19)}
        </button>
      </div>
      <form class="checkout-form" id="checkoutForm" novalidate autocomplete="on">
        <div class="modal-body checkout-body">
          <div class="checkout-grid">
            <div class="co-main">
              <section class="co-section">
                <h4 class="co-title"><span class="step-num">1</span>${escapeHtml(t('checkout.deliveryInfo'))}</h4>
                <div class="co-grid">
                  <div class="field">
                    <label for="coName">${escapeHtml(t('checkout.name'))}<span class="req" aria-hidden="true">*</span></label>
                    <input id="coName" name="name" class="input" type="text" autocomplete="name" placeholder="${escapeHtml(t('checkout.namePh'))}" maxlength="80" aria-describedby="errCoName">
                    <p class="field-error" id="errCoName"></p>
                  </div>
                  <div class="field">
                    <label for="coPhone">${escapeHtml(t('checkout.phone'))}<span class="req" aria-hidden="true">*</span></label>
                    <input id="coPhone" name="phone" class="input phone-input" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" placeholder="${escapeHtml(t('checkout.phonePh'))}" maxlength="20" aria-describedby="errCoPhone">
                    <p class="field-error" id="errCoPhone"></p>
                  </div>
                  <div class="span-2 field">
                    <span class="field-label">${escapeHtml(t('checkout.method'))}<span class="req" aria-hidden="true">*</span></span>
                    <div class="method-grid${homeEnabled ? '' : ' is-single'}" id="coMethodGrid" role="radiogroup" aria-label="${escapeHtml(t('checkout.method'))}">
                      ${methodOptionsHtml(method)}
                    </div>
                  </div>
                  <div class="span-2" id="coHomeOffNotice" ${homeEnabled ? 'hidden' : ''}>
                    <div class="notice notice-amber co-home-off" role="status">${icon('alert-circle', 17)}<span>${escapeHtml(t('checkout.homeDisabled'))}</span></div>
                  </div>
                  <div class="span-2" id="coPickupBox" ${homeEnabled ? 'hidden' : ''}>
                    <div class="pickup-box">${icon('map-pin', 18)}<div><strong>${escapeHtml(t('checkout.pickupAddressLabel'))}</strong>${escapeHtml(t('checkout.pickupAddress'))} · ${escapeHtml(t('delivery.pickup.time'))}</div></div>
                  </div>
                  <div id="coHomeFields" style="display:contents">
                    <div class="field">
                      <label for="coWilaya">${escapeHtml(t('checkout.wilaya'))}<span class="req" aria-hidden="true">*</span></label>
                      <select id="coWilaya" name="wilaya" class="select" aria-describedby="errCoWilaya">${wilayaOptionsHtml(defaultWilaya)}</select>
                      <p class="co-field-hint" id="coWilayaHint" hidden></p>
                      <p class="field-error" id="errCoWilaya"></p>
                    </div>
                    <div class="field">
                      <label for="coCommune">${escapeHtml(t('checkout.commune'))}<span class="req" aria-hidden="true">*</span></label>
                      <input id="coCommune" name="commune" class="input" type="text" autocomplete="address-level2" placeholder="${escapeHtml(t('checkout.communePh'))}" maxlength="80" aria-describedby="errCoCommune">
                      <p class="field-error" id="errCoCommune"></p>
                    </div>
                    <div class="span-2 field">
                      <label for="coAddress">${escapeHtml(t('checkout.address'))}<span class="req" aria-hidden="true">*</span></label>
                      <input id="coAddress" name="address" class="input" type="text" autocomplete="street-address" placeholder="${escapeHtml(t('checkout.addressPh'))}" maxlength="220" aria-describedby="errCoAddress">
                      <p class="field-error" id="errCoAddress"></p>
                    </div>
                  </div>
                  <div class="span-2 field">
                    <label for="coNotes">${escapeHtml(t('checkout.notes'))}</label>
                    <textarea id="coNotes" name="notes" class="textarea" rows="2" maxlength="500" placeholder="${escapeHtml(t('checkout.notesPh'))}"></textarea>
                  </div>
                </div>
              </section>
              <section class="co-section">
                <h4 class="co-title"><span class="step-num">2</span>${escapeHtml(t('checkout.payment'))}</h4>
                <div class="payment-list" id="coPaymentList" role="radiogroup" aria-label="${escapeHtml(t('checkout.payment'))}">${paymentOptionsHtml(payment)}</div>
                <div class="payment-local-note" id="coLocalPayNote" hidden>${icon('info', 15)}<span>${escapeHtml(t('checkout.localNote'))}</span></div>
              </section>
            </div>
            <aside class="co-summary" aria-label="${escapeHtml(t('checkout.summary'))}">
              <h4>${escapeHtml(t('checkout.summary'))}<span>${escapeHtml(t('checkout.itemCount', { n: formatNumber(count, lang) }))}</span></h4>
              <div class="co-items">${lines.map(coItemHtml).join('')}</div>
              <div class="co-totals">
                <div class="summary-row"><span>${escapeHtml(t('checkout.subtotal'))}</span><span id="coSubtotal">${escapeHtml(formatDZD(subtotal, lang))}</span></div>
                <div class="summary-row"><span>${escapeHtml(t('checkout.delivery'))}</span><span id="coDelivery">${escapeHtml(feeText)}</span></div>
                <div class="summary-row is-total"><span>${escapeHtml(t('checkout.total'))}</span><strong id="coTotal">${escapeHtml(formatDZD(total, lang))}</strong></div>
              </div>
              <p class="co-currency-note">${escapeHtml(t('checkout.currencyNote'))}</p>
              <div class="co-error" id="coError" role="alert" hidden>${icon('alert-circle', 16)}<span id="coErrorText"></span></div>
            </aside>
          </div>
        </div>
        <div class="modal-footer checkout-foot">
          <div class="checkout-foot-total">
            <span>${escapeHtml(t('checkout.total'))}</span>
            <strong id="coFootTotal">${escapeHtml(formatDZD(total, lang))}</strong>
          </div>
          <div class="checkout-foot-actions">
            <button type="submit" class="btn btn-primary btn-lg" id="coSubmit">
              ${icon('shield', 18)}<span>${escapeHtml(t('checkout.submit'))}</span>
            </button>
          </div>
          <p class="checkout-foot-agree">${escapeHtml(t('checkout.agree'))}</p>
        </div>
      </form>
    </div>
  </div>`;
  return html;
}

function openCheckout() {
  const { lines } = getCartTotals();
  if (!lines.length) {
    showToast(t('cart.emptyTitle'), 'error', 'alert-circle');
    return;
  }
  const returnFocus = cartReturnFocus || el('cartOpen');
  closeCart({ restoreFocus: false });
  cartReturnFocus = null;
  openModalHtml(checkoutModalHtml(), {
    type: 'checkout',
    returnFocus,
    autofocus: '#coName',
  });
  updateCheckoutUI();
}

function readCheckoutDraft() {
  const root = el('modalRoot');
  const form = el('checkoutForm');
  if (!root || !form) return null;
  return {
    name: root.querySelector('#coName')?.value.trim() || '',
    phone: root.querySelector('#coPhone')?.value.trim() || '',
    wilaya: String(root.querySelector('#coWilaya')?.value || ''),
    commune: root.querySelector('#coCommune')?.value.trim() || '',
    address: root.querySelector('#coAddress')?.value.trim() || '',
    notes: root.querySelector('#coNotes')?.value.trim() || '',
    method: root.querySelector('input[name="coMethod"]:checked')?.value || (isHomeDeliveryEnabled() ? 'home' : 'pickup'),
    payment: root.querySelector('input[name="coPayment"]:checked')?.value || '',
  };
}

function computeCheckoutTotals(draft) {
  const { lines, count, subtotal } = getCartTotals();
  const homeEnabled = isHomeDeliveryEnabled();
  const rawMethod = draft?.method || (homeEnabled ? 'home' : 'pickup');
  const method = rawMethod === 'home' && !homeEnabled ? 'pickup' : rawMethod;
  const fee = deliveryFeeFor(method, draft?.wilaya || '', state.settings);
  return { lines, count, subtotal, fee, total: subtotal + fee };
}

function updateCheckoutUI() {
  const form = el('checkoutForm');
  if (!form) return;
  const draft = readCheckoutDraft();
  if (!draft) return;
  const lang = getLang();
  const homeEnabled = isHomeDeliveryEnabled();
  const home = draft.method === 'home';
  const homeActive = home && homeEnabled;
  const homeFields = el('coHomeFields');
  const pickupBox = el('coPickupBox');
  if (homeFields) homeFields.hidden = !homeActive;
  if (pickupBox) pickupBox.hidden = home;

  const wilayaHint = el('coWilayaHint');
  if (wilayaHint) {
    if (homeActive && draft.wilaya === '47') {
      wilayaHint.hidden = false;
      wilayaHint.textContent = t('checkout.method.homeLocal');
    } else if (homeActive && draft.wilaya) {
      wilayaHint.hidden = false;
      wilayaHint.textContent = t('checkout.method.homeWilaya');
    } else {
      wilayaHint.hidden = true;
      wilayaHint.textContent = '';
    }
  }

  const localNote = el('coLocalPayNote');
  if (localNote) {
    const local = draft.payment && draft.payment !== 'cod';
    localNote.hidden = !local;
    const span = localNote.querySelector('span');
    if (span) span.textContent = t('checkout.localNote');
  }

  const { subtotal, fee, total } = computeCheckoutTotals(draft);
  const feeText = fee <= 0 ? t('delivery.pickup.fee') : formatDZD(fee, lang);
  const totalText = formatDZD(total, lang);
  if (el('coSubtotal')) el('coSubtotal').textContent = formatDZD(subtotal, lang);
  if (el('coDelivery')) el('coDelivery').textContent = feeText;
  if (el('coTotal')) el('coTotal').textContent = totalText;
  if (el('coFootTotal')) el('coFootTotal').textContent = totalText;
}

function syncCheckoutWithSettings() {
  const form = el('checkoutForm');
  if (!form) return;
  const draft = readCheckoutDraft();
  if (!draft) return;
  const homeEnabled = isHomeDeliveryEnabled();
  const methodGrid = el('coMethodGrid');
  if (methodGrid) {
    methodGrid.classList.toggle('is-single', !homeEnabled);
    methodGrid.innerHTML = methodOptionsHtml(homeEnabled ? draft.method : 'pickup');
  }
  ['coWilaya', 'coCommune', 'coAddress'].forEach(clearCoFieldError);
  const notice = el('coHomeOffNotice');
  if (notice) notice.hidden = homeEnabled;
  if (el('coPaymentList')) el('coPaymentList').innerHTML = paymentOptionsHtml(draft.payment);
  updateCheckoutUI();
}

const CO_FIELD_ERRORS = {
  coName: 'errCoName',
  coPhone: 'errCoPhone',
  coWilaya: 'errCoWilaya',
  coCommune: 'errCoCommune',
  coAddress: 'errCoAddress',
};

function setCoFieldError(fieldId, message) {
  const root = el('modalRoot');
  const input = root?.querySelector(`#${fieldId}`);
  const err = root?.querySelector(`#${CO_FIELD_ERRORS[fieldId]}`);
  if (err) {
    err.textContent = message || '';
    err.classList.toggle('is-visible', Boolean(message));
  }
  if (input) {
    input.classList.toggle('is-invalid', Boolean(message));
    input.setAttribute('aria-invalid', message ? 'true' : 'false');
  }
}

function clearCoFieldError(fieldId) {
  if (CO_FIELD_ERRORS[fieldId]) setCoFieldError(fieldId, '');
}

function clearAllCoErrors() {
  Object.keys(CO_FIELD_ERRORS).forEach(clearCoFieldError);
  const box = el('coError');
  if (box) box.hidden = true;
}

function showCoError(message) {
  const box = el('coError');
  const text = el('coErrorText');
  if (text) text.textContent = message;
  if (box) box.hidden = !message;
}

function validateCheckout(draft) {
  clearAllCoErrors();
  let first = null;
  const fail = (fieldId, message) => {
    setCoFieldError(fieldId, message);
    if (!first) first = fieldId;
  };
  if (!draft.name || draft.name.length < 2) fail('coName', t('checkout.errName'));
  if (!isValidDzPhone(draft.phone)) fail('coPhone', t('checkout.errPhone'));
  if (draft.method === 'home' && !isHomeDeliveryEnabled()) {
    showCoError(t('checkout.errHomeDisabled'));
    return { ok: false, first };
  }
  if (draft.method === 'home') {
    const wilayaExists = SEED.wilayas.some((w) => String(w.code) === String(draft.wilaya));
    if (!wilayaExists) fail('coWilaya', t('checkout.errWilaya'));
    if (!draft.commune) fail('coCommune', t('checkout.errCommune'));
    if (!draft.address) fail('coAddress', t('checkout.errAddress'));
  }
  const methods = getEnabledPayments();
  let paymentOk = true;
  if (!draft.payment || !methods.includes(draft.payment)) {
    paymentOk = false;
    showCoError(t('checkout.errPayment'));
  }
  return { ok: !first && paymentOk, first };
}

function checkoutWaText(payload, lines, receipt = false) {
  const lang = getLang();
  const linesText = [
    t('wa.orderIntro', { ref: payload.reference }),
    `${t('checkout.name')}: ${payload.customer_name}`,
    `${t('checkout.phone')}: ${payload.phone}`,
    ...lines.map((l) => `• ${localized(l.product, 'name', lang)} × ${formatNumber(l.qty, lang)}`),
    `${t('checkout.totalLabel')}: ${formatDZD(payload.total, lang)}`,
    `${t('checkout.methodLabel')}: ${payload.delivery_method === 'pickup' ? t('checkout.pickupDelivery') : t('checkout.homeDelivery')}`,
    `${t('checkout.paymentLabel')}: ${paymentLabel(payload.payment_method, true)}`,
  ];
  if (payload.notes) linesText.push(`${t('checkout.notes')}: ${payload.notes}`);
  if (receipt || payload.payment_method !== 'cod') linesText.push(t('wa.orderPayLocal'));
  return linesText.join('\n');
}

function showCheckoutSuccess(payload, lines) {
  const root = el('modalRoot');
  const lang = getLang();
  const settings = state.settings || SEED.settings;
  const localPay = payload.payment_method !== 'cod';
  const methodLabel = payload.delivery_method === 'pickup' ? t('checkout.pickupDelivery') : t('checkout.homeDelivery');
  const payLabel = paymentLabel(payload.payment_method, true);
  const confirmHref = waLink(settings.whatsapp, checkoutWaText(payload, lines, false));
  const receiptHref = waLink(settings.whatsapp, checkoutWaText(payload, lines, true));
  const details = localized(settings, 'payment_details', lang);
  const localBox = localPay
    ? `<div class="local-pay-box">
        <h4>${icon('credit-card', 16)}${escapeHtml(t('checkout.localPayTitle'))}</h4>
        <p>${escapeHtml(details || t('checkout.localNote'))}</p>
        <small>${escapeHtml(t('checkout.localPayNote'))}</small>
      </div>`
    : '';

  root.innerHTML = `<div class="modal-backdrop" data-modal-backdrop>
    <div class="modal checkout-modal" role="dialog" aria-modal="true" aria-labelledby="coSuccessTitle">
      <div class="modal-header">
        <div>
          <h3 id="coSuccessTitle">${escapeHtml(t('checkout.title'))}</h3>
        </div>
        <button type="button" class="modal-close" data-close-modal aria-label="${escapeHtml(t('common.close'))}">${icon('x', 19)}</button>
      </div>
      <div class="checkout-success">
        <span class="success-panel-ic">${icon('check', 38)}</span>
        <h3>${escapeHtml(t('checkout.successTitle'))}</h3>
        <p>${escapeHtml(t('checkout.successDesc'))}</p>
        <div class="success-ref-box">
          <span>${escapeHtml(t('checkout.ref'))}</span>
          <strong id="coSuccessRef">${escapeHtml(payload.reference)}</strong>
          <button type="button" class="copy-ref-btn" data-copy-ref="${escapeHtml(payload.reference)}" aria-label="${escapeHtml(t('checkout.ref'))}" title="${escapeHtml(t('checkout.ref'))}">${icon('file-text', 15)}</button>
        </div>
        <div class="success-facts">
          <div class="success-fact"><span>${escapeHtml(t('checkout.totalLabel'))}</span><strong class="is-money">${escapeHtml(formatDZD(payload.total, lang))}</strong></div>
          <div class="success-fact"><span>${escapeHtml(t('checkout.methodLabel'))}</span><strong>${escapeHtml(methodLabel)}</strong></div>
          <div class="success-fact"><span>${escapeHtml(t('checkout.paymentLabel'))}</span><strong>${escapeHtml(payLabel)}</strong></div>
        </div>
        ${localBox}
        <div class="success-actions">
          <a class="btn btn-wa btn-lg" href="${escapeHtml(confirmHref)}" target="_blank" rel="noopener">${icon('whatsapp', 19)}<span>${escapeHtml(t('checkout.wa'))}</span></a>
          ${localPay ? `<a class="btn btn-amber btn-lg" href="${escapeHtml(receiptHref)}" target="_blank" rel="noopener">${icon('whatsapp', 19)}<span>${escapeHtml(t('checkout.localPayWa'))}</span></a>` : ''}
          <button type="button" class="btn btn-outline btn-lg" data-checkout-continue>${icon('bag', 18)}<span>${escapeHtml(t('checkout.continue'))}</span></button>
        </div>
      </div>
    </div>
  </div>`;
  currentModal = { type: 'checkout-success' };
  syncScrollLock();
  setTimeout(() => root.querySelector('[data-checkout-continue]')?.focus({ preventScroll: true }), 40);
}

function localizeCheckoutError(error) {
  const code = String(error?.code || '');
  if (!navigator.onLine) return t('checkout.offline');
  if (code === 'DELIVERY_UNAVAILABLE') return t('checkout.errHomeDisabled');
  if (['INSUFFICIENT_STOCK', 'PRODUCT_UNAVAILABLE', 'INVALID_QTY', 'INVALID_WILAYA', 'PAYMENT_UNAVAILABLE'].includes(code)) {
    return t('checkout.errUnavailable');
  }
  return t('checkout.error');
}

async function handleCheckoutSubmit(event) {
  event.preventDefault();
  const form = el('checkoutForm');
  if (!form) return;
  const draft = readCheckoutDraft();
  if (!draft) return;
  const { lines, subtotal, fee, total } = computeCheckoutTotals(draft);
  if (!lines.length) {
    showCoError(t('checkout.errEmpty'));
    return;
  }
  const { ok, first } = validateCheckout(draft);
  if (!ok) {
    if (first) {
      const node = form.querySelector(`#${first}`);
      node?.focus({ preventScroll: false });
      node?.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    }
    return;
  }
  if (!navigator.onLine && !backend.isDemo) {
    showCoError(t('checkout.offline'));
    return;
  }

  const linesSnapshot = lines.map((l) => ({ ...l }));
  const payload = {
    reference: generateRef('CMD'),
    customer_name: draft.name,
    phone: normalizePhoneLocal(draft.phone),
    wilaya_code: draft.method === 'pickup' ? '47' : draft.wilaya,
    commune: draft.method === 'pickup' ? '' : draft.commune,
    address: draft.method === 'pickup' ? t('checkout.pickupAddress') : draft.address,
    delivery_method: draft.method,
    payment_method: draft.payment,
    notes: draft.notes,
    items: lines.map((l) => ({ product_id: l.id, qty: l.qty })),
    subtotal,
    delivery_fee: fee,
    total,
  };

  const submitBtn = el('coSubmit');
  const submitLabel = submitBtn?.querySelector('span');
  const prevLabel = submitLabel?.textContent || '';
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.classList.add('is-loading');
    submitBtn.setAttribute('aria-busy', 'true');
  }
  if (submitLabel) submitLabel.textContent = t('checkout.submitting');
  showCoError('');

  try {
    await backend.createOrder(payload);
    state.cart = [];
    saveCart();
    renderCart();
    showCheckoutSuccess(payload, linesSnapshot);
    showToast(t('checkout.successTitle'), '', 'check-circle');
  } catch (error) {
    console.warn('[store] createOrder failed', error);
    const code = String(error?.code || '');
    if (['INSUFFICIENT_STOCK', 'PRODUCT_UNAVAILABLE', 'INVALID_QTY', 'PAYMENT_UNAVAILABLE'].includes(code)) {
      await refreshCatalog();
      if (currentModal?.type === 'checkout' && el('checkoutForm')) {
        if (!getCartLines().length) {
          closeModal();
          showToast(t('cart.adjusted'), 'error', 'alert-circle');
          return;
        }
        if (code === 'PAYMENT_UNAVAILABLE') {
          state.settings = await backend.getSettings().catch(() => state.settings);
          syncCheckoutWithSettings();
        }
        showCoError(code === 'PAYMENT_UNAVAILABLE' ? t('checkout.errPayment') : t('checkout.errUnavailable'));
      }
    } else if (code === 'DELIVERY_UNAVAILABLE') {
      const settings = await backend.getSettings().catch(() => null);
      state.settings = { ...(settings || state.settings || SEED.settings), delivery_home_enabled: false };
      writeCache();
      applySettingsUI();
      if (currentModal?.type === 'checkout' && el('checkoutForm')) {
        syncCheckoutWithSettings();
        showCoError(t('checkout.errHomeDisabled'));
      }
    } else if (currentModal?.type === 'checkout' && el('checkoutForm')) {
      showCoError(localizeCheckoutError(error));
    } else {
      showToast(localizeCheckoutError(error), 'error', 'alert-circle');
    }
  } finally {
    if (currentModal?.type === 'checkout' && el('checkoutForm')) {
      const btn = el('coSubmit');
      const label = btn?.querySelector('span');
      if (btn) {
        btn.disabled = false;
        btn.classList.remove('is-loading');
        btn.removeAttribute('aria-busy');
      }
      if (label) label.textContent = prevLabel || t('checkout.submit');
    }
  }
}

// ---------------------------------------------------------------------------
// Inquiry form (availability / prescription upload / consultation)
// ---------------------------------------------------------------------------
function setInquiryError(input, errEl, message) {
  if (errEl) {
    errEl.textContent = message || '';
    errEl.classList.toggle('is-visible', Boolean(message));
  }
  if (input && input.id !== 'inqFile') {
    input.classList.toggle('is-invalid', Boolean(message));
    input.setAttribute('aria-invalid', message ? 'true' : 'false');
  }
}

function clearInquiryErrors() {
  [['inqName', 'errInqName'], ['inqPhone', 'errInqPhone'], ['inqMedicine', 'errInqMedicine'], ['inqMessage', 'errInqMessage']].forEach(([inputId, errId]) => {
    setInquiryError(el(inputId), el(errId), '');
  });
  const fileErr = el('errInqFile');
  if (fileErr) {
    fileErr.textContent = '';
    fileErr.classList.remove('is-visible');
  }
  const formErr = el('errInqForm');
  if (formErr) {
    formErr.textContent = '';
    formErr.classList.remove('is-visible');
  }
}

function updateInquiryFileUI() {
  const drop = el('fileDrop');
  const nameEl = el('inqFileName');
  const removeBtn = el('inqRemoveFile');
  if (!drop || !nameEl || !removeBtn) return;
  if (inquiryFile) {
    drop.classList.add('has-file');
    removeBtn.hidden = false;
    nameEl.textContent = t('verify.fileChosen', { name: `${inquiryFile.name} (${formatFileSize(inquiryFile.size)})` });
  } else {
    drop.classList.remove('has-file');
    removeBtn.hidden = true;
    nameEl.textContent = t('verify.noFile');
  }
}

function validateInquiryFile(file) {
  if (!file) return null;
  if (!ALLOWED_ATTACHMENT_TYPES.includes(file.type)) return t('verify.attachmentType');
  if (file.size > MAX_ATTACHMENT_BYTES) return t('verify.attachmentTooBig');
  return null;
}

function updateInquiryRequirements() {
  const type = el('inqType')?.value || 'availability';
  const medicineInput = el('inqMedicine');
  const messageInput = el('inqMessage');
  const medicineReq = type === 'availability' || type === 'prescription';
  const messageReq = type === 'consultation';
  if (medicineInput) {
    medicineInput.required = medicineReq;
    medicineInput.setAttribute('aria-required', medicineReq ? 'true' : 'false');
  }
  if (messageInput) {
    messageInput.required = messageReq;
    messageInput.setAttribute('aria-required', messageReq ? 'true' : 'false');
  }
  if (el('inqMedicineReq')) el('inqMedicineReq').hidden = !medicineReq;
  if (el('inqMessageReq')) el('inqMessageReq').hidden = !messageReq;
}

function setInquiryFile(file) {
  inquiryFile = file || null;
  const input = el('inqFile');
  if (!inquiryFile && input) input.value = '';
  updateInquiryFileUI();
}

function resetInquiryForm({ keepType = false } = {}) {
  const form = el('inquiryForm');
  if (!form) return;
  const typeValue = keepType ? el('inqType').value : 'availability';
  form.reset();
  if (el('inqType')) el('inqType').value = typeValue;
  setInquiryFile(null);
  clearInquiryErrors();
  updateInquiryRequirements();
}

function showInquiryForm() {
  if (el('inqFormWrap')) el('inqFormWrap').hidden = false;
  if (el('inqSuccess')) el('inqSuccess').hidden = true;
}

function showInquirySuccess(row, payload) {
  const settings = state.settings || SEED.settings;
  const subject = payload.medicine_name || t(`verify.type.${payload.inquiry_type}`);
  const waText = t('wa.inquiryFollowup', { ref: row.reference || payload.reference, subject });
  const waHref = waLink(settings.whatsapp, waText);
  if (el('inqFormWrap')) el('inqFormWrap').hidden = true;
  if (el('inqSuccess')) el('inqSuccess').hidden = false;
  if (el('inqSuccessText')) {
    el('inqSuccessText').innerHTML = `${escapeHtml(t('verify.successDesc', { name: row.customer_name || payload.customer_name }))}<br><span class="inq-ref-pill">${escapeHtml(t('verify.refLabel'))} ${escapeHtml(row.reference || payload.reference)}</span>`;
  }
  const waBtn = el('inqSuccessWa');
  if (waBtn) {
    waBtn.href = waHref;
    waBtn.target = '_blank';
    waBtn.rel = 'noopener';
  }
}

function validateInquiry() {
  clearInquiryErrors();
  const type = el('inqType')?.value || 'availability';
  const name = el('inqName')?.value.trim() || '';
  const phoneRaw = el('inqPhone')?.value.trim() || '';
  const medicine = el('inqMedicine')?.value.trim() || '';
  const message = el('inqMessage')?.value.trim() || '';
  const medicineReq = type === 'availability' || type === 'prescription';
  const messageReq = type === 'consultation';
  let first = null;
  const fail = (inputId, errId, text) => {
    setInquiryError(el(inputId), el(errId), text);
    if (!first && inputId !== 'inqFile') first = inputId;
  };

  if (!name) fail('inqName', 'errInqName', t('verify.required'));
  else if (name.length < 2) fail('inqName', 'errInqName', t('checkout.errName'));
  if (!phoneRaw) fail('inqPhone', 'errInqPhone', t('verify.required'));
  else if (!isValidDzPhone(phoneRaw)) fail('inqPhone', 'errInqPhone', t('verify.phoneInvalid'));
  if (medicineReq && !medicine) fail('inqMedicine', 'errInqMedicine', t('verify.medicineRequired'));
  if (messageReq && !message) fail('inqMessage', 'errInqMessage', t('verify.messageRequired'));

  if (inquiryFile) {
    const fileError = validateInquiryFile(inquiryFile);
    if (fileError) {
      setInquiryError(null, el('errInqFile'), fileError);
      if (!first) first = '__file__';
    }
  }
  if (!first) return null;
  if (first === '__file__') return { ok: false, first: null };
  return { ok: false, first };
}

async function handleInquirySubmit(event) {
  event.preventDefault();
  if (inquirySubmitting) return;
  const result = validateInquiry();
  if (result) {
    if (result.first) {
      const node = el(result.first);
      node?.focus({ preventScroll: false });
      node?.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    }
    return;
  }
  if (!navigator.onLine && !backend.isDemo) {
    const formErr = el('errInqForm');
    if (formErr) {
      formErr.textContent = t('offline.text');
      formErr.classList.add('is-visible');
    }
    return;
  }

  const type = el('inqType').value;
  const payload = {
    reference: generateRef('REQ'),
    customer_name: el('inqName').value.trim(),
    phone: normalizePhoneLocal(el('inqPhone').value),
    inquiry_type: type,
    medicine_name: el('inqMedicine').value.trim(),
    message: el('inqMessage').value.trim(),
  };
  const file = inquiryFile;
  const submitBtn = el('inqSubmit');
  const labelSpan = submitBtn?.querySelector('span');
  const originalLabel = labelSpan?.textContent || '';
  inquirySubmitting = true;
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.classList.add('is-loading');
    submitBtn.setAttribute('aria-busy', 'true');
  }
  if (labelSpan) labelSpan.textContent = t('verify.sending');
  const formErr = el('errInqForm');
  if (formErr) {
    formErr.textContent = '';
    formErr.classList.remove('is-visible');
  }

  try {
    const row = await backend.createInquiry(payload, file);
    showInquirySuccess({ ...payload, ...(row || {}) }, payload);
    setInquiryFile(null);
  } catch (error) {
    console.warn('[store] createInquiry failed', error);
    if (formErr) {
      const offline = !navigator.onLine && !backend.isDemo;
      formErr.textContent = offline ? t('offline.text') : t('verify.error');
      formErr.classList.add('is-visible');
    }
  } finally {
    inquirySubmitting = false;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.classList.remove('is-loading');
      submitBtn.removeAttribute('aria-busy');
    }
    if (labelSpan) labelSpan.textContent = originalLabel || t('verify.submit');
  }
}

function prefillInquiryForProduct(product) {
  const lang = getLang();
  const name = localized(product, 'name', lang);
  showInquiryForm();
  resetInquiryForm();
  if (el('inqType')) el('inqType').value = 'availability';
  if (el('inqMedicine')) el('inqMedicine').value = `${name}${product.size ? ` – ${localized(product, 'size', lang)}` : ''}`;
  if (el('inqMessage')) el('inqMessage').value = t('product.notifyPrefill', { name });
  updateInquiryRequirements();
  clearInquiryErrors();
  el('verify')?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
  setTimeout(() => {
    const nameInput = el('inqName');
    if (nameInput && !nameInput.value.trim()) nameInput.focus({ preventScroll: true });
  }, reducedMotion() ? 0 : 450);
  showToast(t('product.notify'), '', 'bell');
}

// ---------------------------------------------------------------------------
// Language & dynamic refresh
// ---------------------------------------------------------------------------
function applyDynamicLanguage() {
  closeSuggest();
  renderCatalogUI();
  renderCart();
  applySettingsUI();
  paintAccountUI();
  updateInquiryRequirements();
  updateInquiryFileUI();
  if (currentModal?.type === 'product') syncProductModal();
  if (el('offlineBar')) el('offlineBar').hidden = navigator.onLine;
  initHeaderOffset('.site-header');
}

function updateOnlineUI() {
  const bar = el('offlineBar');
  if (bar) bar.hidden = navigator.onLine;
}

// ---------------------------------------------------------------------------
// Event bindings
// ---------------------------------------------------------------------------
function bindEvents() {
  // Language
  el('langSwitch')?.addEventListener('click', () => {
    const next = getLang() === 'ar' ? 'fr' : 'ar';
    setLang(next);
  });
  window.addEventListener('languagechange', applyDynamicLanguage);

  // Search
  const searchInput = el('searchInput');
  const searchForm = el('searchForm');
  const suggestBox = el('searchSuggest');
  const searchClear = el('searchClear');

  searchForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    if (suggestIndex >= 0) {
      const item = suggestBox?.querySelectorAll('.suggest-item')[suggestIndex];
      if (item) { chooseSuggestion(item.dataset.suggestId); return; }
    }
    applySearchFromInput(searchInput?.value || '');
  });

  searchInput?.addEventListener('input', () => {
    if (searchClear) searchClear.hidden = !searchInput.value;
    suggestIndex = -1;
    openSuggestions(searchInput.value);
  });
  searchInput?.addEventListener('focus', () => {
    if (searchInput.value.trim()) openSuggestions(searchInput.value);
  });
  searchInput?.addEventListener('keydown', (event) => {
    const box = suggestBox;
    if (!box || box.hidden) return;
    const items = $$('.suggest-item', box);
    if (event.key === 'ArrowDown') {
      if (!items.length) return;
      event.preventDefault();
      suggestIndex = (suggestIndex + 1) % items.length;
      renderSuggestActive();
    } else if (event.key === 'ArrowUp') {
      if (!items.length) return;
      event.preventDefault();
      suggestIndex = suggestIndex <= 0 ? items.length - 1 : suggestIndex - 1;
      renderSuggestActive();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeSuggest();
    }
  });
  searchClear?.addEventListener('click', () => {
    if (searchInput) {
      searchInput.value = '';
      searchInput.focus();
    }
    searchClear.hidden = true;
    state.search = '';
    closeSuggest();
    renderCatalogUI();
  });
  suggestBox?.addEventListener('click', (event) => {
    const verifyBtn = event.target.closest('[data-suggest-verify]');
    if (verifyBtn) {
      closeSuggest();
      el('verify')?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
      setTimeout(() => el('inqName')?.focus({ preventScroll: true }), reducedMotion() ? 0 : 450);
      return;
    }
    const allBtn = event.target.closest('[data-suggest-all]');
    if (allBtn) {
      applySearchFromInput(searchInput?.value || '');
      return;
    }
    const item = event.target.closest('[data-suggest-id]');
    if (item) chooseSuggestion(item.dataset.suggestId);
  });
  document.addEventListener('click', (event) => {
    if (!event.target.closest?.('.search-wrap')) closeSuggest();
  });
  document.addEventListener('focusin', (event) => {
    if (!event.target.closest?.('.search-wrap')) closeSuggest();
  });

  // Sort
  el('catalogSort')?.addEventListener('change', (event) => {
    state.sort = event.target.value;
    renderCatalog();
  });

  // Category nav
  el('categoryNav')?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-cat]');
    if (!btn) return;
    applyCategory(btn.dataset.cat);
  });

  // Category cards (click + keyboard)
  const cards = el('categoryCards');
  cards?.addEventListener('click', (event) => {
    const card = event.target.closest('[data-cat]');
    if (!card) return;
    applyCategory(card.dataset.cat);
  });
  cards?.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const card = event.target.closest('[data-cat]');
    if (!card) return;
    event.preventDefault();
    applyCategory(card.dataset.cat);
  });

  // Catalog meta reset
  el('catalogMeta')?.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-meta-clear]');
    if (!btn) return;
    resetFilters(btn.dataset.metaClear);
  });
  el('catalogReset')?.addEventListener('click', () => resetFilters('all'));

  // Product grid actions
  const grid = el('productGrid');
  grid?.addEventListener('click', (event) => {
    const addBtn = event.target.closest('[data-add]');
    if (addBtn) {
      addToCart(addBtn.dataset.add, 1);
      return;
    }
    const notifyBtn = event.target.closest('[data-notify]');
    if (notifyBtn) {
      const product = state.products.find((p) => p.id === notifyBtn.dataset.notify);
      if (product) prefillInquiryForProduct(product);
      return;
    }
    const opener = event.target.closest('[data-open-product]');
    if (opener) openProductModal(opener.dataset.openProduct);
  });
  grid?.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const opener = event.target.closest('[data-open-product]');
    if (!opener) return;
    event.preventDefault();
    openProductModal(opener.dataset.openProduct);
  });

  // Inquiry form
  el('inqType')?.addEventListener('change', () => {
    updateInquiryRequirements();
    setInquiryError(el('inqMedicine'), el('errInqMedicine'), '');
    setInquiryError(el('inqMessage'), el('errInqMessage'), '');
  });
  [['inqName', 'errInqName'], ['inqPhone', 'errInqPhone'], ['inqMedicine', 'errInqMedicine'], ['inqMessage', 'errInqMessage']].forEach(([inputId, errId]) => {
    el(inputId)?.addEventListener('input', () => setInquiryError(el(inputId), el(errId), ''));
  });
  el('inqFile')?.addEventListener('change', (event) => {
    const file = event.target.files?.[0] || null;
    const errEl = el('errInqFile');
    if (!file) {
      setInquiryFile(null);
      if (errEl) { errEl.textContent = ''; errEl.classList.remove('is-visible'); }
      return;
    }
    const error = validateInquiryFile(file);
    if (error) {
      setInquiryFile(null);
      if (errEl) { errEl.textContent = error; errEl.classList.add('is-visible'); }
      return;
    }
    if (errEl) { errEl.textContent = ''; errEl.classList.remove('is-visible'); }
    setInquiryFile(file);
  });
  el('inqRemoveFile')?.addEventListener('click', () => {
    setInquiryFile(null);
    const errEl = el('errInqFile');
    if (errEl) { errEl.textContent = ''; errEl.classList.remove('is-visible'); }
  });
  el('inquiryForm')?.addEventListener('submit', handleInquirySubmit);
  el('inqNewBtn')?.addEventListener('click', () => {
    resetInquiryForm({ keepType: false });
    showInquiryForm();
    el('inqName')?.focus();
  });

  // App menu drawer
  const menuDrawer = el('menuDrawer');
  el('menuOpen')?.addEventListener('click', openMenu);
  el('menuClose')?.addEventListener('click', () => closeMenu());
  el('menuLogout')?.addEventListener('click', handleMenuLogout);
  menuDrawer?.addEventListener('click', (event) => {
    const link = event.target.closest('[data-menu-link]');
    if (!link) return;
    if (link.dataset.menuCat) {
      event.preventDefault();
      closeMenu({ restoreFocus: false });
      applyCategory(link.dataset.menuCat);
      return;
    }
    closeMenu({ restoreFocus: false });
  });

  // Cart drawer
  el('cartOpen')?.addEventListener('click', openCart);
  el('mobileCartBar')?.addEventListener('click', openCart);
  el('overlay')?.addEventListener('click', () => {
    if (menuDrawer?.classList.contains('is-open')) {
      closeMenu();
      return;
    }
    closeCart();
  });
  el('cartClose')?.addEventListener('click', () => closeCart());
  const drawer = el('cartDrawer');
  drawer?.addEventListener('click', (event) => {
    const actionEl = event.target.closest('[data-action]');
    if (actionEl) {
      const action = actionEl.dataset.action;
      if (action === 'cart-continue') {
        closeCart();
        scrollToCatalog();
        return;
      }
      if (action === 'cart-checkout') {
        openCheckout();
        return;
      }
    }
    const inc = event.target.closest('[data-cart-inc]');
    if (inc) { changeCartQty(inc.dataset.cartInc, 1); return; }
    const dec = event.target.closest('[data-cart-dec]');
    if (dec) { changeCartQty(dec.dataset.cartDec, -1); return; }
    const remove = event.target.closest('[data-cart-remove]');
    if (remove) { removeCartItem(remove.dataset.cartRemove); return; }
    const opener = event.target.closest('[data-open-product]');
    if (opener) {
      const returnFocus = cartReturnFocus || el('cartOpen');
      openProductModal(opener.dataset.openProduct);
      // The modal's close button should return the user to the cart opener.
      if (!modalReturnFocus) modalReturnFocus = returnFocus;
    }
  });
  drawer?.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const opener = event.target.closest('.cart-item-img[data-open-product], .cart-item-name[data-open-product]');
    if (!opener) return;
    event.preventDefault();
    openProductModal(opener.dataset.openProduct);
  });

  // Modal root: global close, product modal, checkout, success
  const modalRoot = el('modalRoot');
  modalRoot?.addEventListener('click', (event) => {
    if (event.target.classList.contains('modal-backdrop')) {
      closeModal();
      return;
    }
    if (event.target.closest('[data-close-modal]')) {
      closeModal();
      return;
    }
    if (currentModal?.type === 'product') {
      const p = state.products.find((x) => x.id === currentModal.productId);
      if (!p) return;
      const stock = Math.max(0, Math.floor(Number(p.stock) || 0));
      const maxQty = Math.min(MAX_QTY, stock);
      if (event.target.closest('[data-pm-inc]')) {
        if (currentModal.qty < maxQty) {
          currentModal.qty += 1;
          updateProductModalQty();
        }
        return;
      }
      if (event.target.closest('[data-pm-dec]')) {
        if (currentModal.qty > 1) {
          currentModal.qty -= 1;
          updateProductModalQty();
        }
        return;
      }
      if (event.target.closest('[data-pm-add]')) {
        const ok = addToCart(p.id, currentModal.qty, { silent: true });
        if (ok) {
          closeModal({ restoreFocus: false });
          openCart();
          showToast(t('product.added'), '', 'check-circle');
        }
        return;
      }
      if (event.target.closest('[data-pm-notify]')) {
        closeModal({ restoreFocus: false });
        prefillInquiryForProduct(p);
      }
      return;
    }
    if (currentModal?.type === 'checkout-success') {
      const copyBtn = event.target.closest('[data-copy-ref]');
      if (copyBtn) {
        copyText(copyBtn.dataset.copyRef).then((ok) => showToast(ok ? t('common.copied') : t('cart.adjusted'), ok ? '' : 'error', 'file-text'));
        return;
      }
      if (event.target.closest('[data-checkout-continue]')) {
        closeModal({ restoreFocus: false });
        scrollToCatalog();
      }
    }
  });

  modalRoot?.addEventListener('input', (event) => {
    const form = event.target.closest('#checkoutForm');
    if (!form) return;
    if (CO_FIELD_ERRORS[event.target.id]) clearCoFieldError(event.target.id);
    if (el('coError')) el('coError').hidden = true;
    updateCheckoutUI();
  });
  modalRoot?.addEventListener('change', (event) => {
    const form = event.target.closest('#checkoutForm');
    if (!form) return;
    if (CO_FIELD_ERRORS[event.target.id]) clearCoFieldError(event.target.id);
    if (event.target.name === 'coMethod' || event.target.name === 'coPayment' || event.target.id === 'coWilaya') {
      if (el('coError')) el('coError').hidden = true;
      updateCheckoutUI();
    }
  });
  modalRoot?.addEventListener('submit', (event) => {
    if (event.target.id === 'checkoutForm') handleCheckoutSubmit(event);
  });

  // Keyboard: Escape + focus trap
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (modalRoot?.firstElementChild) {
        closeModal();
        return;
      }
      if (menuDrawer?.classList.contains('is-open')) {
        closeMenu();
        return;
      }
      if (drawer?.classList.contains('is-open')) {
        closeCart();
        return;
      }
      if (suggestBox && !suggestBox.hidden) closeSuggest();
      return;
    }
    if (event.key !== 'Tab') return;
    let container = null;
    if (modalRoot?.firstElementChild) container = modalRoot.querySelector('.modal');
    else if (menuDrawer?.classList.contains('is-open')) container = menuDrawer;
    else if (drawer?.classList.contains('is-open')) container = drawer;
    if (!container) return;
    const focusables = $$('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', container)
      .filter((node) => node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden');
    if (!focusables.length) {
      event.preventDefault();
      container.focus?.();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && (document.activeElement === first || !container.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !container.contains(document.activeElement))) {
      event.preventDefault();
      first.focus();
    }
  });

  // Online / offline
  window.addEventListener('online', () => {
    updateOnlineUI();
    refreshCatalog();
    refreshSettings();
  });
  window.addEventListener('offline', updateOnlineUI);

  // PROMO / Nouveautés deep links (#promo, #nouveautes, #new)
  window.addEventListener('hashchange', () => {
    const mode = specialCatFromHash();
    if (!mode || (state.cat === mode && !state.search)) return;
    state.cat = mode;
    state.search = '';
    if (el('searchInput')) el('searchInput').value = '';
    if (el('searchClear')) el('searchClear').hidden = true;
    closeSuggest();
    renderCatalogUI();
    scrollToCatalog();
  });

  // Cross-tab cart & account sync
  window.addEventListener('storage', (event) => {
    if (event.key === CART_KEY) {
      loadCart();
      reconcileCart(false);
      renderCart();
    } else if (event.key === USER_SESSION_KEY) {
      refreshAccountUI();
    }
  });
}

// ---------------------------------------------------------------------------
// Realtime subscriptions & boot
// ---------------------------------------------------------------------------
const debouncedCatalogRefresh = debounce(() => refreshCatalog(), 140);
const debouncedSettingsRefresh = debounce(() => refreshSettings(), 140);

function startRealtime() {
  try {
    // Listen to the public catalog signal (bumped by a trigger on every products change)
    // instead of `products` itself: RLS hides inactive products from anon, so the UPDATE
    // that hides a product would never be delivered to the storefront.
    backend.subscribe('catalog_signals', debouncedCatalogRefresh);
    backend.subscribe('settings', debouncedSettingsRefresh);
  } catch (err) {
    console.warn('[store] realtime subscription failed', err);
  }
}

// Refresh settings only when the page can actually be seen and the network is up.
function refreshSettingsIfVisible() {
  if (document.visibilityState && document.visibilityState !== 'visible') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  debouncedSettingsRefresh();
}

// Extra guarantees on top of Supabase Realtime (store_settings) and the demo BroadcastChannel:
// 1) same-browser tabs sync instantly when the admin dashboard saves settings,
// 2) returning to the tab / regaining network catches up immediately,
// 3) a visible-tab poll every 30 s recovers from any missed Realtime event.
function startSettingsAutoSync() {
  if (!settingsSyncChannel && typeof BroadcastChannel !== 'undefined') {
    try {
      settingsSyncChannel = new BroadcastChannel(SETTINGS_SYNC_CHANNEL);
      settingsSyncChannel.onmessage = (event) => {
        const msg = event.data;
        if (!msg || msg.type !== 'settings-updated') return;
        debouncedSettingsRefresh();
      };
    } catch {
      settingsSyncChannel = null;
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshSettingsIfVisible();
  });
  window.addEventListener('focus', refreshSettingsIfVisible);
  window.addEventListener('online', refreshSettingsIfVisible);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) refreshSettingsIfVisible();
  });
  if (!settingsPollTimer) {
    settingsPollTimer = window.setInterval(refreshSettingsIfVisible, SETTINGS_POLL_MS);
  }
}

async function init() {
  initI18n();
  bindEvents();
  loadCart();
  initHeaderOffset('.site-header');
  initPWA({ notify: (message, type) => showToast(message, type), install: true });
  updateInquiryRequirements();
  updateInquiryFileUI();
  updateOnlineUI();
  const initialSpecial = specialCatFromHash();
  if (initialSpecial) state.cat = initialSpecial;

  await initBackend();
  await loadInitialData();
  await refreshAccountUI();
  startRealtime();
  startSettingsAutoSync();
  initHeaderOffset('.site-header');
  document.documentElement.dataset.storeReady = '1';
}

init().catch((err) => {
  console.error('[store] fatal init error', err);
  // Never leave skeletons shimmering forever: show the seed catalog as a last resort.
  try {
    if (!state.products.length) {
      applyData(fallbackData());
      reconcileCart(false);
      renderCatalogUI();
      renderCart();
      applySettingsUI();
    }
  } catch { /* ignore */ }
  document.documentElement.dataset.storeReady = '1';
});
