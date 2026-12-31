-- ============================================================================
--  صيدلية عبد العزيز إبراهيم – بونورة، غرداية
--  Supabase / PostgreSQL schema (tables, integrity triggers, RLS, storage, realtime)
-- ============================================================================
--  طريقة التنفيذ (Supabase SQL Editor أو psql):
--    1) نفّذوا هذا الملف كاملًا:      supabase/schema.sql
--    2) ثم بيانات المتجر الأولية:     supabase/seed.sql
--    3) أنشئوا مستخدم الأدمن من Authentication → Users، ثم سجّلوه في جدول admins (انظر README).
--
--  ملاحظات أمنية:
--    • الواجهة العامة تستخدم مفتاح anon فقط. كل الصلاحيات محمية بـ RLS.
--    • الطلبات والاستفسارات: الإدخال العام مسموح، لكن قيمها الحساسة (الحالة، الأسعار،
--      المجاميع، رسوم التوصيل، أسماء المنتجات…) تُحسب وتُثبَّت داخل مشغّلات (Triggers)
--      بخاصية SECURITY DEFINER، فلا يمكن للعميل تزويرها.
--    • قراءة الطلبات/الاستفسارات وتعديلها وحذفها للأدمن فقط (public.is_admin()).
-- ============================================================================

begin;

-- ============================================================================
-- 1) Tables
-- ============================================================================

-- 1.1 Admins ----------------------------------------------------------------
--    No RLS policies on purpose: only SECURITY DEFINER helpers / service_role can read it.
create table if not exists public.admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  email      text,
  created_at timestamptz not null default now()
);
comment on table public.admins is 'حسابات الأدمن المسموح لها بالدخول إلى لوحة التحكم. أضيفوا بريد/معرّف مستخدم Supabase Auth هنا بعد إنشائه.';

