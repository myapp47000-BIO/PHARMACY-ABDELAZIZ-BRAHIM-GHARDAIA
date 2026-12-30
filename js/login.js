// Unified sign-in:
//  - Regular visitors: email + phone → direct entry to the store (no password).
//  - Approved admin (exact email + phone from config.js): either a 6-digit code emailed to
//    the admin (passwordless, Supabase signInWithOtp + verifyOtp) or the admin password via
//    Supabase Auth, then dashboard. Dashboard data stays protected server-side by Supabase
//    Auth + admins table + RLS. Email + phone alone never grant dashboard access.
//  - Forgot password (admin password section only, Supabase mode): sends a Supabase recovery
//    email; its link returns to login.html where the admin sets a new password.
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
const ADMIN_SUB = 'أدخلوا رمز التحقق المُرسل إلى بريد المشرف أو كلمة المرور لإظهار لوحة التحكم والصلاحيات.';
const RESET_TITLE = 'إعادة تعيين كلمة المرور';
const RESET_SUB = 'أدخلوا كلمة المرور الجديدة لحساب المشرف المعتمد ثم احفظوها.';
const MIN_PASSWORD_LENGTH = 8;
const FORGOT_LABEL = 'نسيت كلمة المرور؟ إرسال رابط إعادة التعيين';
const OTP_LENGTH = 6;
const OTP_SEND_LABEL = 'إرسال رمز التحقق إلى بريدي';
const OTP_VERIFY_LABEL = 'تأكيد الرمز والدخول';
const OTP_RESEND_LABEL = 'إعادة إرسال الرمز';
const OTP_HINT_IDLE = 'أرسلوا رمزًا مكوّنًا من 6 أرقام إلى بريد المشرف، ثم أدخلوه هنا للدخول دون كلمة مرور.';
const OTP_HINT_CODE = 'أدخلوا رمز التحقق المكوّن من 6 أرقام المُرسل إلى بريد المشرف.';
const ADMIN_FIELD_IDS = [
  'loginPassword', 'togglePassword', 'forgotPasswordBtn', 'adminSubmit', 'adminBack',
  'emailOtpCode', 'sendEmailCodeBtn', 'verifyEmailCodeBtn', 'resendEmailCodeBtn',
];

let busy = false;
let pendingAdmin = null;
let recoveryActive = false;
let recoveryChecking = false;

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

function resetFieldVisibility(inputId, btnId) {
  const input = $(inputId);
  const btn = $(btnId);
  if (input) input.type = 'password';
  if (btn) {
    btn.setAttribute('aria-pressed', 'false');
    btn.setAttribute('aria-label', 'إظهار كلمة المرور');
    btn.classList.remove('is-active');
  }
}

function resetPasswordVisibility() {
  resetFieldVisibility('loginPassword', 'togglePassword');
}

function resetResetVisibility() {
  resetFieldVisibility('newPassword', 'toggleNewPassword');
  resetFieldVisibility('confirmPassword', 'toggleConfirmPassword');
}

function clearResetForm() {
  resetResetVisibility();
  for (const id of ['newPassword', 'confirmPassword']) {
    if ($(id)) $(id).value = '';
  }
  setError('resetError', '');
  if ($('resetForm')) $('resetForm').hidden = true;
}

function setBtnLoading(btn, loading, busyText, idleText) {
  if (!btn) return;
  btn.disabled = loading;
  btn.classList.toggle('is-loading', loading);
  const label = btn.querySelector('.btn-label');
  if (label && idleText) label.textContent = loading ? busyText : idleText;
  const spinner = btn.querySelector('.spinner');
  if (spinner) spinner.hidden = !loading;
  const ic = btn.querySelector('.icon');
  if (ic) ic.hidden = loading;
}

// Enables/disables every control inside the admin step (email-code + password sections).
function disableAdminFields(disabled, keep = []) {
  for (const id of ADMIN_FIELD_IDS) {
    if (keep.includes(id)) continue;
    const el = $(id);
    if (el) el.disabled = disabled;
  }
}

