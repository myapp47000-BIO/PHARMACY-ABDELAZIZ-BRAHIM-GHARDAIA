/*
 * إعدادات المشروع — Project configuration
 * ------------------------------------------------------------------
 * 1) اترك القيمتين فارغتين لتشغيل النسخة التجريبية المحلية بالكامل
 *    (الكتالوج + السلة + الطلبيات + لوحة التحكم) دون أي خدمة خارجية.
 * 2) لربط Supabase: أنشئ مشروعًا مجانيًا، نفّذ supabase/schema.sql ثم
 *    supabase/seed.sql في SQL Editor، ثم ضع القيمتين أدناه.
 *    لا تضع مفتاح service_role هنا أبدًا — المفتاح العام anon key يكفي.
 */
window.PHARMACY_CONFIG = {
  // مشروع: ertsbeqogsmyuagfthhd (سحابي)
  supabaseUrl: 'https://ertsbeqogsmyuagfthhd.supabase.co',
  // Supabase Dashboard > Project Settings > API > anon public key
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVydHNiZXFvZ3NteXVhZ2Z0aGhkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgxMjk1MzEsImV4cCI6MjExMzcwNTUzMX0.J4-gQZIMdxCariOjEdxPgwSxWeFBiBHPOx5LISq3VwQ',

  // معطيات الصيدلية الثابتة: تظهر في الواجهة، صفحة الدخول، لوحة التحكم والوصولات.
  pharmacy: {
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
  },

  // هوية المشرف المعتمد: لوحة التحكم والصلاحيات لهذا البريد وهذا الهاتف فقط.
  // الصلاحيات الفعلية تبقى من Supabase Auth + جدول admins (RLS).
  adminEmail: 'myapp47000@gmail.com',
  adminPhone: '0549659691',

  // بيانات دخول لوحة التحكم في الوضع التجريبي المحلي فقط.
  // عند ربط Supabase يتم تجاهلها بالكامل ويُستخدم Supabase Auth + جدول admins.
  demoAdmin: {
    email: 'myapp47000@gmail.com',
    phone: '0549659691',
    password: 'Admin@2026',
  },
};