-- 1.2 Categories ------------------------------------------------------------
create table if not exists public.categories (
  id         text primary key check (id ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  name_ar    text not null check (char_length(btrim(name_ar)) > 0),
  name_fr    text not null check (char_length(btrim(name_fr)) > 0),
  desc_ar    text not null default '',
  desc_fr    text not null default '',
  icon       text not null default 'package',
  sort_order integer not null default 0,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 1.3 Products --------------------------------------------------------------
--    Online catalog is limited to OTC / parapharmacy / dermo-cosmetics / supplements / equipment.
create table if not exists public.products (
  id             text primary key check (id ~ '^[a-z0-9][a-z0-9-]{1,79}$'),
  category_id    text not null references public.categories (id) on update cascade on delete restrict,
  name_ar        text not null check (char_length(btrim(name_ar)) > 0),
  name_fr        text not null check (char_length(btrim(name_fr)) > 0),
  short_desc_ar  text not null default '',
  short_desc_fr  text not null default '',
  description_ar text not null default '',
  description_fr text not null default '',
  brand          text not null default '',
  size           text not null default '',
  price          numeric(12, 2) not null check (price >= 0),
  old_price      numeric(12, 2),
  stock          integer not null default 0 check (stock >= 0),
  is_active      boolean not null default true,
  is_featured    boolean not null default false,
  badge_ar       text,
  badge_fr       text,
  tags           text[] not null default '{}'::text[],
  image_url      text not null default 'assets/products/placeholder.svg',
  usage_ar       text not null default '',
  usage_fr       text not null default '',
  sort_order     integer not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint products_old_price_check check (old_price is null or old_price > price)
);
comment on table public.products is 'المنتجات المعروضة للبيع عبر الموقع (بدون أدوية تستلزم وصفة طبية).';

-- 1.4 Wilayas (58 wilayas + delivery lookup) --------------------------------
create table if not exists public.wilayas (
  code    text primary key check (code ~ '^[0-9]{2}$'),
  name_ar text not null,
  name_fr text not null
);

-- 1.5 Store settings (single row, id = 1) --------------------------------------
create table if not exists public.store_settings (
  id                  integer primary key default 1 check (id = 1),
  phone               text not null default '0559784153',
  whatsapp            text not null default '213559784153',
  is_open             boolean not null default true,
  is_on_call          boolean not null default false,
  delivery_home_enabled boolean not null default true,
  hours_ar            text not null default '',
  hours_fr            text not null default '',
  on_call_note_ar     text not null default '',
  on_call_note_fr     text not null default '',
  delivery_fee_pickup numeric(10, 2) not null default 0 check (delivery_fee_pickup >= 0),
  delivery_fee_local  numeric(10, 2) not null default 400 check (delivery_fee_local >= 0),
  delivery_fee_wilaya numeric(10, 2) not null default 800 check (delivery_fee_wilaya >= 0),
  payment_cod         boolean not null default true,
  payment_baridimob   boolean not null default false,
  payment_cib         boolean not null default false,
  payment_ccp         boolean not null default false,
  payment_details_ar  text not null default '',
  payment_details_fr  text not null default '',
  updated_at          timestamptz not null default now()
);
-- Idempotent upgrade for databases created before the home-delivery toggle existed.
alter table public.store_settings add column if not exists delivery_home_enabled boolean not null default true;
comment on table public.store_settings is 'إعدادات المتجر: الهاتف/واتساب، حالة الصيدلية، أوقات العمل، تفعيل التوصيل إلى المنزل، رسوم التوصيل، وطرق الدفع المفعّلة. صف واحد فقط id = 1.';
comment on column public.store_settings.delivery_home_enabled is 'تفعيل/تعطيل خدمة التوصيل إلى المنزل. عند التعطيل يبقى الاستلام من الصيدلية متاحًا فقط.';

-- 1.6 Orders ------------------------------------------------------------------
--    Item snapshots (name, unit price, line total, image) are stored in `items` (jsonb)
--    and computed by the trigger below, so later price edits never rewrite past orders.
create table if not exists public.orders (
  id              uuid primary key default gen_random_uuid(),
  order_number    bigint generated always as identity unique,
  reference       text not null unique check (reference ~ '^[A-Z0-9][A-Z0-9-]{4,39}$'),
  customer_name   text not null,
  phone           text not null check (phone ~ '^0[567][0-9]{8}$'),
  wilaya_code     text not null references public.wilayas (code) on update cascade,
  wilaya_name_ar  text not null,
  wilaya_name_fr  text not null,
  commune         text not null default '',
  address         text not null,
  delivery_method text not null check (delivery_method in ('pickup', 'home')),
  delivery_fee    numeric(12, 2) not null default 0 check (delivery_fee >= 0),
  payment_method  text not null check (payment_method in ('cod', 'baridimob', 'cib', 'ccp')),
  items           jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 50),
  subtotal        numeric(12, 2) not null check (subtotal >= 0),
  total           numeric(12, 2) not null check (total >= 0),
  notes           text not null default '',
  status          text not null default 'new' check (status in ('new', 'preparing', 'out_for_delivery', 'completed', 'cancelled')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
comment on table public.orders is 'طلبات الزبائن. كل الحقول المالية وحالة الطلب تُحسب في مشغّل orders_before_insert.';
comment on column public.orders.order_number is 'رقم تسلسلي داخلي للطلبات (لا يعتمد عليه العميل).';
comment on column public.orders.reference is 'المرجع العلني الذي يراه الزبون، مثل CMD-7K2AX.';

-- 1.7 Inquiries (availability / prescription / consultation) -------------------
create table if not exists public.inquiries (
  id              uuid primary key default gen_random_uuid(),
  reference       text not null unique check (reference ~ '^[A-Z0-9][A-Z0-9-]{4,39}$'),
  customer_name   text not null,
  phone           text not null check (phone ~ '^0[567][0-9]{8}$'),
  inquiry_type    text not null check (inquiry_type in ('availability', 'prescription', 'consultation')),
  medicine_name   text not null default '',
  message         text not null default '',
  attachment_path text,
  attachment_name text,
  status          text not null default 'new' check (status in ('new', 'answered', 'available', 'unavailable')),
  admin_note      text not null default '',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
comment on table public.inquiries is 'استفسارات «تحقق من التوفر / تواصل مع الصيدلي». المرفقات تُرفع إلى bucket خاص اسمه prescriptions.';

-- 1.8 Catalog change signal (public Realtime notify for the storefront) ---------
--    RLS hides inactive products from anon, so anon Realtime subscribers never receive
--    the UPDATE that hides a product (the new row is invisible to them). This single-row
--    table is bumped by a trigger on every products change and is publicly readable, so
--    the storefront refetches the active catalog whenever the signal changes.
create table if not exists public.catalog_signals (
  id         smallint primary key default 1 check (id = 1),
  version    bigint not null default 0,
  updated_at timestamptz not null default now()
);
comment on table public.catalog_signals is 'إشارة تغيير الكتالوج: صف واحد يُحدَّث تلقائيًا بعد أي تغيير في products ليُنبّه الزوار (anon) عبر Realtime إلى إعادة جلب المنتجات النشطة.';
insert into public.catalog_signals (id, version) values (1, 0) on conflict (id) do nothing;

-- 1.9 Indexes -----------------------------------------------------------------
create index if not exists products_category_idx     on public.products (category_id);
create index if not exists products_active_sort_idx  on public.products (is_active, sort_order);
create index if not exists orders_created_at_idx     on public.orders (created_at desc);
create index if not exists orders_status_idx         on public.orders (status);
create index if not exists inquiries_created_at_idx  on public.inquiries (created_at desc);
create index if not exists inquiries_status_idx      on public.inquiries (status);

-- ============================================================================
-- 2) Helper function, triggers & integrity functions
-- ============================================================================

-- 2.0 is_admin(): is the current authenticated user registered as an admin? -----
--     SECURITY DEFINER so it can read public.admins (which has RLS enabled and no policies).
--     Used by RLS policies below and called from the admin UI via rpc('is_admin').
--     (Defined after the tables so its body always resolves, on any PostgreSQL version.)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.admins a where a.user_id = auth.uid()
  );
$$;

comment on function public.is_admin() is 'Returns true when auth.uid() is registered in public.admins. Used by RLS policies and by the admin UI (rpc is_admin).';

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

-- 2.1 Generic updated_at -------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- 2.2 Products: default sort_order for newly added products + updated_at --------
--    (The admin UI omits sort_order when adding a product; new products go to the end of the list.)
create or replace function public.products_before_write()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_next integer;
begin
  if new.sort_order is null then
    select coalesce(max(p.sort_order), 0) + 1 into v_next from public.products p;
    new.sort_order := v_next;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- 2.3 Orders: validate + snapshot + compute fees/totals on EVERY insert --------
--    Mirrors the Demo Mode rules in js/backend.js (demoCreateOrder / demoDeliverFee):
--      • delivery: pickup (wilaya 47, delivery_fee_pickup) | home (only when delivery_home_enabled is true)
--                  home in wilaya 47 → delivery_fee_local, other wilayas → delivery_fee_wilaya
--      • payment must be enabled in store_settings at insert time
--      • items: 1..50 distinct lines, qty 1..20, product exists + is_active + stock >= qty
--      • status is always 'new'; totals are never taken from the client
--    Stock is NOT decremented here (same behaviour as Demo Mode); the pharmacist manages stock.
create or replace function public.orders_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  s            public.store_settings%rowtype;
  v_method     text;
  v_payment    text;
  v_payment_ok boolean;
  v_name       text;
  v_phone      text;
  v_notes      text;
  v_commune    text;
  v_address    text;
  v_fee        numeric(12, 2);
  v_wilaya     public.wilayas%rowtype;
  v_ref        text;
  v_items      jsonb := '[]'::jsonb;
  v_seen       text[] := array[]::text[];
  v_line       jsonb;
  v_pid        text;
  v_qty_text   text;
  v_qty        integer;
  v_product    public.products%rowtype;
  v_line_total numeric(12, 2);
  v_subtotal   numeric(12, 2) := 0;
  v_lines      integer := 0;
begin
  select * into s from public.store_settings where id = 1;
  if not found then
    raise exception 'STORE_NOT_CONFIGURED';
  end if;

  -- Server-controlled fields: overwritten whatever the client sent.
  new.id         := gen_random_uuid();
  new.status     := 'new';
  new.created_at := now();
  new.updated_at := now();

  -- Customer ------------------------------------------------------------------
  v_name := btrim(regexp_replace(coalesce(new.customer_name, ''), '[[:space:]]+', ' ', 'g'));
  if char_length(v_name) < 2 or char_length(v_name) > 100 then
    raise exception 'INVALID_CUSTOMER_NAME';
  end if;
  new.customer_name := v_name;

  v_phone := btrim(coalesce(new.phone, ''));
  if v_phone !~ '^0[567][0-9]{8}$' then
    raise exception 'INVALID_PHONE';
  end if;
  new.phone := v_phone;

  -- Payment method must be known AND enabled in store_settings -----------------
  v_payment := lower(btrim(coalesce(new.payment_method, '')));
  if v_payment not in ('cod', 'baridimob', 'cib', 'ccp') then
    raise exception 'INVALID_PAYMENT';
  end if;
  v_payment_ok := case v_payment
    when 'cod'       then s.payment_cod
    when 'baridimob' then s.payment_baridimob
    when 'cib'       then s.payment_cib
    when 'ccp'       then s.payment_ccp
  end;
  if v_payment_ok is not true then
    raise exception 'PAYMENT_UNAVAILABLE';
  end if;
  new.payment_method := v_payment;

  -- Notes -----------------------------------------------------------------------
  v_notes := btrim(coalesce(new.notes, ''));
  if char_length(v_notes) > 500 then
    raise exception 'NOTES_TOO_LONG';
  end if;
  new.notes := v_notes;

  -- Delivery method, destination & fee (never trusted from the client) ----------
  v_method := lower(btrim(coalesce(new.delivery_method, '')));
  if v_method = 'pickup' then
    new.wilaya_code := '47';
    v_fee := round(coalesce(s.delivery_fee_pickup, 0), 2);
    v_commune := '';
    v_address := left(btrim(coalesce(nullif(btrim(new.address), ''), 'استلام من الصيدلية – حي إيدر')), 220);
  elsif v_method = 'home' then
    if s.delivery_home_enabled is not true then
      raise exception 'DELIVERY_UNAVAILABLE';
    end if;
    v_commune := btrim(regexp_replace(coalesce(new.commune, ''), '[[:space:]]+', ' ', 'g'));
    v_address := btrim(coalesce(new.address, ''));
    if char_length(v_commune) < 2 or char_length(v_commune) > 80 then
      raise exception 'INVALID_ADDRESS';
    end if;
    if char_length(v_address) < 5 or char_length(v_address) > 220 then
      raise exception 'INVALID_ADDRESS';
    end if;
    if coalesce(new.wilaya_code, '') = '47' then
      v_fee := round(coalesce(s.delivery_fee_local, 0), 2);
    else
      v_fee := round(coalesce(s.delivery_fee_wilaya, 0), 2);
    end if;
  else
    raise exception 'INVALID_DELIVERY';
  end if;
  if v_fee < 0 then
    raise exception 'INVALID_FEES';
  end if;

  select * into v_wilaya from public.wilayas where code = new.wilaya_code;
  if not found then
    raise exception 'INVALID_WILAYA';
  end if;

  new.delivery_method := v_method;
  new.commune         := v_commune;
  new.address         := v_address;
  new.delivery_fee    := v_fee;
  new.wilaya_name_ar  := v_wilaya.name_ar;
  new.wilaya_name_fr  := v_wilaya.name_fr;

  -- Items: validate against the live catalog and snapshot names/prices/images ----
  if new.items is null or jsonb_typeof(new.items) <> 'array' then
    raise exception 'ORDER_EMPTY';
  end if;
  if jsonb_array_length(new.items) = 0 then
    raise exception 'ORDER_EMPTY';
  end if;
  if jsonb_array_length(new.items) > 50 then
    raise exception 'ORDER_TOO_LARGE';
  end if;

  for v_line in select elem from jsonb_array_elements(new.items) as t(elem) loop
    if jsonb_typeof(v_line) <> 'object' then
      raise exception 'INVALID_ITEM';
    end if;

    v_pid := btrim(coalesce(v_line ->> 'product_id', ''));
    if v_pid = '' or char_length(v_pid) > 100 then
      raise exception 'INVALID_ITEM';
    end if;
    if v_pid = any(v_seen) then
      raise exception 'DUPLICATE_ITEM';
    end if;
    v_seen := array_append(v_seen, v_pid);

    v_qty_text := btrim(coalesce(v_line ->> 'qty', ''));
    if v_qty_text !~ '^[0-9]{1,3}$' then
      raise exception 'INVALID_QTY';
    end if;
    v_qty := v_qty_text::integer;
    if v_qty < 1 or v_qty > 20 then
      raise exception 'INVALID_QTY';
    end if;

    select * into v_product from public.products where id = v_pid;
    if not found or v_product.is_active is not true then
      raise exception 'PRODUCT_UNAVAILABLE';
    end if;
    if v_product.stock < v_qty then
      raise exception 'INSUFFICIENT_STOCK';
    end if;

    v_line_total := round(v_product.price * v_qty, 2);
    v_items := v_items || jsonb_build_object(
      'product_id', v_product.id,
      'name_ar',    v_product.name_ar,
      'name_fr',    v_product.name_fr,
      'unit_price', v_product.price,
      'qty',        v_qty,
      'line_total', v_line_total,
      'image_url',  coalesce(nullif(v_product.image_url, ''), 'assets/products/placeholder.svg')
    );
    v_subtotal := v_subtotal + v_line_total;
    v_lines := v_lines + 1;
  end loop;

  if v_lines = 0 then
    raise exception 'ORDER_EMPTY';
  end if;

  new.items    := v_items;
  new.subtotal := round(v_subtotal, 2);
  new.total    := round(v_subtotal + v_fee, 2);

  -- Public reference (same shape as the client generator: CMD-XXXXX) -------------
  v_ref := upper(btrim(coalesce(new.reference, '')));
  if v_ref = '' then
    v_ref := 'CMD-' || to_char(now() at time zone 'utc', 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));
  elsif v_ref !~ '^[A-Z0-9][A-Z0-9-]{4,39}$' then
    raise exception 'INVALID_REFERENCE';
  end if;
  if exists (select 1 from public.orders o where o.reference = v_ref) then
    raise exception 'REFERENCE_TAKEN';
  end if;
  new.reference := v_ref;

  return new;
end;
$$;

comment on function public.orders_before_insert() is 'Validates and recomputes every incoming order (status=new, item snapshots, fees, totals). Client-supplied financial fields are ignored.';

-- 2.4 Inquiries: sanitize + force initial state on insert -----------------------
--    Mirrors the storefront rules: type in (availability|prescription|consultation),
--    medicine name required for availability/prescription, message required for consultation.
--    Admin-only fields (status, admin_note) are always reset on insert.
create or replace function public.inquiries_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_name    text;
  v_phone   text;
  v_type    text;
  v_med     text;
  v_message text;
  v_ref     text;
  v_path    text;
begin
  new.id         := gen_random_uuid();
  new.status     := 'new';
  new.admin_note := '';
  new.created_at := now();
  new.updated_at := now();

  -- Customer ------------------------------------------------------------------
  v_name := btrim(regexp_replace(coalesce(new.customer_name, ''), '[[:space:]]+', ' ', 'g'));
  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'INVALID_CUSTOMER_NAME';
  end if;
  new.customer_name := v_name;

  v_phone := btrim(coalesce(new.phone, ''));
  if v_phone !~ '^0[567][0-9]{8}$' then
    raise exception 'INVALID_PHONE';
  end if;
  new.phone := v_phone;

  -- Type & content ---------------------------------------------------------------
  v_type := lower(btrim(coalesce(new.inquiry_type, '')));
  if v_type not in ('availability', 'prescription', 'consultation') then
    raise exception 'INVALID_TYPE';
  end if;
  new.inquiry_type := v_type;

  v_med := btrim(coalesce(new.medicine_name, ''));
  if char_length(v_med) > 140 then
    raise exception 'INVALID_MEDICINE_NAME';
  end if;
  if v_type in ('availability', 'prescription') and v_med = '' then
    raise exception 'INVALID_MEDICINE_NAME';
  end if;
  new.medicine_name := v_med;

  v_message := btrim(coalesce(new.message, ''));
  if char_length(v_message) > 1200 then
    raise exception 'MESSAGE_TOO_LONG';
  end if;
  if v_type = 'consultation' and v_message = '' then
    raise exception 'INVALID_MESSAGE';
  end if;
  new.message := v_message;

  -- Public reference (same shape as the client generator: REQ-XXXXX) -------------
  v_ref := upper(btrim(coalesce(new.reference, '')));
  if v_ref = '' then
    v_ref := 'REQ-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));
  elsif v_ref !~ '^[A-Z0-9][A-Z0-9-]{4,39}$' then
    raise exception 'INVALID_REFERENCE';
  end if;
  if exists (select 1 from public.inquiries i where i.reference = v_ref) then
    raise exception 'REFERENCE_TAKEN';
  end if;
  new.reference := v_ref;

  -- Optional attachment uploaded beforehand to the private `prescriptions` bucket --
  v_path := nullif(btrim(coalesce(new.attachment_path, '')), '');
  if v_path is not null then
    if char_length(v_path) > 200
       or v_path !~ '^[A-Za-z0-9][A-Za-z0-9._-]*\.(jpg|jpeg|png|webp|pdf)$'
       or position('..' in v_path) > 0 then
      raise exception 'INVALID_ATTACHMENT';
    end if;
  end if;
  new.attachment_path := v_path;
  if v_path is null then
    new.attachment_name := null;
  else
    new.attachment_name := nullif(left(btrim(coalesce(new.attachment_name, '')), 200), '');
  end if;

  return new;
end;
$$;

comment on function public.inquiries_before_insert() is 'Sanitizes incoming inquiries and forces status=new / admin_note='''' so clients cannot pre-set admin fields.';

-- 2.4b Catalog change signal: bump the single-row signal after any products change --
--      SECURITY DEFINER so it can write public.catalog_signals even though clients cannot.
create or replace function public.bump_catalog_signal()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.catalog_signals (id, version, updated_at)
  values (1, 1, now())
  on conflict (id) do update
    set version = public.catalog_signals.version + 1,
        updated_at = now();
  return null;
end;
$$;

comment on function public.bump_catalog_signal() is 'Bumps public.catalog_signals after any INSERT/UPDATE/DELETE on public.products so anon storefronts refetch the active catalog via Realtime.';
revoke all on function public.bump_catalog_signal() from public;

-- 2.5 Attach triggers (drop + create keeps the script safely re-runnable) -------
drop trigger if exists products_before_write on public.products;
create trigger products_before_write
  before insert or update on public.products
  for each row execute function public.products_before_write();

drop trigger if exists products_catalog_signal on public.products;
create trigger products_catalog_signal
  after insert or update or delete on public.products
  for each statement execute function public.bump_catalog_signal();

drop trigger if exists orders_before_insert on public.orders;
create trigger orders_before_insert
  before insert on public.orders
  for each row execute function public.orders_before_insert();

drop trigger if exists orders_set_updated_at on public.orders;
create trigger orders_set_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

drop trigger if exists inquiries_before_insert on public.inquiries;
create trigger inquiries_before_insert
  before insert on public.inquiries
  for each row execute function public.inquiries_before_insert();

drop trigger if exists inquiries_set_updated_at on public.inquiries;
create trigger inquiries_set_updated_at
  before update on public.inquiries
  for each row execute function public.set_updated_at();

drop trigger if exists categories_set_updated_at on public.categories;
create trigger categories_set_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

drop trigger if exists store_settings_set_updated_at on public.store_settings;
create trigger store_settings_set_updated_at
  before update on public.store_settings
  for each row execute function public.set_updated_at();

-- ============================================================================
-- 3) Row Level Security
-- ============================================================================
alter table public.admins         enable row level security;
alter table public.categories     enable row level security;
alter table public.products       enable row level security;
alter table public.wilayas        enable row level security;
alter table public.store_settings enable row level security;
alter table public.orders         enable row level security;
alter table public.inquiries      enable row level security;
alter table public.catalog_signals enable row level security;

-- 3.1 admins: no policies at all → nobody with anon/authenticated key can read or write it.
--     (public.is_admin() reads it as SECURITY DEFINER.)

-- 3.2 categories ---------------------------------------------------------------
drop policy if exists categories_public_read  on public.categories;
drop policy if exists categories_admin_insert on public.categories;
drop policy if exists categories_admin_update on public.categories;
drop policy if exists categories_admin_delete on public.categories;

create policy categories_public_read on public.categories
  for select to anon, authenticated
  using (is_active = true or public.is_admin());

create policy categories_admin_insert on public.categories
  for insert to authenticated
  with check (public.is_admin());

create policy categories_admin_update on public.categories
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy categories_admin_delete on public.categories
  for delete to authenticated
  using (public.is_admin());

-- 3.3 products: public sees only active products; admins see and manage everything.
drop policy if exists products_public_read  on public.products;
drop policy if exists products_admin_insert on public.products;
drop policy if exists products_admin_update on public.products;
drop policy if exists products_admin_delete on public.products;

create policy products_public_read on public.products
  for select to anon, authenticated
  using (is_active = true or public.is_admin());

create policy products_admin_insert on public.products
  for insert to authenticated
  with check (public.is_admin());

create policy products_admin_update on public.products
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy products_admin_delete on public.products
  for delete to authenticated
  using (public.is_admin());

-- 3.4 wilayas: public reference data, admin-managed.
drop policy if exists wilayas_public_read  on public.wilayas;
drop policy if exists wilayas_admin_insert on public.wilayas;
drop policy if exists wilayas_admin_update on public.wilayas;
drop policy if exists wilayas_admin_delete on public.wilayas;

create policy wilayas_public_read on public.wilayas
  for select to anon, authenticated
  using (true);

create policy wilayas_admin_insert on public.wilayas
  for insert to authenticated
  with check (public.is_admin());

create policy wilayas_admin_update on public.wilayas
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy wilayas_admin_delete on public.wilayas
  for delete to authenticated
  using (public.is_admin());

-- 3.5 store_settings: public read (storefront needs hours/fees/payment flags), admin write.
drop policy if exists store_settings_public_read  on public.store_settings;
drop policy if exists store_settings_admin_insert on public.store_settings;
drop policy if exists store_settings_admin_update on public.store_settings;
drop policy if exists store_settings_admin_delete on public.store_settings;

create policy store_settings_public_read on public.store_settings
  for select to anon, authenticated
  using (true);

create policy store_settings_admin_insert on public.store_settings
  for insert to authenticated
  with check (public.is_admin());

create policy store_settings_admin_update on public.store_settings
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy store_settings_admin_delete on public.store_settings
  for delete to authenticated
  using (public.is_admin());

-- 3.6 orders: anyone may place an order; only admins may read / update / delete.
drop policy if exists orders_public_insert on public.orders;
drop policy if exists orders_admin_select  on public.orders;
drop policy if exists orders_admin_update  on public.orders;
drop policy if exists orders_admin_delete  on public.orders;

create policy orders_public_insert on public.orders
  for insert to anon, authenticated
  with check (true);

create policy orders_admin_select on public.orders
  for select to authenticated
  using (public.is_admin());

create policy orders_admin_update on public.orders
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy orders_admin_delete on public.orders
  for delete to authenticated
  using (public.is_admin());

-- 3.7 inquiries: anyone may submit; only admins may read / update / delete.
drop policy if exists inquiries_public_insert on public.inquiries;
drop policy if exists inquiries_admin_select  on public.inquiries;
drop policy if exists inquiries_admin_update  on public.inquiries;
drop policy if exists inquiries_admin_delete  on public.inquiries;

create policy inquiries_public_insert on public.inquiries
  for insert to anon, authenticated
  with check (true);

create policy inquiries_admin_select on public.inquiries
  for select to authenticated
  using (public.is_admin());

create policy inquiries_admin_update on public.inquiries
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy inquiries_admin_delete on public.inquiries
  for delete to authenticated
  using (public.is_admin());

-- 3.8 catalog_signals: public read-only; writes happen only via the SECURITY DEFINER trigger.
--     No insert/update/delete policies + no write grants → clients can never modify the signal.
drop policy if exists catalog_signals_public_read on public.catalog_signals;

create policy catalog_signals_public_read on public.catalog_signals
  for select to anon, authenticated
  using (true);

-- ============================================================================
-- 4) Privileges (explicit, defence in depth on top of RLS)
-- ============================================================================
revoke all on table public.admins from anon, authenticated;

revoke all on table public.categories, public.products, public.wilayas, public.store_settings, public.orders, public.inquiries from anon;
grant select on table public.categories, public.products, public.wilayas, public.store_settings to anon;
grant insert on table public.orders, public.inquiries to anon;
revoke all on table public.catalog_signals from anon, authenticated;
grant select on table public.catalog_signals to anon, authenticated;

revoke all on table public.categories, public.products, public.wilayas, public.store_settings, public.orders, public.inquiries from authenticated;
grant select, insert, update, delete on table public.categories, public.products, public.wilayas, public.store_settings to authenticated;
grant select, insert, update, delete on table public.orders, public.inquiries to authenticated;

grant execute on function public.is_admin() to anon, authenticated, service_role;

-- ============================================================================
-- 5) Storage buckets & policies
--    • product-images : public bucket, images only, admin-only writes
--    • prescriptions  : PRIVATE bucket, anyone may upload (storefront), only admins may read
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('product-images', 'product-images', true,  5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('prescriptions',  'prescriptions',  false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 5.1 product-images -----------------------------------------------------------
drop policy if exists "product_images_public_read"   on storage.objects;
drop policy if exists "product_images_admin_insert"  on storage.objects;
drop policy if exists "product_images_admin_update"  on storage.objects;
drop policy if exists "product_images_admin_delete"  on storage.objects;

create policy "product_images_public_read" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'product-images');

create policy "product_images_admin_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'product-images' and public.is_admin());

create policy "product_images_admin_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'product-images' and public.is_admin())
  with check (bucket_id = 'product-images' and public.is_admin());

create policy "product_images_admin_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'product-images' and public.is_admin());

-- 5.2 prescriptions (private; admins read via short-lived signed URLs) -----------
drop policy if exists "prescriptions_public_upload" on storage.objects;
drop policy if exists "prescriptions_admin_read"    on storage.objects;
drop policy if exists "prescriptions_admin_update"  on storage.objects;
drop policy if exists "prescriptions_admin_delete"  on storage.objects;

create policy "prescriptions_public_upload" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'prescriptions');

create policy "prescriptions_admin_read" on storage.objects
  for select to authenticated
  using (bucket_id = 'prescriptions' and public.is_admin());

create policy "prescriptions_admin_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'prescriptions' and public.is_admin())
  with check (bucket_id = 'prescriptions' and public.is_admin());

create policy "prescriptions_admin_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'prescriptions' and public.is_admin());

-- ============================================================================
-- 6) Realtime (orders & inquiries for the admin dashboard, catalog/settings for the storefront)
--    Storefront listens to catalog_signals (not products) because RLS hides inactive rows
--    from anon, which would swallow the UPDATE that hides a product.
-- ============================================================================
alter table public.orders    replica identity full;
alter table public.inquiries replica identity full;

do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['orders', 'inquiries', 'products', 'categories', 'store_settings', 'catalog_signals'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  else
    raise notice 'Publication supabase_realtime not found - enable Realtime for orders, inquiries, products, categories, store_settings, catalog_signals from the Supabase dashboard.';
  end if;
end
$$;

commit;

-- ============================================================================
--  Optional sanity checks (run manually after executing schema.sql):
--
--    select tablename, rowsecurity from pg_tables where schemaname = 'public' order by 1;
--    select id, public, file_size_limit, allowed_mime_types from storage.buckets where id in ('product-images','prescriptions');
--    select polname, polcmd, polroles::regrole[] from pg_policy where polrelid = 'public.orders'::regclass;
-- ============================================================================
