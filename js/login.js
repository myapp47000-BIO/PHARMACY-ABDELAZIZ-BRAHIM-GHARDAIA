// Unified sign-in:
//  - Regular visitors: email + phone → direct entry to the store (no password).
//  - Approved admin (exact email + phone from config.js): password step via Supabase Auth,
//    then dashboard. Dashboard data stays protected server-side by Supabase Auth + RLS.
import { initBackend, backend, isSupabaseConfigured } from './backend.js';
import { initPWA } from './pwa.js';
import { normalizePhoneLocal } from './utils.js';
import {
  clearUserSession, getAdminIdentity, getUserSession, isAdminIdentity, isAdminUserSession,
  isValidEmail, normalizeEmail, saveUserSession,
} from './account.js';

const $ = (id) => document.getElementById(id);

const BASE_TITLE = 'تسجيل الدخول';
const BASE_SUB = 'أدخلوا بريدكم الإلكتروني ورقم هاتفكم للدخول مباشرةً إلى التطبيق دون كلمة مرور.';
const ADMIN_TITLE = 'دخول المشرف المعتمد';
const ADMIN_SUB = 'أدخلوا كلمة مرور المشرف لإظهار لوحة التحكم والصلاحيات.';

let busy = false;
let pendingAdmin = null;

function setError(id, message) {
  const box = $(id);
  if (!box) return;
  box.textContent = message || '';
  box.classList.toggle('is-visible', Boolean(message));
}

function setInfo(message) {
  const box = $('loginInfo');
  if (!box) return;
  box.textContent = message || '';
  box.classList.toggle('is-visible', Boolean(message));
}

function showSetupProblem(message) {
  const box = $('setupNotice');
  const text = $('setupNoticeText');
  if (!box || !text) return;
  text.textContent = message;
  box.hidden = false;
}

function setHeading(title, sub) {
  if ($('loginTitle')) $('loginTitle').textContent = title;
  if ($('loginSub')) $('loginSub').textContent = sub;
}

function resetPasswordVisibility() {
  const input = $('loginPassword');
  const btn = $('togglePassword');
  if (input) input.type = 'password';
  if (btn) {
    btn.setAttribute('aria-pressed', 'false');
    btn.setAttribute('aria-label', 'إظهار كلمة المرور');
    btn.classList.remove('is-active');
  }
}

function setBusy(scope, value) {
  busy = Boolean(value);
  if (scope === 'admin') {
    const btn = $('adminSubmit');
    const password = $('loginPassword');
    const back = $('adminBack');
    if (btn) {
      btn.disabled = busy;
      btn.classList.toggle('is-loading', busy);
      const label = btn.querySelector('.btn-label');
      if (label) label.textContent = busy ? 'جارٍ التحقق من كلمة المرور…' : 'دخول إلى لوحة التحكم';
      const spinner = btn.querySelector('.spinner');
      if (spinner) spinner.hidden = !busy;
      const ic = btn.querySelector('.icon');
      if (ic) ic.hidden = busy;
    }
    if (password) password.disabled = busy;
    if (back) back.disabled = busy;
    return;
  }
  const btn = $('loginSubmit');
  const email = $('loginEmail');
  const phone = $('loginPhone');
  if (btn) {
    btn.disabled = busy;
    btn.classList.toggle('is-loading', busy);
    const label = btn.querySelector('.btn-label');
    if (label) label.textContent = busy ? 'جارٍ تسجيل الدخول…' : 'دخول مباشر إلى التطبيق';
    const spinner = btn.querySelector('.spinner');
    if (spinner) spinner.hidden = !busy;
    const ic = btn.querySelector('.icon');
    if (ic) ic.hidden = busy;
  }
  if (email) email.disabled = busy;
  if (phone) phone.disabled = busy;
}

function mapAuthError(err) {
  const code = err?.code || '';
  const msg = String(err?.message || '');
  if (code === 'INVALID_CREDENTIALS') return 'كلمة مرور المشرف غير صحيحة. تحققوا من كلمة المرور وأعيدوا المحاولة.';
  if (code === 'NOT_ADMIN') return 'هذا الحساب غير مصرح له بالدخول إلى لوحة التحكم. لوحة التحكم مخصصة للمشرف المعتمد فقط.';
  if (code === 'SETUP_INCOMPLETE') return 'قاعدة البيانات غير مهيأة بالكامل: نفّذوا ملف supabase/schema.sql في مشروع Supabase ثم أضيفوا بريد المشرف إلى جدول admins.';
  if (/network|fetch|failed to fetch|load failed|timeout/i.test(msg + code)) return 'تعذّر الاتصال بخدمة المصادقة. تحققوا من اتصالكم بالإنترنت ثم أعيدوا المحاولة.';
  if (/rate|too many/i.test(msg)) return 'محاولات كثيرة خلال وقت قصير. انتظروا دقيقة ثم أعيدوا المحاولة.';
  if (/invalid.*email|email.*invalid/i.test(msg)) return 'صيغة البريد الإلكتروني غير صحيحة.';
  return 'تعذّر تسجيل الدخول. حاولوا مرة أخرى.';
}

