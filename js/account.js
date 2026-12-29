// Local account session for storefront visitors and the approved administrator.
// Regular visitors sign in with email + phone only (no password).
// Admin UI visibility is always re-checked against the real Supabase Auth session + RLS.
import { formatWhatsapp, normalizePhoneLocal } from './utils.js';

const CONFIG = window.PHARMACY_CONFIG || {};

export const USER_SESSION_KEY = 'pharm_abdelaziz_user_v1';
export const DEFAULT_ADMIN_EMAIL = 'myapp47000@gmail.com';
export const DEFAULT_ADMIN_PHONE = '0549659691';

// Static pharmacy facts (address, landline, insurance, map) shared by the storefront,
// the sign-in pages, the dashboard and the printed receipts. They live in config.js.
export const DEFAULT_PHARMACY = {
  nameAr: 'صيدلية عبد العزيز إبراهيم',
  nameFr: 'Pharmacie Abdelaziz Ibrahim',
  addressAr: 'حي إيدر، بني يزقن، بنورة، غرداية',
  addressFr: 'Hay Idder, Beni Isguen, Bounoura, Ghardaïa',
  landline: '029587228',
  mobile: '0559784153',
  whatsapp: '213559784153',
  mapsUrl: 'https://maps.app.goo.gl/7Fk2imvcwqxbZgmh8',
  insuranceAr: 'متعاقدة مع صندوق الضمان الاجتماعي CNAS و CASNOS',
  insuranceFr: 'Conventionnée avec la CNAS et la CASNOS',
};

export function getPharmacyInfo() {
  const raw = CONFIG && typeof CONFIG.pharmacy === 'object' && CONFIG.pharmacy ? CONFIG.pharmacy : {};
  const info = { ...DEFAULT_PHARMACY };
  for (const key of Object.keys(DEFAULT_PHARMACY)) {
    const value = raw[key];
    if (typeof value === 'string' && value.trim()) info[key] = value.trim();
  }
  info.landline = normalizePhoneLocal(info.landline) || DEFAULT_PHARMACY.landline;
  info.mobile = normalizePhoneLocal(info.mobile) || DEFAULT_PHARMACY.mobile;
  info.whatsapp = formatWhatsapp(info.whatsapp) || DEFAULT_PHARMACY.whatsapp;
  if (!/^https?:\/\//i.test(info.mapsUrl)) info.mapsUrl = DEFAULT_PHARMACY.mapsUrl;
  return info;
}

export function normalizeEmail(value) {
  return String(value ?? '').trim().toLowerCase();
}

export function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(value));
}

export function getAdminIdentity() {
  return {
    email: normalizeEmail(CONFIG.adminEmail || DEFAULT_ADMIN_EMAIL),
    phone: normalizePhoneLocal(CONFIG.adminPhone || DEFAULT_ADMIN_PHONE),
  };
}

// The dashboard is reserved for this exact email + phone pair.
export function isAdminIdentity(email, phone) {
  const admin = getAdminIdentity();
  return normalizeEmail(email) === admin.email && normalizePhoneLocal(phone) === admin.phone;
}

export function getUserSession() {
  try {
    const raw = localStorage.getItem(USER_SESSION_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return null;
    const email = normalizeEmail(data.email);
    const phone = normalizePhoneLocal(data.phone);
    if (!isValidEmail(email) || !phone) return null;
    const admin = data.role === 'admin' && data.adminVerified === true && isAdminIdentity(email, phone);
    return {
      email,
      phone,
      role: admin ? 'admin' : 'user',
      adminVerified: admin,
      loggedInAt: data.loggedInAt || null,
    };
  } catch {
    return null;
  }
}

export function saveUserSession({ email, phone, role = 'user', adminVerified = false }) {
  const cleanEmail = normalizeEmail(email);
  const cleanPhone = normalizePhoneLocal(phone);
  const admin = role === 'admin' && adminVerified === true && isAdminIdentity(cleanEmail, cleanPhone);
  const session = {
    email: cleanEmail,
    phone: cleanPhone,
    role: admin ? 'admin' : 'user',
    adminVerified: admin,
    loggedInAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(USER_SESSION_KEY, JSON.stringify(session));
  } catch {
    /* storage may be unavailable */
  }
  return session;
}

export function clearUserSession() {
  try {
    localStorage.removeItem(USER_SESSION_KEY);
  } catch {
    /* ignore */
  }
}

export function isAdminUserSession(session = getUserSession()) {
  return Boolean(
    session &&
    session.role === 'admin' &&
    session.adminVerified === true &&
    isAdminIdentity(session.email, session.phone),
  );
}
