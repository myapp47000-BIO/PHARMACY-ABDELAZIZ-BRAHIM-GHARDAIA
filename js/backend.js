// Data layer: Supabase (production) with a fully functional local demo fallback.
// The public site only needs the anon key; admin permissions are enforced by RLS.
import { SEED } from './seed.js';
import {
  generateId, generateRef, normalizePhoneLocal, formatWhatsapp, waLink, consultLink,
  compressImage, productImage, localized, ORDER_STATUSES, INQUIRY_STATUSES, INQUIRY_TYPES, PAYMENT_METHODS,
} from './utils.js';

const CONFIG = window.PHARMACY_CONFIG || {};
const DEMO_KEY = 'pharm_abdelaziz_demo_v2';
const DEMO_SESSION_KEY = 'pharm_abdelaziz_demo_session_v1';
const DEMO_CHANNEL = 'pharm_abdelaziz_demo_channel_v2';
const DEMO_ADMIN = CONFIG.demoAdmin || { email: 'admin@abdelaziz.dz', password: 'Admin@2026' };

const CONFIGURED = Boolean(
  CONFIG.supabaseUrl &&
  CONFIG.supabaseAnonKey &&
  /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(String(CONFIG.supabaseUrl).trim()) &&
  !/YOUR_|PASTE_|CHANGE_ME/i.test(String(CONFIG.supabaseAnonKey))
);

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function fail(code, cause) {
  const err = new Error(code);
  err.code = code;
  if (cause) err.cause = cause;
  return err;
}

function splitNameFile(name = '') {
  const clean = String(name).replace(/[^\w.\-]+/g, '_');
  const idx = clean.lastIndexOf('.');
  const ext = idx > 0 ? clean.slice(idx + 1).toLowerCase().slice(0, 5) : 'bin';
  return { base: idx > 0 ? clean.slice(0, idx) : clean, ext };
}

// Home-delivery toggle compatibility ------------------------------------------------
// The canonical field is `store_settings.delivery_home_enabled` (boolean, default true).
// Databases created before that column existed keep working through a hidden marker
// stored at the end of the free-text `on_call_note_fr` column; the marker is stripped
// from every settings row the app reads, so it is never shown to customers or admins.
const DELIVERY_MARKER_RE = /\[\[pharm:home_delivery=(on|off)\]\]/g;
const DELIVERY_MARKER_LINE_RE = /\n?\[\[pharm:home_delivery=(on|off)\]\]/g;

function stripDeliveryMarker(text) {
  return String(text ?? '').replace(DELIVERY_MARKER_LINE_RE, '');
}

function readDeliveryMarkerNote(note) {
  DELIVERY_MARKER_RE.lastIndex = 0;
  const match = DELIVERY_MARKER_RE.exec(String(note || ''));
  if (!match) return null;
  return match[1] !== 'off';
}

function applyDeliveryMarker(note, enabled) {
  const clean = stripDeliveryMarker(note);
  if (enabled) return clean;
  return `${clean}${clean ? '\n' : ''}[[pharm:home_delivery=off]]`;
}

function normalizeSettingsRow(row) {
  if (!row || typeof row !== 'object') return row;
  const hasColumn = Object.prototype.hasOwnProperty.call(row, 'delivery_home_enabled')
    && row.delivery_home_enabled !== null && row.delivery_home_enabled !== undefined;
  const fromMarker = readDeliveryMarkerNote(row.on_call_note_fr);
  const out = { ...row };
  out.delivery_home_enabled = hasColumn ? Boolean(row.delivery_home_enabled) : (fromMarker === null ? true : fromMarker);
  if (typeof out.on_call_note_fr === 'string') out.on_call_note_fr = stripDeliveryMarker(out.on_call_note_fr);
  if (typeof out.on_call_note_ar === 'string') out.on_call_note_ar = stripDeliveryMarker(out.on_call_note_ar);
  return out;
}

function isMissingSettingsColumn(error, column) {
  if (!error) return false;
  const msg = String(error.message || '');
  return error.code === 'PGRST204'
    || new RegExp(`['"]?${column}['"]?\\s+column`, 'i').test(msg)
    || new RegExp(`column\\s+[^\\s]*${column}[^\\s]*\\s+does not exist`, 'i').test(msg);
}