function showAdminStep(identity) {
  pendingAdmin = { ...identity };
  setError('loginError', '');
  setError('adminError', '');
  setInfo('');
  resetPasswordVisibility();
  if ($('adminIdentityEmail')) $('adminIdentityEmail').textContent = identity.email;
  if ($('adminIdentityPhone')) $('adminIdentityPhone').textContent = identity.phone;
  if ($('loginPassword')) $('loginPassword').value = '';
  if ($('loginForm')) $('loginForm').hidden = true;
  if ($('adminForm')) $('adminForm').hidden = false;
  setHeading(ADMIN_TITLE, ADMIN_SUB);
  setTimeout(() => $('loginPassword')?.focus({ preventScroll: true }), 80);
}

function showUserStep({ focus = true } = {}) {
  pendingAdmin = null;
  setError('adminError', '');
  resetPasswordVisibility();
  if ($('loginPassword')) $('loginPassword').value = '';
  if ($('adminForm')) $('adminForm').hidden = true;
  if ($('loginForm')) $('loginForm').hidden = false;
  setHeading(BASE_TITLE, BASE_SUB);
  if (focus) {
    const phone = $('loginPhone');
    const email = $('loginEmail');
    if (phone?.value.trim()) phone.focus({ preventScroll: true });
    else if (email?.value.trim()) phone?.focus({ preventScroll: true });
    else email?.focus({ preventScroll: true });
  }
}

async function handleUserSubmit(event) {
  event.preventDefault();
  if (busy) return;
  setError('loginError', '');
  setError('adminError', '');
  const emailEl = $('loginEmail');
  const phoneEl = $('loginPhone');
  const email = normalizeEmail(emailEl?.value || '');
  const phone = normalizePhoneLocal(phoneEl?.value || '');
  if (emailEl) emailEl.value = email;
  if (phoneEl) phoneEl.value = phone;

  if (!email || !isValidEmail(email)) {
    setError('loginError', 'أدخلوا بريدًا إلكترونيًا صحيحًا.');
    emailEl?.focus();
    return;
  }
  if (!/^0[567]\d{8}$/.test(phone)) {
    setError('loginError', 'أدخلوا رقم هاتف جزائريًا صحيحًا يبدأ بـ 05 أو 06 أو 07 (10 أرقام).');
    phoneEl?.focus();
    return;
  }

  if (isAdminIdentity(email, phone)) {
    showAdminStep({ email, phone });
    return;
  }

  // Regular visitor: direct entry with no password, stored locally in this browser only.
  setBusy('user', true);
  try {
    // Never keep a lingering admin Supabase session on a shared browser when a regular user signs in.
    try {
      const existing = await backend.getSession();
      if (existing) await backend.signOut();
    } catch {
      /* best effort: local role below still hides all admin UI */
    }
    clearUserSession();
    saveUserSession({ email, phone, role: 'user', adminVerified: false });
    location.replace('index.html');
  } catch (err) {
    console.error('[login] user sign-in failed', err);
    setError('loginError', 'تعذّر إكمال الدخول. تحققوا من اتصالكم ثم أعيدوا المحاولة.');
    setBusy('user', false);
  }
}

async function handleAdminSubmit(event) {
  event.preventDefault();
  if (busy || !pendingAdmin) return;
  setError('adminError', '');
  const passwordEl = $('loginPassword');
  const password = String(passwordEl?.value || '');
  if (!password) {
    setError('adminError', 'أدخلوا كلمة مرور المشرف.');
    passwordEl?.focus();
    return;
  }

  setBusy('admin', true);
  try {
    const session = await backend.signIn(pendingAdmin.email, password);
    if (!session) throw Object.assign(new Error('NO_SESSION'), { code: 'NO_SESSION' });
    if (!(await backend.isAdmin())) throw Object.assign(new Error('NOT_ADMIN'), { code: 'NOT_ADMIN' });
    const saved = saveUserSession({
      email: pendingAdmin.email,
      phone: pendingAdmin.phone,
      role: 'admin',
      adminVerified: true,
    });
    if (!isAdminUserSession(saved)) throw Object.assign(new Error('NOT_ADMIN'), { code: 'NOT_ADMIN' });
    if (passwordEl) passwordEl.value = '';
    // Full navigation so admin.html boots with both the local admin session and Supabase Auth session.
    location.replace('admin.html');
  } catch (err) {
    if (err?.code === 'SETUP_INCOMPLETE') {
      showSetupProblem('قاعدة البيانات غير مهيأة بالكامل: نفّذوا ملف supabase/schema.sql ثم أضيفوا بريد المشرف إلى جدول admins.');
    }
    setError('adminError', mapAuthError(err));
    setBusy('admin', false);
    if (err?.code === 'INVALID_CREDENTIALS') {
      passwordEl?.focus();
      passwordEl?.select();
    }
  }
}

