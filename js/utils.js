// Shared helpers for the storefront and the admin dashboard.
export const CONSULT_URL_AR =
  'https://wa.me/213559784153?text=السلام%20عليكم%20صيدلية%20عبد%20العزيز%20ابراهيم،%20أريد%20التحقق%20من%20توفر%20دواء%20أو%20الاستشارة';

export const CONSULT_TEXT_AR = 'السلام عليكم صيدلية عبد العزيز ابراهيم، أريد التحقق من توفر دواء أو الاستشارة';
export const CONSULT_TEXT_FR = 'Bonjour Pharmacie Abdelaziz Ibrahim, je souhaite vérifier la disponibilité d’un médicament ou demander un conseil';

export const ORDER_STATUSES = ['new', 'preparing', 'out_for_delivery', 'completed', 'cancelled'];
export const INQUIRY_STATUSES = ['new', 'answered', 'available', 'unavailable'];
export const INQUIRY_TYPES = ['availability', 'prescription', 'consultation'];
export const PAYMENT_METHODS = ['cod', 'baridimob', 'cib', 'ccp'];

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function normalizeText(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizePhoneLocal(raw) {
  let digits = String(raw ?? '').replace(/[^\d+]/g, '').replace(/^\+/, '');
  if (digits.startsWith('213')) digits = '0' + digits.slice(3);
  return digits.replace(/\D/g, '');
}

export function isValidDzPhone(raw) {
  const local = normalizePhoneLocal(raw);
  return /^0[567]\d{8}$/.test(local);
}

export function phoneToIntl(raw) {
  const local = normalizePhoneLocal(raw);
  if (local.startsWith('0')) return '213' + local.slice(1);
  return local;
}

export function formatWhatsapp(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.startsWith('0')) return '213' + digits.slice(1);
  return digits;
}

export function waLink(number, text = '') {
  const n = formatWhatsapp(number);
  const base = `https://wa.me/${n}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

export function consultLink(settings, lang = 'ar') {
  const number = settings?.whatsapp || '213559784153';
  const isDefault = formatWhatsapp(number) === '213559784153';
  if (lang === 'ar' && isDefault) return CONSULT_URL_AR;
  const text = lang === 'ar' ? CONSULT_TEXT_AR : CONSULT_TEXT_FR;
  return waLink(number, text);
}

export function formatNumber(n, lang = 'ar') {
  const value = Number(n) || 0;
  try {
    return new Intl.NumberFormat(lang === 'ar' ? 'ar-DZ-u-nu-latn' : 'fr-DZ', { maximumFractionDigits: 0 }).format(value);
  } catch {
    return value.toLocaleString('fr-FR', { maximumFractionDigits: 0 });
  }
}

export function formatDZD(n, lang = 'ar') {
  return `${formatNumber(n, lang)} ${lang === 'ar' ? 'د.ج' : 'DA'}`;
}

export function formatDate(iso, lang = 'ar') {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-DZ' : 'fr-DZ', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
      numberingSystem: 'latn', calendar: 'gregory',
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

export function formatDateShort(iso, lang = 'ar') {
  if (!iso) return '—';
  const d = new Date(iso);
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-DZ' : 'fr-DZ', {
      day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
      numberingSystem: 'latn', calendar: 'gregory',
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

export function timeAgo(iso, lang = 'ar') {
  if (!iso) return '';
  const d = new Date(iso).getTime();
  if (Number.isNaN(d)) return '';
  const diff = Math.round((d - Date.now()) / 60000); // minutes, negative for past
  const rtf = new Intl.RelativeTimeFormat(lang === 'ar' ? 'ar' : 'fr', { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 1) return rtf.format(0, 'minute');
  if (abs < 60) return rtf.format(diff, 'minute');
  if (abs < 60 * 24) return rtf.format(Math.round(diff / 60), 'hour');
  if (abs < 60 * 24 * 30) return rtf.format(Math.round(diff / (60 * 24)), 'day');
  return formatDateShort(iso, lang);
}

export function generateRef(prefix = 'CMD') {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(5);
  if (globalThis.crypto?.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  const code = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  return `${prefix}-${code}`;
}

export function generateId(prefix = 'id') {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${crypto.randomUUID()}`;
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function debounce(fn, wait = 180) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function localized(obj, field, lang = 'ar') {
  if (!obj) return '';
  const suffix = lang === 'ar' ? 'ar' : 'fr';
  return obj[`${field}_${suffix}`] || obj[`${field}_ar`] || obj[field] || '';
}

export function productImage(product) {
  return product?.image_url || 'assets/products/placeholder.svg';
}

export function fileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('FILE_READ_ERROR'));
    reader.readAsDataURL(file);
  });
}

/** Compress an image in the browser to keep demo-localStorage and previews light. */
export async function compressImage(file, maxSize = 1000, quality = 0.82) {
  if (!file || !file.type.startsWith('image/')) return null;
  if (file.type === 'image/svg+xml') return fileToDataURL(file);
  const dataUrl = await fileToDataURL(file);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      try { resolve(canvas.toDataURL('image/jpeg', quality)); }
      catch { resolve(dataUrl); }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export function todayStartISO(d = new Date()) {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  return copy.toISOString();
}

export function formatFileSize(bytes) {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