// ---------------------------------------------------------------------------
// Demo backend (localStorage + BroadcastChannel)
// ---------------------------------------------------------------------------
function createSeedStore() {
  const store = deepClone(SEED);
  const now = Date.now();
  const wilayaByCode = Object.fromEntries(store.wilayas.map((w) => [w.code, w]));
  const productById = Object.fromEntries(store.products.map((p) => [p.id, p]));
  store.orders = (store.demoOrders || []).map((draft, index) => {
    const createdAt = new Date(now - (draft.minutes_ago || 0) * 60000).toISOString();
    const items = draft.items.map((line) => {
      const p = productById[line.product_id];
      return {
        product_id: p.id,
        name_ar: p.name_ar,
        name_fr: p.name_fr,
        unit_price: Number(p.price),
        qty: Number(line.qty),
        line_total: Number(p.price) * Number(line.qty),
        image_url: p.image_url,
      };
    });
    const subtotal = items.reduce((sum, it) => sum + it.line_total, 0);
    const seedSettings = store.settings;
    const deliveryFee = draft.delivery_method === 'pickup'
      ? Number(seedSettings.delivery_fee_pickup) || 0
      : draft.wilaya_code === '47' ? Number(seedSettings.delivery_fee_local) || 0 : Number(seedSettings.delivery_fee_wilaya) || 0;
    const w = wilayaByCode[draft.wilaya_code];
    return {
      id: generateId('ord'),
      order_number: index + 1,
      reference: draft.reference,
      customer_name: draft.customer_name,
      phone: draft.phone,
      wilaya_code: draft.wilaya_code,
      wilaya_name_ar: w?.name_ar || '',
      wilaya_name_fr: w?.name_fr || '',
      commune: draft.commune || '',
      address: draft.address || '',
      delivery_method: draft.delivery_method,
      payment_method: draft.payment_method,
      items,
      subtotal,
      delivery_fee: deliveryFee,
      total: subtotal + deliveryFee,
      notes: draft.notes || '',
      status: draft.status,
      created_at: createdAt,
      updated_at: createdAt,
    };
  });
  store.inquiries = (store.demoInquiries || []).map((draft) => {
    const ts = new Date(now - (draft.minutes_ago || 0) * 60000).toISOString();
    const row = { ...draft, id: generateId('inq'), created_at: ts, updated_at: ts };
    delete row.minutes_ago;
    return row;
  });
  delete store.demoOrders;
  delete store.demoInquiries;
  store.settings = { ...store.settings, updated_at: new Date(now).toISOString() };
  store.products = store.products.map((p) => ({
    ...p,
    created_at: new Date(now).toISOString(),
    updated_at: new Date(now).toISOString(),
  }));
  store._meta = { version: 2, nextOrderNumber: store.orders.length + 1, seededAt: now };
  return store;
}

const demoListeners = new Map();
let demoBC = null;

function ensureDemoChannel() {
  if (demoBC || typeof BroadcastChannel === 'undefined') return;
  demoBC = new BroadcastChannel(DEMO_CHANNEL);
  demoBC.onmessage = (event) => {
    const msg = event.data;
    if (!msg || msg.source === 'local') return;
    dispatchDemo(msg);
  };
}

function dispatchDemo(msg) {
  if (msg.table === '*') {
    for (const table of ['orders', 'inquiries', 'products', 'settings']) {
      for (const cb of demoListeners.get(table) || []) cb({ ...msg, table });
    }
    return;
  }
  for (const cb of demoListeners.get(msg.table) || []) cb(msg);
}

function notifyDemo(table, action, row) {
  const msg = { source: 'remote', table, action, row };
  try { demoBC?.postMessage(msg); } catch { /* ignore */ }
  dispatchDemo({ ...msg, source: 'local' });
}

function readDemoStore() {
  try {
    const raw = localStorage.getItem(DEMO_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed._meta?.version === 2 && Array.isArray(parsed.products)) return parsed;
    }
  } catch { /* rebuild below */ }
  const fresh = createSeedStore();
  writeDemoStore(fresh);
  return fresh;
}

function writeDemoStore(store) {
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify(store));
  } catch (err) {
    console.warn('Demo storage write failed', err);
    throw fail('STORAGE_FULL', err);
  }
}

function demoSession() {
  try {
    const raw = localStorage.getItem(DEMO_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.user?.email) return null;
    return parsed;
  } catch {
    return null;
  }
}

const demoAuthListeners = new Set();
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === DEMO_SESSION_KEY) {
      const session = demoSession();
      for (const cb of demoAuthListeners) {
        try { cb(session); } catch { /* ignore */ }
      }
    }
  });
}

function demoDeliverFee(settings, method, wilayaCode) {
  if (method === 'pickup') return Number(settings.delivery_fee_pickup) || 0;
  if (wilayaCode === '47') return Number(settings.delivery_fee_local) || 0;
  return Number(settings.delivery_fee_wilaya) || 0;
}