function fillAdminIdentityUI() {
  const admin = getAdminIdentity();
  if ($('adminChipEmail')) $('adminChipEmail').textContent = admin.email;
  if ($('adminChipPhone')) $('adminChipPhone').textContent = admin.phone;
  if ($('adminIdentityEmail')) $('adminIdentityEmail').textContent = admin.email;
  if ($('adminIdentityPhone')) $('adminIdentityPhone').textContent = admin.phone;
}

function prefillFromLocalSession() {
  const session = getUserSession();
  if (!session) return;
  const emailEl = $('loginEmail');
  const phoneEl = $('loginPhone');
  if (emailEl && !emailEl.value) emailEl.value = session.email;
  if (phoneEl && !phoneEl.value) phoneEl.value = session.phone;
}

function bindEvents() {
  $('loginForm')?.addEventListener('submit', handleUserSubmit);
  $('adminForm')?.addEventListener('submit', handleAdminSubmit);
  $('adminBack')?.addEventListener('click', () => {
    if (busy) return;
    setError('adminError', '');
    showUserStep();
  });

  for (const id of ['loginEmail', 'loginPhone']) {
    $(id)?.addEventListener('input', () => setError('loginError', ''));
  }
  $('loginPassword')?.addEventListener('input', () => setError('adminError', ''));

  $('togglePassword')?.addEventListener('click', () => {
    const input = $('loginPassword');
    const btn = $('togglePassword');
    if (!input || !btn) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.setAttribute('aria-pressed', show ? 'true' : 'false');
    btn.setAttribute('aria-label', show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور');
    btn.classList.toggle('is-active', show);
    input.focus({ preventScroll: true });
    try { input.setSelectionRange(input.value.length, input.value.length); } catch { /* ignore */ }
  });
}

async function boot() {
  initPWA({ install: false });
  fillAdminIdentityUI();
  bindEvents();

  const params = new URLSearchParams(location.search);
  const logoutNotice = params.get('logout');
  const expiredNotice = params.get('expired');
  if (logoutNotice) setInfo('تم تسجيل الخروج بنجاح. يمكنكم الدخول مجددًا.');
  else if (expiredNotice) setInfo('انتهت الجلسة. يرجى تسجيل الدخول مجددًا.');

  try {
    await initBackend();
  } catch (err) {
    console.error('[login] backend init failed', err);
    showSetupProblem('تعذّر الاتصال بقاعدة البيانات. تحققوا من إعدادات Supabase في config.js ومن اتصالكم بالإنترنت.');
    return;
  }

  // Only skip the form when BOTH the verified local admin session and the real Supabase admin session exist.
  try {
    const existing = await backend.getSession();
    if (existing) {
      const local = getUserSession();
      const admin = getAdminIdentity();
      const existingEmail = normalizeEmail(existing.user?.email);
      if (
        existingEmail === admin.email &&
        local?.email === admin.email &&
        isAdminUserSession(local) &&
        (await backend.isAdmin())
      ) {
        location.replace('admin.html');
        return;
      }
    }
  } catch {
    /* keep the form visible; errors will surface on submit */
  }

  prefillFromLocalSession();

  if (!logoutNotice && !expiredNotice && !isSupabaseConfigured) {
    setInfo('الوضع التجريبي المحلي مفعّل: لحساب المشرف استخدموا بريد المشرف وهاتفه وكلمة المرور التجريبية.');
  }

  const emailEl = $('loginEmail');
  const phoneEl = $('loginPhone');
  if (!emailEl?.value.trim()) emailEl?.focus({ preventScroll: true });
  else if (!phoneEl?.value.trim()) phoneEl?.focus({ preventScroll: true });
  else $('loginSubmit')?.focus({ preventScroll: true });
}

boot();