function setBusy(scope, value) {
  busy = Boolean(value);
  if (scope === 'forgot') {
    setBtnLoading($('forgotPasswordBtn'), busy, 'جارٍ إرسال رابط إعادة التعيين…', FORGOT_LABEL);
    disableAdminFields(busy, ['forgotPasswordBtn']);
    return;
  }
  if (scope === 'otp-send') {
    const resending = !$('resendEmailCodeBtn')?.hidden;
    const btn = resending ? $('resendEmailCodeBtn') : $('sendEmailCodeBtn');
    setBtnLoading(btn, busy, resending ? 'جارٍ إعادة إرسال الرمز…' : 'جارٍ إرسال الرمز…', resending ? OTP_RESEND_LABEL : OTP_SEND_LABEL);
    disableAdminFields(busy, [resending ? 'resendEmailCodeBtn' : 'sendEmailCodeBtn']);
    return;
  }
  if (scope === 'otp-verify') {
    setBtnLoading($('verifyEmailCodeBtn'), busy, 'جارٍ التحقق من الرمز…', OTP_VERIFY_LABEL);
    disableAdminFields(busy, ['verifyEmailCodeBtn']);
    return;
  }
  if (scope === 'reset') {
    setBtnLoading($('resetSubmit'), busy, 'جارٍ حفظ كلمة المرور…', 'حفظ كلمة المرور الجديدة');
    for (const id of ['newPassword', 'confirmPassword', 'toggleNewPassword', 'toggleConfirmPassword', 'resetCancel']) {
      const el = $(id);
      if (el) el.disabled = busy;
    }
    return;
  }
  if (scope === 'admin') {
    const btn = $('adminSubmit');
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
    disableAdminFields(busy, ['adminSubmit']);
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
  // backend.signIn wraps every failure as INVALID_CREDENTIALS with the Auth error in `cause`,
  // so inspect the underlying message before treating it as a wrong password.
  const msg = `${String(err?.message || '')} ${String(err?.cause?.message || '')}`;
  if (code === 'NOT_ADMIN') return 'هذا الحساب غير مصرح له بالدخول إلى لوحة التحكم. لوحة التحكم مخصصة للمشرف المعتمد فقط.';
  if (code === 'SETUP_INCOMPLETE') return 'قاعدة البيانات غير مهيأة بالكامل: نفّذوا ملف supabase/schema.sql في مشروع Supabase ثم أضيفوا بريد المشرف إلى جدول admins.';
  if (/network|fetch|failed to fetch|load failed|timeout|networkerror/i.test(msg)) return 'تعذّر الاتصال بخدمة المصادقة. تحققوا من اتصالكم بالإنترنت ثم أعيدوا المحاولة.';
  if (code === 'INVALID_CREDENTIALS') return 'كلمة مرور المشرف غير صحيحة. تحققوا من كلمة المرور وأعيدوا المحاولة.';
  if (/rate|too many/i.test(msg + code)) return 'محاولات كثيرة خلال وقت قصير. انتظروا دقيقة ثم أعيدوا المحاولة.';
  if (/invalid.*email|email.*invalid/i.test(msg)) return 'صيغة البريد الإلكتروني غير صحيحة.';
  return 'تعذّر تسجيل الدخول. حاولوا مرة أخرى.';
}

function mapResetRequestError(err) {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  if (/rate|too many|security purposes/i.test(msg + ' ' + code)) {
    return 'طُلب إرسال رابط إعادة التعيين مرات كثيرة خلال وقت قصير. انتظروا بضع دقائق ثم أعيدوا المحاولة.';
  }
  if (/network|fetch|failed to fetch|load failed|timeout/i.test(msg + ' ' + code)) {
    return 'تعذّر الاتصال بخدمة المصادقة. تحققوا من اتصالكم بالإنترنت ثم أعيدوا المحاولة.';
  }
  if (/invalid.*email|email.*invalid/i.test(msg + ' ' + code)) return 'صيغة البريد الإلكتروني غير صحيحة.';
  return 'تعذّر إرسال رابط إعادة التعيين. تحققوا من اتصالكم ثم أعيدوا المحاولة.';
}

function mapOtpSendError(err) {
  const code = String(err?.code || '');
  const msg = `${String(err?.message || '')} ${String(err?.cause?.message || '')}`;
  if (/rate|too many|security purposes|over_email_send_rate_limit/i.test(`${code} ${msg}`)) {
    return 'طُلب إرسال رمز التحقق مرات كثيرة خلال وقت قصير. انتظروا قليلًا ثم أعيدوا المحاولة.';
  }
  if (/signups?.*not.*allowed|signup.*disabled|user.*not.*found|otp_disabled|not allowed/i.test(`${code} ${msg}`)) {
    return 'تعذّر إرسال الرمز: حساب المشرف غير متاح في Supabase Auth. تحققوا من إعداد الحساب.';
  }
  if (/network|fetch|failed to fetch|load failed|timeout/i.test(`${code} ${msg}`)) {
    return 'تعذّر الاتصال بخدمة المصادقة. تحققوا من اتصالكم بالإنترنت ثم أعيدوا المحاولة.';
  }
  return 'تعذّر إرسال رمز التحقق إلى البريد. تحققوا من الاتصال ثم أعيدوا المحاولة.';
}

function mapOtpVerifyError(err) {
  const code = String(err?.code || '');
  const msg = `${String(err?.message || '')} ${String(err?.cause?.message || '')}`;
  if (code === 'NOT_ADMIN') return 'هذا الحساب غير مصرح له بالدخول إلى لوحة التحكم. لوحة التحكم مخصصة للمشرف المعتمد فقط.';
  if (code === 'SETUP_INCOMPLETE') return 'قاعدة البيانات غير مهيأة بالكامل: نفّذوا ملف supabase/schema.sql في مشروع Supabase ثم أضيفوا بريد المشرف إلى جدول admins.';
  // Network failures carry the generic OTP_INVALID fallback code, so check the message before the code.
  if (/network|fetch|failed to fetch|load failed|timeout|networkerror/i.test(msg)) {
    return 'تعذّر الاتصال بخدمة المصادقة. تحققوا من اتصالكم بالإنترنت ثم أعيدوا المحاولة.';
  }
  if (/expired|otp_expired/i.test(`${code} ${msg}`)) {
    return 'انتهت صلاحية رمز التحقق أو سبق استخدامه. اضغطوا «إعادة إرسال الرمز» للحصول على رمز جديد.';
  }
  if (code === 'OTP_INVALID' || /invalid|incorrect|not found|does not exist|unsupported/i.test(`${code} ${msg}`)) {
    return 'رمز التحقق غير صحيح. تحققوا من أحدث رمز في بريدكم ثم أعيدوا المحاولة.';
  }
  if (/rate|too many|security purposes/i.test(`${code} ${msg}`)) {
    return 'محاولات كثيرة خلال وقت قصير. انتظروا دقيقة ثم أعيدوا المحاولة.';
  }
  return 'تعذّر التحقق من رمز البريد. حاولوا مرة أخرى.';
}

// Accepts Latin or Arabic-Indic digits, strips separators and caps at 6 digits.
function normalizeOtpDigits(value) {
  return String(value || '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/\D+/g, '')
    .slice(0, OTP_LENGTH);
}

function resetOtpUi() {
  setError('otpError', '');
  if ($('emailOtpCode')) $('emailOtpCode').value = '';
  if ($('emailOtpHint')) $('emailOtpHint').textContent = OTP_HINT_IDLE;
  if ($('emailOtpField')) $('emailOtpField').hidden = true;
  if ($('sendEmailCodeBtn')) $('sendEmailCodeBtn').hidden = false;
  if ($('verifyEmailCodeBtn')) $('verifyEmailCodeBtn').hidden = true;
  if ($('resendEmailCodeBtn')) $('resendEmailCodeBtn').hidden = true;
  setBtnLoading($('sendEmailCodeBtn'), false, '', OTP_SEND_LABEL);
  setBtnLoading($('verifyEmailCodeBtn'), false, '', OTP_VERIFY_LABEL);
  setBtnLoading($('resendEmailCodeBtn'), false, '', OTP_RESEND_LABEL);
}

function showOtpCodeStage() {
  if ($('emailOtpHint')) $('emailOtpHint').textContent = OTP_HINT_CODE;
  if ($('emailOtpField')) $('emailOtpField').hidden = false;
  if ($('sendEmailCodeBtn')) $('sendEmailCodeBtn').hidden = true;
  if ($('verifyEmailCodeBtn')) $('verifyEmailCodeBtn').hidden = false;
  if ($('resendEmailCodeBtn')) $('resendEmailCodeBtn').hidden = false;
  setTimeout(() => $('emailOtpCode')?.focus({ preventScroll: true }), 60);
}

function mapRecoveryError(err) {
  const code = String(err?.code || '');
  const msg = `${String(err?.message || '')} ${String(err?.cause?.message || '')}`;
  if (code === 'NOT_ADMIN') {
    return 'هذا الحساب غير مصرح له بالدخول إلى لوحة التحكم. لوحة التحكم مخصصة للمشرف المعتمد فقط.';
  }
  if (code === 'SETUP_INCOMPLETE') {
    return 'قاعدة البيانات غير مهيأة بالكامل: نفّذوا ملف supabase/schema.sql في مشروع Supabase ثم أضيفوا بريد المشرف إلى جدول admins.';
  }
  if (/expired|otp_expired/i.test(code + ' ' + msg)) {
    return 'انتهت صلاحية الرابط أو سبق استخدامه. اطلبوا رمز تحقق جديدًا من صفحة الدخول ثم استخدموا أحدث رسالة (أو أدخلوا رمز الـ6 أرقام).';
  }
  if (/access_denied|invalid|missing|token/i.test(code + ' ' + msg)) {
    return 'الرابط غير صالح. اطلبوا رمز تحقق جديدًا من صفحة الدخول ثم استخدموا أحدث رسالة.';
  }
  if (/network|fetch|failed to fetch|load failed|timeout/i.test(msg + ' ' + code)) {
    return 'تعذّر الاتصال بخدمة المصادقة للتحقق من الرابط. تحققوا من اتصالكم ثم أعيدوا فتح الرابط.';
  }
  return 'تعذّر التحقق من الرابط. اطلبوا رمز تحقق جديدًا من صفحة الدخول.';
}

function mapPasswordUpdateError(err) {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  if (/same_password/i.test(code + ' ' + msg)) {
    return 'كلمة المرور الجديدة يجب أن تختلف عن كلمة المرور الحالية. اختاروا كلمة مرور أخرى.';
  }
  if (/weak_password|password should be|password is too weak|password.*characters/i.test(code + ' ' + msg)) {
    return `كلمة المرور ضعيفة. استخدموا ${MIN_PASSWORD_LENGTH} أحرف على الأقل مع مزيج من الحروف والأرقام والرموز.`;
  }
  if (/session|jwt|expired|not allowed|reauthentication/i.test(code + ' ' + msg)) {
    return 'انتهت صلاحية جلسة إعادة التعيين. اضغطوا «العودة إلى تسجيل الدخول» ثم اطلبوا رابطًا جديدًا.';
  }
  if (/rate|too many/i.test(msg + ' ' + code)) {
    return 'محاولات كثيرة خلال وقت قصير. انتظروا قليلًا ثم أعيدوا المحاولة.';
  }
  if (/network|fetch|failed to fetch|load failed|timeout/i.test(msg + ' ' + code)) {
    return 'تعذّر الاتصال بخدمة المصادقة. تحققوا من اتصالكم بالإنترنت ثم أعيدوا المحاولة.';
  }
  return 'تعذّر حفظ كلمة المرور الجديدة. حاولوا مرة أخرى.';
}

function showAdminStep(identity) {
  pendingAdmin = { ...identity };
  recoveryActive = false;
  setError('loginError', '');
  setError('adminError', '');
  setInfo('');
  resetPasswordVisibility();
  clearResetForm();
  resetOtpUi();
  if ($('adminIdentityEmail')) $('adminIdentityEmail').textContent = identity.email;
  if ($('adminIdentityPhone')) $('adminIdentityPhone').textContent = identity.phone;
  if ($('loginPassword')) $('loginPassword').value = '';
  // Email-code sign-in and password recovery need the real Supabase backend; demo mode uses the local demo password only.
  if ($('forgotPasswordBtn')) $('forgotPasswordBtn').hidden = !isSupabaseConfigured;
  if ($('emailOtpPanel')) $('emailOtpPanel').hidden = !isSupabaseConfigured;
  if ($('adminOtpDivider')) $('adminOtpDivider').hidden = !isSupabaseConfigured;
  if ($('loginForm')) $('loginForm').hidden = true;
  if ($('adminForm')) $('adminForm').hidden = false;
  setHeading(ADMIN_TITLE, ADMIN_SUB);
  const first = isSupabaseConfigured ? $('sendEmailCodeBtn') : $('loginPassword');
  setTimeout(() => first?.focus({ preventScroll: true }), 80);
}

function showUserStep({ focus = true } = {}) {
  pendingAdmin = null;
  recoveryActive = false;
  setError('adminError', '');
  setInfo('');
  resetPasswordVisibility();
  clearResetForm();
  resetOtpUi();
  if ($('loginPassword')) $('loginPassword').value = '';
  if ($('adminIdentityEmail')) $('adminIdentityEmail').textContent = '';
  if ($('adminIdentityPhone')) $('adminIdentityPhone').textContent = '';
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

function showResetStep() {
  pendingAdmin = null;
  recoveryActive = true;
  setError('loginError', '');
  setError('adminError', '');
  setError('resetError', '');
  setInfo('');
  resetPasswordVisibility();
  resetResetVisibility();
  for (const id of ['newPassword', 'confirmPassword']) {
    if ($(id)) $(id).value = '';
  }
  if ($('loginForm')) $('loginForm').hidden = true;
  if ($('adminForm')) $('adminForm').hidden = true;
  if ($('resetForm')) $('resetForm').hidden = false;
  setHeading(RESET_TITLE, RESET_SUB);
  setTimeout(() => $('newPassword')?.focus({ preventScroll: true }), 80);
}

async function handleForgotPassword() {
  if (busy || !pendingAdmin) return;
  setError('adminError', '');
  if (!isSupabaseConfigured) {
    setError('adminError', 'إرسال رابط إعادة التعيين عبر البريد متاح فقط عند الاتصال بقاعدة البيانات (Supabase). الوضع التجريبي المحلي لا يرسل رسائل بريد.');
    return;
  }
  const email = pendingAdmin.email;
  setInfo('');
  setBusy('forgot', true);
  try {
    const redirectTo = new URL('login.html', location.href).href;
    await backend.resetPasswordForEmail(email, redirectTo);
    setInfo(`أرسلنا رابط إعادة تعيين كلمة المرور إلى ${email}. افتحوا بريدكم واضغطوا الرابط لتعيين كلمة مرور جديدة. إن لم تجدوا الرسالة فتحققوا من مجلد الرسائل غير المرغوب فيها (Spam).`);
  } catch (err) {
    setError('adminError', mapResetRequestError(err));
  } finally {
    setBusy('forgot', false);
  }
}

async function handleResetSubmit(event) {
  event.preventDefault();
  if (busy) return;
  setError('resetError', '');
  const newEl = $('newPassword');
  const confirmEl = $('confirmPassword');
  const password = String(newEl?.value || '');
  const confirm = String(confirmEl?.value || '');
  if (!password) {
    setError('resetError', 'أدخلوا كلمة المرور الجديدة.');
    newEl?.focus();
    return;
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    setError('resetError', `كلمة المرور الجديدة يجب أن تتكون من ${MIN_PASSWORD_LENGTH} أحرف على الأقل.`);
    newEl?.focus();
    return;
  }
  if (!confirm) {
    setError('resetError', 'أعيدوا كتابة كلمة المرور الجديدة في خانة التأكيد.');
    confirmEl?.focus();
    return;
  }
  if (password !== confirm) {
    setError('resetError', 'كلمتا المرور غير متطابقتين. أعيدوا كتابة تأكيد كلمة المرور.');
    confirmEl?.focus();
    confirmEl?.select();
    return;
  }
  if (!isSupabaseConfigured || !recoveryActive) {
    setError('resetError', 'جلسة إعادة التعيين غير صالحة. اطلبوا رابطًا جديدًا من صفحة الدخول ثم أعيدوا المحاولة.');
    return;
  }

  setBusy('reset', true);
  try {
    await backend.updatePassword(password);
    // The recovery session only exists to change the password: close it and require a fresh login.
    try { await backend.signOut(); } catch { /* ignore */ }
    try { clearUserSession(); } catch { /* ignore */ }
    location.replace('login.html?reset=success');
  } catch (err) {
    setError('resetError', mapPasswordUpdateError(err));
    setBusy('reset', false);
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

// Passwordless admin sign-in, step 1: emails a 6-digit code to the admin address.
async function handleSendEmailCode() {
  if (busy || !pendingAdmin) return;
  setError('otpError', '');
  setError('adminError', '');
  if (!isSupabaseConfigured) {
    setError('otpError', 'رمز التحقق عبر البريد متاح فقط عند الاتصال بقاعدة البيانات (Supabase). الوضع التجريبي المحلي لا يرسل رسائل بريد.');
    return;
  }
  const email = pendingAdmin.email;
  setBusy('otp-send', true);
  try {
    // The email link is optional (the 6-digit code still works), but when clicked it returns
    // straight to login.html and signs the admin in after the admins-table check.
    const redirectTo = new URL('login.html', location.href).href;
    await backend.sendEmailOtp(email, redirectTo);
    if ($('emailOtpCode')) $('emailOtpCode').value = '';
    showOtpCodeStage();
    setInfo(`أرسلنا رمز تحقق مكوّنًا من 6 أرقام إلى ${email}. افتحوا بريدكم وأدخلوا الرمز في الخانة أعلاه للدخول دون كلمة مرور. إن لم تجدوا الرسالة فتحققوا من مجلد الرسائل غير المرغوب فيها (Spam).`);
  } catch (err) {
    setError('otpError', mapOtpSendError(err));
  } finally {
    setBusy('otp-send', false);
  }
}

// Passwordless admin sign-in, step 2: verifies the code, checks public.admins and opens the dashboard.
async function handleVerifyEmailCode() {
  if (busy || !pendingAdmin) return;
  setError('otpError', '');
  setError('adminError', '');
  if (!isSupabaseConfigured) {
    setError('otpError', 'رمز التحقق عبر البريد متاح فقط عند الاتصال بقاعدة البيانات (Supabase). الوضع التجريبي المحلي لا يرسل رسائل بريد.');
    return;
  }
  const codeEl = $('emailOtpCode');
  const code = normalizeOtpDigits(codeEl?.value || '');
  if (codeEl) codeEl.value = code;
  if (code.length !== OTP_LENGTH) {
    setError('otpError', `أدخلوا رمز التحقق المكوّن من ${OTP_LENGTH} أرقام المُرسل إلى بريد المشرف.`);
    codeEl?.focus();
    return;
  }
  setBusy('otp-verify', true);
  try {
    const session = await backend.verifyEmailOtp(pendingAdmin.email, code);
    if (!session) throw Object.assign(new Error('NO_SESSION'), { code: 'NO_SESSION' });
    const saved = saveUserSession({
      email: pendingAdmin.email,
      phone: pendingAdmin.phone,
      role: 'admin',
      adminVerified: true,
    });
    if (!isAdminUserSession(saved)) throw Object.assign(new Error('NOT_ADMIN'), { code: 'NOT_ADMIN' });
    if (codeEl) codeEl.value = '';
    // Full navigation so admin.html boots with both the local admin session and Supabase Auth session.
    location.replace('admin.html');
  } catch (err) {
    if (err?.code === 'SETUP_INCOMPLETE') {
      showSetupProblem('قاعدة البيانات غير مهيأة بالكامل: نفّذوا ملف supabase/schema.sql ثم أضيفوا بريد المشرف إلى جدول admins.');
    }
    setError('otpError', mapOtpVerifyError(err));
    setBusy('otp-verify', false);
    // Wrong, expired or already-used code: select it so the next paste/typing replaces it cleanly.
    if (err?.code === 'OTP_INVALID' || /otp_expired|otp_invalid|invalid.*token|token.*invalid/i.test(`${err?.code || ''} ${err?.message || ''}`)) {
      codeEl?.focus();
      codeEl?.select();
    }
  }
}

async function handleAdminSubmit(event) {
  event.preventDefault();
  if (busy || !pendingAdmin) return;
  setError('adminError', '');
  const passwordEl = $('loginPassword');
  const password = String(passwordEl?.value || '');
  // Once the emailed code is requested, pressing Enter in the code box submits this form too.
  if (!password && isSupabaseConfigured && !$('emailOtpField')?.hidden) {
    await handleVerifyEmailCode();
    return;
  }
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

function prefillFromLocalSession() {
  const session = getUserSession();
  if (!session) return;
  const emailEl = $('loginEmail');
  const phoneEl = $('loginPhone');
  if (emailEl && !emailEl.value) emailEl.value = session.email;
  if (phoneEl && !phoneEl.value) phoneEl.value = session.phone;
}

function bindPasswordToggle(inputId, btnId) {
  $(btnId)?.addEventListener('click', () => {
    const input = $(inputId);
    const btn = $(btnId);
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

function bindEvents() {
  $('loginForm')?.addEventListener('submit', handleUserSubmit);
  $('adminForm')?.addEventListener('submit', handleAdminSubmit);
  $('resetForm')?.addEventListener('submit', handleResetSubmit);
  $('adminBack')?.addEventListener('click', () => {
    if (busy) return;
    setError('adminError', '');
    showUserStep();
  });
  $('forgotPasswordBtn')?.addEventListener('click', handleForgotPassword);
  $('sendEmailCodeBtn')?.addEventListener('click', handleSendEmailCode);
  $('resendEmailCodeBtn')?.addEventListener('click', handleSendEmailCode);
  $('verifyEmailCodeBtn')?.addEventListener('click', handleVerifyEmailCode);
  $('resetCancel')?.addEventListener('click', async () => {
    if (busy) return;
    setError('resetError', '');
    // Drop the short-lived recovery session before returning to the normal sign-in form.
    try { await backend.signOut(); } catch { /* ignore */ }
    showUserStep();
  });

  for (const id of ['loginEmail', 'loginPhone']) {
    $(id)?.addEventListener('input', () => setError('loginError', ''));
  }
  $('loginPassword')?.addEventListener('input', () => setError('adminError', ''));
  $('emailOtpCode')?.addEventListener('input', () => {
    const el = $('emailOtpCode');
    const clean = normalizeOtpDigits(el?.value || '');
    if (el && el.value !== clean) el.value = clean;
    setError('otpError', '');
  });
  for (const id of ['newPassword', 'confirmPassword']) {
    $(id)?.addEventListener('input', () => setError('resetError', ''));
  }

  bindPasswordToggle('loginPassword', 'togglePassword');
  bindPasswordToggle('newPassword', 'toggleNewPassword');
  bindPasswordToggle('confirmPassword', 'toggleConfirmPassword');

  // A recovery link pasted into an already-open login.html tab only changes the hash
  // (no page reload), so handle it here too.
  window.addEventListener('hashchange', async () => {
    if (busy || recoveryChecking) return;
    if (!/(access_token|type=(recovery|magiclink)|token_hash|error_code|[#?&]error=)/.test(location.hash)) return;
    const result = await handleRecoveryLanding();
    // A rejected link must be visible: bring back the user form if the admin or reset form was showing.
    if (result.problem && $('loginForm')?.hidden) showUserStep({ focus: false });
  });
}

// Handles an email-link landing on login.html:
//  - recovery (#access_token…&type=recovery, ?code=…, ?token_hash=…&type=recovery) → new-password form;
//  - passwordless magic link (#access_token…&type=magiclink, ?token_hash=…&type=magiclink) → verify the
//    admin email + admins table, save the local admin session and open admin.html;
//  - Supabase error params → Arabic message on the login form.
// Returns whether the link was consumed and whether it was rejected, so boot() can keep the
// login form (and its error) visible instead of redirecting.
async function handleRecoveryLanding() {
  if (!isSupabaseConfigured || recoveryChecking) return { active: false, problem: false, kind: null };
  recoveryChecking = true;
  try {
    const recovery = await backend.recoverSessionFromUrl();
    if (recovery?.active && recovery.kind === 'magiclink') {
      const session = recovery.session;
      const admin = getAdminIdentity();
      let adminOk = false;
      try {
        adminOk = normalizeEmail(session?.user?.email) === admin.email && (await backend.isAdmin());
      } catch (err) {
        try { await backend.signOut(); } catch { /* ignore */ }
        throw err;
      }
      if (!adminOk) {
        try { await backend.signOut(); } catch { /* ignore */ }
        try { clearUserSession(); } catch { /* ignore */ }
        setError('loginError', mapRecoveryError(Object.assign(new Error('NOT_ADMIN'), { code: 'NOT_ADMIN' })));
        return { active: false, problem: true, kind: 'magiclink' };
      }
      const saved = saveUserSession({
        email: admin.email,
        phone: admin.phone,
        role: 'admin',
        adminVerified: true,
      });
      if (!isAdminUserSession(saved)) {
        try { await backend.signOut(); } catch { /* ignore */ }
        setError('loginError', mapRecoveryError(Object.assign(new Error('NOT_ADMIN'), { code: 'NOT_ADMIN' })));
        return { active: false, problem: true, kind: 'magiclink' };
      }
      // Full navigation so admin.html boots with both the local admin session and Supabase Auth session.
      location.replace('admin.html');
      return { active: true, problem: false, kind: 'magiclink' };
    }
    if (recovery?.active) {
      showResetStep();
      return { active: true, problem: false, kind: recovery.kind || 'recovery' };
    }
    if (recovery?.error) {
      setError('loginError', mapRecoveryError(recovery.error));
      return { active: false, problem: true, kind: recovery.kind || null };
    }
    return { active: false, problem: false, kind: null };
  } catch (err) {
    setError('loginError', mapRecoveryError(err));
    return { active: false, problem: true, kind: null };
  } finally {
    recoveryChecking = false;
  }
}

async function boot() {
  initPWA({ install: false });
  bindEvents();

  const params = new URLSearchParams(location.search);
  const logoutNotice = params.get('logout');
  const expiredNotice = params.get('expired');
  const resetNotice = params.get('reset');
  if (logoutNotice) setInfo('تم تسجيل الخروج بنجاح. يمكنكم الدخول مجددًا.');
  else if (expiredNotice) setInfo('انتهت الجلسة. يرجى تسجيل الدخول مجددًا.');
  else if (resetNotice === 'success') {
    setInfo('تم تعيين كلمة المرور الجديدة بنجاح. يمكنكم الآن الدخول إلى لوحة التحكم بكلمة المرور الجديدة.');
    // Tidy the address bar so reloading the page does not repeat the message.
    try {
      const clean = new URL(location.href);
      clean.searchParams.delete('reset');
      history.replaceState(null, '', clean.pathname + clean.search + clean.hash);
    } catch { /* ignore */ }
  }

  try {
    await initBackend();
  } catch (err) {
    console.error('[login] backend init failed', err);
    showSetupProblem('تعذّر الاتصال بقاعدة البيانات. تحققوا من إعدادات Supabase في config.js ومن اتصالكم بالإنترنت.');
    return;
  }

  // Password-recovery link landing runs BEFORE the existing-session redirect so a recovery
  // link always shows the new-password form instead of jumping straight to the dashboard.
  let recoveryProblem = false;
  if (isSupabaseConfigured) {
    const recovery = await handleRecoveryLanding();
    if (recovery.active) return;
    recoveryProblem = recovery.problem;
  }

  // Only skip the form when BOTH the verified local admin session and the real Supabase admin session exist.
  // When a recovery link just failed, keep the form visible so its error message is not hidden by a redirect.
  try {
    const existing = recoveryProblem ? null : await backend.getSession();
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

  if (!logoutNotice && !expiredNotice && resetNotice !== 'success' && !isSupabaseConfigured) {
    setInfo('الوضع التجريبي المحلي مفعّل: لحساب المشرف استخدموا بريد المشرف وهاتفه وكلمة المرور التجريبية.');
  }

  const emailEl = $('loginEmail');
  const phoneEl = $('loginPhone');
  if (!emailEl?.value.trim()) emailEl?.focus({ preventScroll: true });
  else if (!phoneEl?.value.trim()) phoneEl?.focus({ preventScroll: true });
  else $('loginSubmit')?.focus({ preventScroll: true });
}

boot();