function demoCreateOrder(store, payload) {
  const settings = store.settings;
  const method = payload.delivery_method;
  const payment = payload.payment_method;
  if (!['pickup', 'home'].includes(method)) throw fail('INVALID_DELIVERY');
  if (method === 'home' && settings.delivery_home_enabled === false) throw fail('DELIVERY_UNAVAILABLE');
  if (!PAYMENT_METHODS.includes(payment)) throw fail('INVALID_PAYMENT');
  const paymentKey = payment === 'cod' ? 'payment_cod' : `payment_${payment}`;
  if (!settings[paymentKey]) throw fail('PAYMENT_UNAVAILABLE');
  if (!Array.isArray(payload.items) || payload.items.length === 0) throw fail('ORDER_EMPTY');
  if (payload.items.length > 50) throw fail('ORDER_TOO_LARGE');
  const wilayaCode = method === 'pickup' ? '47' : String(payload.wilaya_code || '');
  const wilaya = store.wilayas.find((w) => w.code === wilayaCode);
  if (!wilaya) throw fail('INVALID_WILAYA');

  const cleanItems = [];
  let subtotal = 0;
  for (const line of payload.items) {
    const qty = Number(line.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 20) throw fail('INVALID_QTY');
    const product = store.products.find((p) => p.id === line.product_id);
    if (!product || !product.is_active) throw fail('PRODUCT_UNAVAILABLE');
    if (Number(product.stock) < qty) throw fail('INSUFFICIENT_STOCK');
    const unit = Number(product.price);
    cleanItems.push({
      product_id: product.id, name_ar: product.name_ar, name_fr: product.name_fr,
      unit_price: unit, qty, line_total: unit * qty, image_url: product.image_url,
    });
    subtotal += unit * qty;
  }
  const fee = demoDeliverFee(settings, method, wilayaCode);
  const now = new Date().toISOString();
  const order = {
    id: generateId('ord'),
    order_number: store._meta.nextOrderNumber++,
    reference: payload.reference || generateRef('CMD'),
    customer_name: String(payload.customer_name || '').trim(),
    phone: normalizePhoneLocal(payload.phone),
    wilaya_code: wilayaCode,
    wilaya_name_ar: wilaya.name_ar,
    wilaya_name_fr: wilaya.name_fr,
    commune: String(payload.commune || '').trim(),
    address: method === 'pickup' ? (payload.address || 'استلام من الصيدلية – حي إيدر') : String(payload.address || '').trim(),
    delivery_method: method,
    delivery_fee: fee,
    payment_method: payment,
    items: cleanItems,
    subtotal,
    total: subtotal + fee,
    notes: String(payload.notes || '').trim(),
    status: 'new',
    created_at: now,
    updated_at: now,
  };
  if (!order.customer_name || !/^0[567]\d{8}$/.test(order.phone)) throw fail('INVALID_CUSTOMER');
  if (method === 'home' && (!order.commune || !order.address)) throw fail('INVALID_ADDRESS');
  store.orders.unshift(order);
  writeDemoStore(store);
  notifyDemo('orders', 'INSERT', order);
  return order;
}

async function demoCreateInquiry(payload, file) {
  const store = readDemoStore();
  let attachment_data = null;
  let attachment_name = null;
  let attachment_path = null;
  if (file) {
    attachment_name = file.name;
    attachment_path = `demo/${Date.now()}-${String(file.name).replace(/[^\w.\-]+/g, '_')}`;
    if (file.type === 'image/*' || file.type.startsWith('image/')) {
      try {
        attachment_data = await compressImage(file, 1400, 0.82);
      } catch {
        attachment_data = null;
      }
    }
  }
  const now = new Date().toISOString();
  const row = {
    id: generateId('inq'),
    reference: payload.reference || generateRef('REQ'),
    customer_name: String(payload.customer_name || '').trim(),
    phone: normalizePhoneLocal(payload.phone),
    inquiry_type: payload.inquiry_type,
    medicine_name: String(payload.medicine_name || '').trim(),
    message: String(payload.message || '').trim(),
    attachment_path,
    attachment_name,
    attachment_data,
    status: 'new',
    admin_note: '',
    created_at: now,
    updated_at: now,
  };
  if (!row.customer_name || !/^0[567]\d{8}$/.test(row.phone)) throw fail('INVALID_CUSTOMER');
  if (!INQUIRY_TYPES.includes(row.inquiry_type)) throw fail('INVALID_TYPE');
  store.inquiries.unshift(row);
  writeDemoStore(store);
  notifyDemo('inquiries', 'INSERT', row);
  return row;
}

const demoBackend = {
  mode: 'demo',
  isDemo: true,
  async init() { ensureDemoChannel(); readDemoStore(); },

  async getCategories() {
    return readDemoStore().categories.filter((c) => c.is_active !== false).sort((a, b) => a.sort_order - b.sort_order);
  },
  async getProducts({ includeInactive = false } = {}) {
    const list = readDemoStore().products;
    return deepClone(list.filter((p) => includeInactive || p.is_active).sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99)));
  },
  async getSettings() {
    const settings = deepClone(readDemoStore().settings);
    settings.delivery_home_enabled = settings.delivery_home_enabled !== false;
    return settings;
  },
  async createOrder(payload) {
    const store = readDemoStore();
    return deepClone(demoCreateOrder(store, payload));
  },
  async createInquiry(payload, file) {
    return demoCreateInquiry(payload, file);
  },
  subscribe(table, cb) {
    ensureDemoChannel();
    // Demo mode has no RLS and no separate signal table: the storefront's `catalog_signals`
    // subscription maps to the local `products` channel that demo product writes notify.
    const key = table === 'catalog_signals' ? 'products' : table;
    if (!demoListeners.has(key)) demoListeners.set(key, new Set());
    const set = demoListeners.get(key);
    const entry = (msg) => cb(msg);
    set.add(entry);
    return () => set.delete(entry);
  },

  async signIn(email, password) {
    const okEmail = String(email || '').trim().toLowerCase() === String(DEMO_ADMIN.email).toLowerCase();
    const okPass = String(password || '') === String(DEMO_ADMIN.password);
    if (!okEmail || !okPass) throw fail('INVALID_CREDENTIALS');
    const session = { user: { id: 'demo-admin', email: DEMO_ADMIN.email, role: 'admin' }, created_at: new Date().toISOString() };
    localStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(session));
    for (const cb of demoAuthListeners) { try { cb(session); } catch { /* ignore */ } }
    return session;
  },
  async signOut() {
    localStorage.removeItem(DEMO_SESSION_KEY);
    for (const cb of demoAuthListeners) { try { cb(null); } catch { /* ignore */ } }
  },
  async getSession() { return demoSession(); },
  onAuthStateChange(cb) {
    demoAuthListeners.add(cb);
    return () => demoAuthListeners.delete(cb);
  },
  async isAdmin() { return Boolean(demoSession()); },
  async sendEmailOtp() { throw fail('NOT_DEMO'); },
  async verifyEmailOtp() { throw fail('NOT_DEMO'); },
  async resetPasswordForEmail() { throw fail('NOT_DEMO'); },
  async recoverSessionFromUrl() { return { active: false, kind: null, session: null, error: null }; },
  async updatePassword() { throw fail('NOT_DEMO'); },

  async getOrders() {
    return deepClone(readDemoStore().orders.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at)));
  },
  async updateOrderStatus(id, status) {
    if (!ORDER_STATUSES.includes(status)) throw fail('INVALID_STATUS');
    const store = readDemoStore();
    const row = store.orders.find((o) => o.id === id);
    if (!row) throw fail('ORDER_NOT_FOUND');
    row.status = status;
    row.updated_at = new Date().toISOString();
    writeDemoStore(store);
    notifyDemo('orders', 'UPDATE', deepClone(row));
    return deepClone(row);
  },
  async getInquiries() {
    return deepClone(readDemoStore().inquiries.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at)));
  },
  async updateInquiry(id, patch) {
    const store = readDemoStore();
    const row = store.inquiries.find((i) => i.id === id);
    if (!row) throw fail('INQUIRY_NOT_FOUND');
    if (patch.status !== undefined) {
      if (!INQUIRY_STATUSES.includes(patch.status)) throw fail('INVALID_STATUS');
      row.status = patch.status;
    }
    if (patch.admin_note !== undefined) row.admin_note = String(patch.admin_note || '');
    row.updated_at = new Date().toISOString();
    writeDemoStore(store);
    notifyDemo('inquiries', 'UPDATE', deepClone(row));
    return deepClone(row);
  },
  async saveProduct(product) {
    const store = readDemoStore();
    const now = new Date().toISOString();
    const id = product.id || generateId('p');
    const row = { ...product, id };
    const idx = store.products.findIndex((p) => p.id === id);
    let saved;
    if (idx >= 0) {
      saved = { ...store.products[idx], ...row, updated_at: now };
      store.products[idx] = saved;
    } else {
      const maxSort = store.products.reduce((m, p) => Math.max(m, Number(p.sort_order) || 0), 0);
      saved = { ...row, sort_order: row.sort_order ?? maxSort + 1, created_at: now, updated_at: now };
      store.products.push(saved);
    }
    writeDemoStore(store);
    notifyDemo('products', idx >= 0 ? 'UPDATE' : 'INSERT', deepClone(saved));
    return deepClone(saved);
  },
  async setProductActive(id, isActive) {
    const store = readDemoStore();
    const row = store.products.find((p) => p.id === id);
    if (!row) throw fail('PRODUCT_NOT_FOUND');
    row.is_active = Boolean(isActive);
    row.updated_at = new Date().toISOString();
    writeDemoStore(store);
    notifyDemo('products', 'UPDATE', deepClone(row));
    return deepClone(row);
  },
  async deleteProduct(id) {
    const store = readDemoStore();
    const idx = store.products.findIndex((p) => p.id === id);
    if (idx < 0) throw fail('PRODUCT_NOT_FOUND');
    const [removed] = store.products.splice(idx, 1);
    writeDemoStore(store);
    notifyDemo('products', 'DELETE', deepClone(removed));
    return true;
  },
  async uploadProductImage(file) {
    const url = await compressImage(file, 900, 0.84);
    if (!url) throw fail('INVALID_IMAGE');
    return url;
  },
  async updateSettings(patch) {
    const store = readDemoStore();
    const nextPatch = { ...patch };
    if (nextPatch.delivery_home_enabled !== undefined) nextPatch.delivery_home_enabled = Boolean(nextPatch.delivery_home_enabled);
    store.settings = { ...store.settings, ...nextPatch, updated_at: new Date().toISOString() };
    writeDemoStore(store);
    notifyDemo('settings', 'UPDATE', deepClone(store.settings));
    const saved = deepClone(store.settings);
    saved.delivery_home_enabled = saved.delivery_home_enabled !== false;
    return saved;
  },
  async getAttachmentUrl(inquiry) {
    return inquiry?.attachment_data || null;
  },
  async resetDemoData() {
    const fresh = createSeedStore();
    writeDemoStore(fresh);
    notifyDemo('*', 'RESET', null);
    return true;
  },
};

// ---------------------------------------------------------------------------
// Supabase backend
// ---------------------------------------------------------------------------
let supabaseClient = null;
const supaListeners = [];

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) { resolve(); return; }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('SSCRIPT_LOAD_FAILED'));
    document.head.appendChild(s);
  });
}

async function initSupabase() {
  if (!window.supabase?.createClient) await loadScript('js/vendor/supabase.js');
  if (!window.supabase?.createClient) throw new Error('SUPABASE_LIBRARY_MISSING');
  supabaseClient = window.supabase.createClient(String(CONFIG.supabaseUrl).trim().replace(/\/$/, ''), String(CONFIG.supabaseAnonKey).trim(), {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'pharm_abdelaziz_auth' },
  });
  return supabaseClient;
}

function supaError(error, fallback = 'SUPABASE_ERROR') {
  const err = new Error(error?.message || fallback);
  const msg = String(error?.message || '');
  // Business-rule errors raised by our database triggers (SQLSTATE P0001) carry a short
  // machine code as their message (e.g. INSUFFICIENT_STOCK, PAYMENT_UNAVAILABLE); surface it as err.code.
  err.code = (error?.code === 'P0001' && /^[A-Z][A-Z0-9_]{2,40}$/.test(msg)) ? msg : (error?.code || fallback);
  err.details = error?.details;
  err.hint = error?.hint;
  return err;
}

function handleChannelStatus(status, name) {
  if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') console.warn(`[realtime:${name}] ${status}`);
}

// supabase-js only pushes the user JWT to Realtime after the first channel JOIN succeeds, so
// a channel created right after login/reload briefly joins with the anon key. For RLS-protected
// tables (orders/inquiries) the first event could then fail authorization. Push the current
// session token (or the anon key after sign-out) BEFORE subscribing to any channel.
async function syncRealtimeAuth(session) {
  if (!supabaseClient?.realtime) return;
  const token = session?.access_token || String(CONFIG.supabaseAnonKey || '').trim();
  if (!token) return;
  try {
    await supabaseClient.realtime.setAuth(token);
  } catch (err) {
    console.warn('[realtime] auth sync failed', err);
  }
}

const supabaseBackend = {
  mode: 'supabase',
  isDemo: false,
  async init() { await initSupabase(); },

  async getCategories() {
    const { data, error } = await supabaseClient.from('categories').select('*').eq('is_active', true).order('sort_order', { ascending: true });
    if (error) throw supaError(error);
    return data || [];
  },
  async getProducts({ includeInactive = false } = {}) {
    let query = supabaseClient.from('products').select('*').order('sort_order', { ascending: true });
    if (!includeInactive) query = query.eq('is_active', true);
    const { data, error } = await query;
    if (error) throw supaError(error);
    return data || [];
  },
  async getSettings() {
    const { data, error } = await supabaseClient.from('store_settings').select('*').eq('id', 1).single();
    if (error) throw supaError(error);
    return normalizeSettingsRow(data);
  },
  async createOrder(payload) {
    const row = {
      reference: payload.reference,
      customer_name: payload.customer_name,
      phone: payload.phone,
      wilaya_code: payload.wilaya_code,
      commune: payload.commune,
      address: payload.address,
      delivery_method: payload.delivery_method,
      payment_method: payload.payment_method,
      notes: payload.notes || '',
      items: payload.items.map((it) => ({ product_id: it.product_id, qty: it.qty })),
    };
    const { error } = await supabaseClient.from('orders').insert(row);
    if (error) throw supaError(error);
    return payload;
  },
  async createInquiry(payload, file) {
    const row = {
      reference: payload.reference,
      customer_name: payload.customer_name,
      phone: payload.phone,
      inquiry_type: payload.inquiry_type,
      medicine_name: payload.medicine_name || '',
      message: payload.message || '',
      attachment_path: null,
      attachment_name: null,
    };
    if (file) {
      const { ext } = splitNameFile(file.name);
      const path = `${payload.reference}-${generateId('f').slice(-8)}.${ext}`;
      const up = await supabaseClient.storage.from('prescriptions').upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
      if (up.error) throw supaError(up.error, 'UPLOAD_FAILED');
      row.attachment_path = path;
      row.attachment_name = file.name;
    }
    const { error } = await supabaseClient.from('inquiries').insert(row);
    if (error) throw supaError(error);
    return { ...row, status: 'new' };
  },
  subscribe(table, cb) {
    // Logical name mapping: the app's `settings` is the Postgres table `store_settings`;
    // the storefront's `catalog_signals` subscription is the real public signal table
    // (demo mode maps it to the local `products` channel inside the demo backend).
    const dbTable = table === 'settings' ? 'store_settings' : table;
    const channel = supabaseClient
      .channel(`pharm-${table}-${Math.random().toString(36).slice(2, 9)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: dbTable }, (payload) => {
        cb({ table, action: payload.eventType, row: payload.new && Object.keys(payload.new).length ? payload.new : payload.old });
      })
      .subscribe((status) => handleChannelStatus(status, table));
    const entry = { channel, cb };
    supaListeners.push(entry);
    return () => {
      const i = supaListeners.indexOf(entry);
      if (i >= 0) supaListeners.splice(i, 1);
      try { supabaseClient.removeChannel(channel); } catch { /* ignore */ }
    };
  },

  async signIn(email, password) {
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email: String(email || '').trim(), password: String(password || '') });
    if (error) {
      const err = fail('INVALID_CREDENTIALS', error);
      throw err;
    }
    let admin = false;
    try {
      admin = await supabaseBackend.isAdmin();
    } catch (err) {
      await supabaseClient.auth.signOut().catch(() => {});
      throw err;
    }
    if (!admin) {
      await supabaseClient.auth.signOut().catch(() => {});
      throw fail('NOT_ADMIN');
    }
    await syncRealtimeAuth(data.session);
    return data.session;
  },
  async signOut() {
    const { error } = await supabaseClient.auth.signOut();
    if (error) throw supaError(error);
    await syncRealtimeAuth(null);
  },
  async getSession() {
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) throw supaError(error);
    const session = data.session || null;
    await syncRealtimeAuth(session);
    return session;
  },
  onAuthStateChange(cb) {
    const { data } = supabaseClient.auth.onAuthStateChange((_event, session) => {
      syncRealtimeAuth(session);
      cb(session);
    });
    return () => { try { data.subscription.unsubscribe(); } catch { /* ignore */ } };
  },
  async isAdmin() {
    const { data, error } = await supabaseClient.rpc('is_admin');
    if (error) {
      if (/is_admin/i.test(error.message || '') || error.code === 'PGRST202') throw fail('SETUP_INCOMPLETE', error);
      throw supaError(error);
    }
    return data === true;
  },

  // Passwordless admin sign-in: emails a 6-digit OTP to the existing admin address
  // (never creates a new user; the email template must include {{ .Token }}).
  async sendEmailOtp(email, redirectTo) {
    const options = { shouldCreateUser: false };
    if (redirectTo) options.emailRedirectTo = redirectTo;
    const { error } = await supabaseClient.auth.signInWithOtp({
      email: String(email || '').trim(),
      options,
    });
    if (error) throw supaError(error, 'OTP_SEND_FAILED');
    return true;
  },

  // Verifies the emailed 6-digit OTP, opens a real Supabase Auth session and requires
  // membership in public.admins (RLS still protects every dashboard query).
  async verifyEmailOtp(email, token) {
    const { data, error } = await supabaseClient.auth.verifyOtp({
      email: String(email || '').trim(),
      token: String(token || '').trim(),
      type: 'email',
    });
    if (error) throw supaError(error, 'OTP_INVALID');
    let admin = false;
    try {
      admin = await supabaseBackend.isAdmin();
    } catch (err) {
      await supabaseClient.auth.signOut().catch(() => {});
      throw err;
    }
    if (!admin) {
      await supabaseClient.auth.signOut().catch(() => {});
      throw fail('NOT_ADMIN');
    }
    const session = data?.session || null;
    await syncRealtimeAuth(session);
    return session;
  },

  // Sends the Supabase password-recovery email (link redirects back to redirectTo).
  async resetPasswordForEmail(email, redirectTo) {
    const options = redirectTo ? { redirectTo } : undefined;
    const { error } = await supabaseClient.auth.resetPasswordForEmail(String(email || '').trim(), options);
    if (error) throw supaError(error, 'RESET_FAILED');
    return true;
  },

  // Handles an email-link landing on login.html:
  //  - password recovery: #access_token…&type=recovery, ?code=…, ?token_hash=…&type=recovery
  //  - passwordless magic link: #access_token…&type=magiclink, ?token_hash=…&type=magiclink
  // Establishes the session and strips the one-time tokens from the URL.
  async recoverSessionFromUrl() {
    if (typeof window === 'undefined') return { active: false, kind: null, session: null, error: null };
    const url = new URL(window.location.href);
    const hashParams = new URLSearchParams(String(url.hash || '').replace(/^#/, ''));
    const query = url.searchParams;
    const stripLinkParams = () => {
      const clean = new URL(url.href);
      clean.hash = '';
      ['code', 'token_hash', 'type', 'error', 'error_code', 'error_description'].forEach((k) => clean.searchParams.delete(k));
      try { window.history.replaceState(null, '', clean.pathname + clean.search + clean.hash); } catch { /* ignore */ }
    };
    const errCode = hashParams.get('error_code') || query.get('error_code') || hashParams.get('error') || query.get('error');
    if (errCode) {
      const desc = hashParams.get('error_description') || query.get('error_description') || errCode;
      if (hashParams.has('error') || hashParams.has('error_code') || query.has('error') || query.has('error_code') || query.has('error_description')) stripLinkParams();
      const err = new Error(desc);
      err.code = errCode;
      return { active: false, kind: null, session: null, error: err };
    }
    const type = hashParams.get('type') || query.get('type') || '';
    const accessToken = hashParams.get('access_token');
    const refreshToken = hashParams.get('refresh_token');
    const failCode = type === 'magiclink' ? 'MAGICLINK_FAILED' : 'RECOVERY_FAILED';
    let res = null;
    let kind = null;
    if (accessToken && refreshToken && (type === 'recovery' || type === 'magiclink')) {
      kind = type;
      res = await supabaseClient.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    } else if (query.get('code')) {
      kind = 'recovery';
      res = await supabaseClient.auth.exchangeCodeForSession(query.get('code'));
    } else if (query.get('token_hash') && (type === 'recovery' || type === 'magiclink')) {
      kind = type;
      res = await supabaseClient.auth.verifyOtp({ type, token_hash: query.get('token_hash') });
    }
    if (!kind) return { active: false, kind: null, session: null, error: null };
    stripLinkParams();
    if (res?.error) throw supaError(res.error, failCode);
    const session = res?.data?.session || null;
    if (!session) return { active: false, kind, session: null, error: fail(failCode) };
    await syncRealtimeAuth(session);
    return { active: true, kind, session, error: null };
  },

  async updatePassword(password) {
    const { data, error } = await supabaseClient.auth.updateUser({ password: String(password || '') });
    if (error) throw supaError(error, 'PASSWORD_UPDATE_FAILED');
    return data?.user || null;
  },

  async getOrders() {
    const { data, error } = await supabaseClient.from('orders').select('*').order('created_at', { ascending: false });
    if (error) throw supaError(error);
    return data || [];
  },
  async updateOrderStatus(id, status) {
    if (!ORDER_STATUSES.includes(status)) throw fail('INVALID_STATUS');
    const { data, error } = await supabaseClient.from('orders').update({ status, updated_at: new Date().toISOString() }).eq('id', id).select('*').single();
    if (error) throw supaError(error);
    return data;
  },
  async getInquiries() {
    const { data, error } = await supabaseClient.from('inquiries').select('*').order('created_at', { ascending: false });
    if (error) throw supaError(error);
    return data || [];
  },
  async updateInquiry(id, patch) {
    const update = { updated_at: new Date().toISOString() };
    if (patch.status !== undefined) {
      if (!INQUIRY_STATUSES.includes(patch.status)) throw fail('INVALID_STATUS');
      update.status = patch.status;
    }
    if (patch.admin_note !== undefined) update.admin_note = String(patch.admin_note || '');
    const { data, error } = await supabaseClient.from('inquiries').update(update).eq('id', id).select('*').single();
    if (error) throw supaError(error);
    return data;
  },
  async saveProduct(product) {
    const now = new Date().toISOString();
    const row = {
      id: product.id || generateId('p'),
      category_id: product.category_id,
      name_ar: product.name_ar,
      name_fr: product.name_fr,
      short_desc_ar: product.short_desc_ar || '',
      short_desc_fr: product.short_desc_fr || '',
      description_ar: product.description_ar || '',
      description_fr: product.description_fr || '',
      brand: product.brand || '',
      size: product.size || '',
      price: Number(product.price) || 0,
      old_price: product.old_price === null || product.old_price === '' || product.old_price === undefined ? null : Number(product.old_price),
      stock: Number.isFinite(Number(product.stock)) ? Math.max(0, Math.trunc(Number(product.stock))) : 0,
      is_active: product.is_active !== false,
      is_featured: Boolean(product.is_featured),
      badge_ar: product.badge_ar || null,
      badge_fr: product.badge_fr || null,
      tags: Array.isArray(product.tags) ? product.tags : [],
      image_url: product.image_url || 'assets/products/placeholder.svg',
      usage_ar: product.usage_ar || '',
      usage_fr: product.usage_fr || '',
      sort_order: product.sort_order ?? undefined,
      updated_at: now,
    };
    if (row.sort_order === undefined) delete row.sort_order;
    if (!row.category_id || !row.name_ar || !row.name_fr) throw fail('INVALID_PRODUCT');
    if (!(row.price >= 0)) throw fail('INVALID_PRICE');
    if (row.old_price !== null && !(row.old_price > row.price)) throw fail('INVALID_OLD_PRICE');
    const { data, error } = await supabaseClient.from('products').upsert(row, { onConflict: 'id' }).select('*').single();
    if (error) throw supaError(error);
    return data;
  },
  async setProductActive(id, isActive) {
    const { data, error } = await supabaseClient.from('products').update({ is_active: Boolean(isActive), updated_at: new Date().toISOString() }).eq('id', id).select('*').single();
    if (error) throw supaError(error);
    return data;
  },
  async deleteProduct(id) {
    const { error } = await supabaseClient.from('products').delete().eq('id', id);
    if (error) throw supaError(error);
    return true;
  },
  async uploadProductImage(file) {
    if (!file || !file.type.startsWith('image/')) throw fail('INVALID_IMAGE');
    const { base, ext } = splitNameFile(file.name || 'image');
    const path = `products/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${base.slice(0, 24)}.${ext}`;
    const { error } = await supabaseClient.storage.from('product-images').upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw supaError(error, 'UPLOAD_FAILED');
    const { data } = supabaseClient.storage.from('product-images').getPublicUrl(path);
    return data.publicUrl;
  },
  async updateSettings(patch) {
    const allowed = [
      'phone', 'whatsapp', 'is_open', 'is_on_call', 'hours_ar', 'hours_fr', 'on_call_note_ar', 'on_call_note_fr',
      'delivery_fee_pickup', 'delivery_fee_local', 'delivery_fee_wilaya', 'delivery_home_enabled',
      'payment_cod', 'payment_baridimob', 'payment_cib', 'payment_ccp', 'payment_details_ar', 'payment_details_fr',
    ];
    const update = { updated_at: new Date().toISOString() };
    for (const key of allowed) if (patch[key] !== undefined) update[key] = patch[key];
    if (update.delivery_home_enabled !== undefined) update.delivery_home_enabled = Boolean(update.delivery_home_enabled);
    let { data, error } = await supabaseClient.from('store_settings').update(update).eq('id', 1).select('*').single();
    if (error && update.delivery_home_enabled !== undefined && isMissingSettingsColumn(error, 'delivery_home_enabled')) {
      // Older live database without the delivery_home_enabled column: keep the toggle in a
      // hidden marker inside on_call_note_fr so the setting still persists for all visitors.
      const legacy = { ...update };
      delete legacy.delivery_home_enabled;
      let note = legacy.on_call_note_fr;
      if (note === undefined) {
        const current = await supabaseClient.from('store_settings').select('on_call_note_fr').eq('id', 1).single();
        note = current.error ? '' : (current.data?.on_call_note_fr || '');
      }
      legacy.on_call_note_fr = applyDeliveryMarker(note, update.delivery_home_enabled);
      const retry = await supabaseClient.from('store_settings').update(legacy).eq('id', 1).select('*').single();
      data = retry.data;
      error = retry.error;
    }
    if (error) throw supaError(error);
    return normalizeSettingsRow(data);
  },
  async getAttachmentUrl(inquiry) {
    if (!inquiry?.attachment_path) return null;
    const { data, error } = await supabaseClient.storage.from('prescriptions').createSignedUrl(inquiry.attachment_path, 600);
    if (error) throw supaError(error);
    return data?.signedUrl || null;
  },
  async resetDemoData() { throw fail('NOT_DEMO'); },
};

// Resolve once; both pages call `await backend.init()` before use.
const backend = CONFIGURED ? supabaseBackend : demoBackend;

export async function initBackend() {
  await backend.init();
  return backend;
}

export { backend, CONFIGURED as isSupabaseConfigured, DEMO_ADMIN };
