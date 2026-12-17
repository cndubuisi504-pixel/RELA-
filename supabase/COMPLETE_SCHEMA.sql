-- ===========================================================================
-- rela. 0001_init
-- Core schema: businesses, documents, items, conversions, subscriptions,
-- usage counters, notifications, audit logs. RLS everywhere, safe public
-- verification, atomic per-business/per-day document numbering.
-- Money is ALWAYS integer kobo (₦1,000.00 = 100000).
-- ===========================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- enums ---
do $$ begin
  create type plan_tier as enum ('free', 'starter');
exception when duplicate_object then null; end $$;

do $$ begin
  create type document_type as enum ('receipt', 'invoice', 'quotation');
exception when duplicate_object then null; end $$;

do $$ begin
  create type document_mode as enum ('product', 'service');
exception when duplicate_object then null; end $$;

do $$ begin
  create type quantity_label as enum ('qty', 'hours', 'days', 'projects', 'sessions');
exception when duplicate_object then null; end $$;

do $$ begin
  create type conversion_type as enum ('quotation_to_invoice', 'invoice_to_receipt');
exception when duplicate_object then null; end $$;

do $$ begin
  create type subscription_state as enum ('inactive', 'pending', 'active', 'past_due', 'expired', 'canceled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type document_visibility as enum ('private', 'link');
exception when duplicate_object then null; end $$;

-- ------------------------------------------------------------- helpers ----
create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ------------------------------------------------------------- profiles ---
create table if not exists profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  role text not null default 'owner' check (role in ('owner', 'admin')),
  plan plan_tier not null default 'free',
  subscription_status subscription_state not null default 'inactive',
  subscription_started_at timestamptz,
  subscription_ends_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists profiles_touch on profiles;
create trigger profiles_touch before update on profiles
  for each row execute function set_updated_at();

-- Create a profile for every new auth user.
create or replace function handle_new_user()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- ----------------------------------------------------------- businesses ---
-- One business per owner in v1. Acts as the tenant root for all documents.
create table if not exists businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  address text not null,
  phone text not null,
  email text,
  registration_info text,
  logo_url text,
  signature_url text,
  default_mode document_mode not null default 'product',
  default_theme text not null default 'classic' check (default_theme in ('classic', 'bold', 'minimal')),
  brand_primary text,
  brand_secondary text,
  bank_name text,
  bank_account_name text,
  bank_account_number text,
  setup_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists businesses_touch on businesses;
create trigger businesses_touch before update on businesses
  for each row execute function set_updated_at();

-- Current tenant for RLS. Security definer so policies stay cheap and safe.
create or replace function current_business_id()
returns uuid language sql stable security definer set search_path = public, pg_temp as $$
  select id from businesses where owner_id = auth.uid() limit 1;
$$;

-- --------------------------------------------------------- numbering ------
-- Atomic per business / per type / per day sequence. The upsert locks the row,
-- so concurrent requests cannot produce duplicate numbers.
create table if not exists document_number_sequences (
  business_id uuid not null references businesses (id) on delete cascade,
  document_type document_type not null,
  issued_date date not null,
  last_value integer not null default 0,
  primary key (business_id, document_type, issued_date)
);

create or replace function next_document_number(
  p_business_id uuid,
  p_type document_type,
  p_date date default current_date
) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_seq integer;
  v_prefix text;
begin
  insert into document_number_sequences (business_id, document_type, issued_date, last_value)
  values (p_business_id, p_type, p_date, 1)
  on conflict (business_id, document_type, issued_date)
    do update set last_value = document_number_sequences.last_value + 1
  returning last_value into v_seq;

  v_prefix := case p_type
    when 'receipt' then 'REC'
    when 'invoice' then 'INV'
    else 'QUO'
  end;

  return v_prefix || '-' || to_char(p_date, 'YYYYMMDD') || '-' || lpad(v_seq::text, 4, '0');
end $$;

revoke all on function next_document_number(uuid, document_type, date) from public;
grant execute on function next_document_number(uuid, document_type, date) to authenticated, service_role;

-- ----------------------------------------------------------- documents ---
create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses (id) on delete cascade,
  created_by uuid not null references auth.users (id),
  document_type document_type not null,
  document_number text not null,
  issued_date date not null default current_date,
  daily_sequence integer not null check (daily_sequence > 0),
  public_token text not null unique default encode(gen_random_bytes(16), 'hex'),

  customer_name text not null check (length(trim(customer_name)) > 0),
  customer_phone text,
  customer_email text,
  customer_show_on_public boolean not null default false,

  mode document_mode not null default 'product',
  show_quantity boolean not null default true,
  quantity_label quantity_label not null default 'qty',

  status text not null default 'draft',
  currency char(3) not null default 'NGN',

  subtotal_kobo bigint not null default 0 check (subtotal_kobo >= 0),
  discount_kobo bigint not null default 0 check (discount_kobo >= 0),
  tax_kobo bigint not null default 0 check (tax_kobo >= 0),
  total_kobo bigint not null default 0 check (total_kobo >= 0),
  amount_paid_kobo bigint not null default 0 check (amount_paid_kobo >= 0),
  balance_remaining_kobo bigint not null default 0 check (balance_remaining_kobo >= 0),

  due_date date,
  valid_until date,
  terms text,
  payment_terms text,
  payment_method text,
  internal_notes text,

  visibility document_visibility not null default 'link',
  source_document_id uuid references documents (id) on delete set null,
  converted_to_document_id uuid references documents (id) on delete set null,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint documents_number_unique unique (business_id, document_number),
  constraint documents_balance_matches check (balance_remaining_kobo = total_kobo - amount_paid_kobo),
  constraint documents_paid_not_over_total check (amount_paid_kobo <= total_kobo),
  constraint documents_total_matches check (total_kobo = subtotal_kobo - discount_kobo + tax_kobo),
  constraint documents_status_by_type check (
    (document_type = 'receipt'   and status in ('paid', 'balance_owed', 'void')) or
    (document_type = 'invoice'   and status in ('draft', 'sent', 'partially_paid', 'paid', 'overdue', 'void')) or
    (document_type = 'quotation' and status in ('draft', 'sent', 'accepted', 'declined', 'expired', 'converted', 'void'))
  ),
  constraint documents_due_date_required check (document_type <> 'invoice' or due_date is not null or status = 'draft')
);

drop trigger if exists documents_touch on documents;
create trigger documents_touch before update on documents
  for each row execute function set_updated_at();

create index if not exists documents_business_created_idx on documents (business_id, created_at desc);
create index if not exists documents_business_type_idx on documents (business_id, document_type);
create index if not exists documents_public_token_idx on documents (public_token);
create index if not exists documents_customer_idx on documents (business_id, lower(customer_name));
create index if not exists documents_outstanding_idx on documents (business_id, status)
  where balance_remaining_kobo > 0;

-- -------------------------------------------------------- document items -
create table if not exists document_items (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents (id) on delete cascade,
  item_name text not null check (length(trim(item_name)) > 0),
  description text,
  quantity numeric(12, 3) not null default 1 check (quantity > 0),
  quantity_label quantity_label not null default 'qty',
  unit_price_kobo bigint not null default 0 check (unit_price_kobo >= 0),
  rate_kobo bigint not null default 0 check (rate_kobo >= 0),
  total_kobo bigint not null default 0 check (total_kobo >= 0),
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists document_items_document_idx on document_items (document_id, position);

-- ---------------------------------------------------- document conversion-
create table if not exists document_conversions (
  id uuid primary key default gen_random_uuid(),
  source_document_id uuid not null references documents (id) on delete cascade,
  destination_document_id uuid not null references documents (id) on delete cascade,
  conversion_type conversion_type not null,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  constraint document_conversions_destination_unique unique (destination_document_id),
  -- one conversion per source per type: stops double "convert to invoice"
  constraint document_conversions_source_type_unique unique (source_document_id, conversion_type)
);

create index if not exists document_conversions_source_idx on document_conversions (source_document_id);

-- ---------------------------------------------------------- usage counter -
-- Read usage for date_trunc('month', now()); a missing row means zero, so the
-- counter never depends on a cron job to reset.
create table if not exists document_usage (
  business_id uuid not null references businesses (id) on delete cascade,
  period_month date not null,
  document_count integer not null default 0 check (document_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (business_id, period_month)
);

create or replace function bump_document_usage()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into document_usage (business_id, period_month, document_count)
  values (new.business_id, date_trunc('month', new.issued_date)::date, 1)
  on conflict (business_id, period_month)
    do update set document_count = document_usage.document_count + 1, updated_at = now();
  return new;
end $$;

drop trigger if exists documents_bump_usage on documents;
create trigger documents_bump_usage after insert on documents
  for each row execute function bump_document_usage();

-- Enforce the Free allowance in the database so no client can bypass it.
create or replace function enforce_free_document_limit()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_plan plan_tier;
  v_count integer;
begin
  select p.plan into v_plan
  from profiles p
  join businesses b on b.owner_id = p.id
  where b.id = new.business_id;

  if v_plan = 'free' then
    select coalesce(document_count, 0) into v_count
    from document_usage
    where business_id = new.business_id
      and period_month = date_trunc('month', new.issued_date)::date;

    if coalesce(v_count, 0) >= 5 then
      raise exception 'free_document_limit_reached' using errcode = 'P0001';
    end if;
  end if;

  return new;
end $$;

drop trigger if exists documents_free_limit on documents;
create trigger documents_free_limit before insert on documents
  for each row execute function enforce_free_document_limit();

-- ---------------------------------------------------------- subscriptions -
create table if not exists subscriptions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses (id) on delete cascade,
  profile_id uuid not null references profiles (id) on delete cascade,
  provider text not null default 'flutterwave',
  plan plan_tier not null default 'starter',
  status subscription_state not null default 'pending',
  provider_reference text,
  provider_customer_id text,
  provider_plan_code text,
  amount_kobo bigint,
  currency char(3) default 'NGN',
  started_at timestamptz,
  ends_at timestamptz,
  last_verified_at timestamptz,
  canceled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subscriptions_reference_unique unique (provider, provider_reference)
);

drop trigger if exists subscriptions_touch on subscriptions;
create trigger subscriptions_touch before update on subscriptions
  for each row execute function set_updated_at();

create index if not exists subscriptions_business_idx on subscriptions (business_id, status);
create index if not exists subscriptions_ends_idx on subscriptions (ends_at) where status = 'active';

-- Webhook ledger. Idempotent by provider event id; no user access at all.
create table if not exists subscription_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'flutterwave',
  provider_event_id text not null,
  event_type text not null,
  reference text,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'received' check (status in ('received', 'verified', 'rejected', 'failed', 'duplicate')),
  processing_error text,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint subscription_events_unique unique (provider, provider_event_id)
);

-- ---------------------------------------------------------- notifications -
create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles (id) on delete cascade,
  type text not null,
  title text not null,
  message text not null,
  read_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists notifications_profile_idx on notifications (profile_id, created_at desc);

-- -------------------------------------------------------------- audit log -
create table if not exists audit_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references businesses (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_logs_business_idx on audit_logs (business_id, created_at desc);

-- ===========================================================================
-- Row Level Security
-- ===========================================================================
alter table profiles            enable row level security;
alter table businesses          enable row level security;
alter table documents           enable row level security;
alter table document_items      enable row level security;
alter table document_conversions enable row level security;
alter table document_usage      enable row level security;
alter table document_number_sequences enable row level security;
alter table subscriptions       enable row level security;
alter table subscription_events enable row level security;
alter table notifications       enable row level security;
alter table audit_logs          enable row level security;

-- profiles: a user sees and edits only their own row. Plan changes happen
-- server-side (service role) after a verified payment.
drop policy if exists profiles_select_own on profiles;
create policy profiles_select_own on profiles for select
  using (id = auth.uid());

drop policy if exists profiles_update_own on profiles;
create policy profiles_update_own on profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());

-- A user may edit their name, never their plan or role. Only the service role
-- (verified webhook path, no auth.uid()) can move a plan.
create or replace function protect_profile_plan()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and (
    new.plan is distinct from old.plan
    or new.role is distinct from old.role
    or new.subscription_status is distinct from old.subscription_status
    or new.subscription_started_at is distinct from old.subscription_started_at
    or new.subscription_ends_at is distinct from old.subscription_ends_at
  ) then
    raise exception 'plan_and_role_are_server_managed' using errcode = 'P0002';
  end if;
  return new;
end $$;

drop trigger if exists profiles_protect_plan on profiles;
create trigger profiles_protect_plan before update on profiles
  for each row execute function protect_profile_plan();

-- businesses
drop policy if exists businesses_select_own on businesses;
create policy businesses_select_own on businesses for select
  using (owner_id = auth.uid());

drop policy if exists businesses_insert_own on businesses;
create policy businesses_insert_own on businesses for insert
  with check (owner_id = auth.uid());

drop policy if exists businesses_update_own on businesses;
create policy businesses_update_own on businesses for update
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- documents
drop policy if exists documents_select_own on documents;
create policy documents_select_own on documents for select
  using (business_id = current_business_id());

drop policy if exists documents_insert_own on documents;
create policy documents_insert_own on documents for insert
  with check (business_id = current_business_id() and created_by = auth.uid());

drop policy if exists documents_update_own on documents;
create policy documents_update_own on documents for update
  using (business_id = current_business_id())
  with check (business_id = current_business_id());

drop policy if exists documents_delete_own on documents;
create policy documents_delete_own on documents for delete
  using (business_id = current_business_id());

-- document items
drop policy if exists document_items_all_own on document_items;
create policy document_items_all_own on document_items for all
  using (exists (
    select 1 from documents d
    where d.id = document_items.document_id and d.business_id = current_business_id()
  ))
  with check (exists (
    select 1 from documents d
    where d.id = document_items.document_id and d.business_id = current_business_id()
  ));

-- conversions
drop policy if exists document_conversions_select_own on document_conversions;
create policy document_conversions_select_own on document_conversions for select
  using (exists (
    select 1 from documents d
    where d.id = document_conversions.source_document_id and d.business_id = current_business_id()
  ));

-- usage: read-only to the owner
drop policy if exists document_usage_select_own on document_usage;
create policy document_usage_select_own on document_usage for select
  using (business_id = current_business_id());

-- subscriptions: read-only to the owner (writes only via verified webhook)
drop policy if exists subscriptions_select_own on subscriptions;
create policy subscriptions_select_own on subscriptions for select
  using (business_id = current_business_id());

-- notifications
drop policy if exists notifications_select_own on notifications;
create policy notifications_select_own on notifications for select
  using (profile_id = auth.uid());

drop policy if exists notifications_update_own on notifications;
create policy notifications_update_own on notifications for update
  using (profile_id = auth.uid())
  with check (profile_id = auth.uid());

-- audit logs: owner may read their business trail; only the server writes
drop policy if exists audit_logs_select_own on audit_logs;
create policy audit_logs_select_own on audit_logs for select
  using (business_id = current_business_id());

-- subscription_events: deliberately NO policies -> service role only.

-- Keep numbering sequences server-side only.
drop policy if exists document_number_sequences_none on document_number_sequences;

-- ===========================================================================
-- Public verification — the only path an anonymous visitor can use.
-- Returns a whitelisted projection; internal notes, tags and staff data are
-- never exposed, and the raw documents table stays closed to anon.
-- ===========================================================================
create or replace function public_document(p_token text)
returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'type', d.document_type,
    'number', d.document_number,
    'issued_date', d.issued_date,
    'status', d.status,
    'business', jsonb_build_object(
      'name', b.name,
      'logo_url', b.logo_url,
      'phone', b.phone,
      'email', b.email,
      'address', b.address
    ),
    'customer_name', case when d.customer_show_on_public then d.customer_name else null end,
    'mode', d.mode,
    'quantity_label', d.quantity_label,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', i.item_name,
        'description', i.description,
        'quantity', i.quantity,
        'quantity_label', i.quantity_label,
        'unit_price_kobo', i.unit_price_kobo,
        'rate_kobo', i.rate_kobo,
        'total_kobo', i.total_kobo
      ) order by i.position)
      from document_items i where i.document_id = d.id
    ), '[]'::jsonb),
    'subtotal_kobo', d.subtotal_kobo,
    'discount_kobo', d.discount_kobo,
    'tax_kobo', d.tax_kobo,
    'total_kobo', d.total_kobo,
    'amount_paid_kobo', d.amount_paid_kobo,
    'balance_remaining_kobo', d.balance_remaining_kobo,
    'due_date', d.due_date,
    'valid_until', d.valid_until,
    'verified_with', 'rela'
  )
  from documents d
  join businesses b on b.id = d.business_id
  where d.public_token = p_token
    and d.visibility = 'link'
    and d.status <> 'void';
$$;

revoke all on function public_document(text) from public;
grant execute on function public_document(text) to anon, authenticated;

-- ===========================================================================
-- Storage: branding bucket (logos + signatures), public read, owner-scoped
-- writes. Path convention: <auth.uid()>/logo.png, <auth.uid()>/signature.png
-- ===========================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'branding', 'branding', true, 2097152,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists branding_read on storage.objects;
create policy branding_read on storage.objects for select
  using (bucket_id = 'branding');

drop policy if exists branding_insert_own on storage.objects;
create policy branding_insert_own on storage.objects for insert
  with check (bucket_id = 'branding' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists branding_update_own on storage.objects;
create policy branding_update_own on storage.objects for update
  using (bucket_id = 'branding' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'branding' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists branding_delete_own on storage.objects;
create policy branding_delete_own on storage.objects for delete
  using (bucket_id = 'branding' and (storage.foldername(name))[1] = auth.uid()::text);

-- ===========================================================================
-- Convenience view: usage for the current month (0 when no row exists)
-- ===========================================================================
create or replace view business_usage_current as
select
  b.id as business_id,
  date_trunc('month', current_date)::date as period_month,
  coalesce(u.document_count, 0) as documents_used
from businesses b
left join document_usage u
  on u.business_id = b.id
 and u.period_month = date_trunc('month', current_date)::date;

alter view business_usage_current set (security_invoker = true);
-- 0002: document conversion chain + payment recording
--
-- quotation --convert_document('invoice')--> invoice
-- invoice   --convert_document('receipt', amount)--> receipt
--
-- Totals and statuses are always recomputed here from integer kobo and the
-- current row; the client only supplies ids and an amount.

alter table document_conversions add column if not exists idempotency_key text;
create unique index if not exists document_conversions_idem_idx
  on document_conversions (idempotency_key) where idempotency_key is not null;

-- Stage 1 assumed a document converts once. An invoice can take several partial payments.
alter table document_conversions drop constraint if exists document_conversions_source_type_unique;
create unique index if not exists document_conversions_quote_once_idx
  on document_conversions (source_document_id) where conversion_type = 'quotation_to_invoice';

alter table documents add column if not exists receipt_for_payment_kobo bigint;

-- Converted documents do not consume the monthly allowance: the vendor already
-- paid for the source document. (Free limit + usage counter both skip them.)
create or replace function public.enforce_free_document_limit()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $fn$
declare
  v_plan plan_tier;
  v_count integer;
begin
  if new.source_document_id is not null then
    return new;
  end if;

  select p.plan into v_plan
  from profiles p
  join businesses b on b.owner_id = p.id
  where b.id = new.business_id;

  if v_plan = 'free' then
    select coalesce(document_count, 0) into v_count
    from document_usage
    where business_id = new.business_id
      and period_month = date_trunc('month', new.issued_date)::date;

    if coalesce(v_count, 0) >= 5 then
      raise exception 'free_document_limit_reached' using errcode = 'P0001';
    end if;
  end if;

  return new;
end $fn$;

create or replace function public.bump_document_usage()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $fn$
begin
  if new.source_document_id is not null then
    return new;
  end if;

  insert into document_usage (business_id, period_month, document_count)
  values (new.business_id, date_trunc('month', new.issued_date)::date, 1)
  on conflict (business_id, period_month)
    do update set document_count = document_usage.document_count + 1, updated_at = now();
  return new;
end $fn$;

create or replace function public.convert_document(
  p_source_id uuid,
  p_target document_type,
  p_amount_paid_kobo bigint default 0,
  p_payment_method text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  src documents%rowtype;
  v_business uuid := current_business_id();
  v_new_id uuid;
  v_seq integer;
  v_number text;
  v_paid bigint;
  v_balance bigint;
  v_status text;
  v_amount bigint;
  v_key text;
  v_existing uuid;
begin
  if v_business is null then
    raise exception 'no_business_for_user' using errcode = 'P0003';
  end if;

  select * into src from documents where id = p_source_id and business_id = v_business;
  if not found then
    raise exception 'document_not_found' using errcode = 'P0010';
  end if;

  if p_target = 'quotation' then
    raise exception 'invalid_conversion_target' using errcode = 'P0011';
  end if;

  -- quotation -> invoice
  if p_target = 'invoice' then
    if src.document_type <> 'quotation' then
      raise exception 'only_quotations_convert_to_invoices' using errcode = 'P0012';
    end if;
    if src.converted_to_document_id is not null then
      raise exception 'already_converted:%', src.converted_to_document_id using errcode = 'P0013';
    end if;

    insert into document_number_sequences (business_id, document_type, issued_date, last_value)
    values (v_business, 'invoice', current_date, 1)
    on conflict (business_id, document_type, issued_date)
      do update set last_value = document_number_sequences.last_value + 1
    returning last_value into v_seq;
    v_number := 'INV-' || to_char(current_date, 'YYYYMMDD') || '-' || lpad(v_seq::text, 4, '0');

    insert into documents (
      business_id, created_by, document_type, document_number, issued_date, daily_sequence,
      customer_name, customer_phone, customer_email, customer_show_on_public, mode, show_quantity,
      quantity_label, status, subtotal_kobo, discount_kobo, tax_kobo, total_kobo,
      amount_paid_kobo, balance_remaining_kobo, due_date, terms, source_document_id
    ) values (
      v_business, auth.uid(), 'invoice', v_number, current_date, v_seq,
      src.customer_name, src.customer_phone, src.customer_email, src.customer_show_on_public,
      src.mode, src.show_quantity, src.quantity_label, 'draft', src.subtotal_kobo,
      src.discount_kobo, src.tax_kobo, src.total_kobo, 0, src.total_kobo,
      current_date + 14, src.terms, src.id
    ) returning id into v_new_id;

    insert into document_items (document_id, item_name, description, quantity, quantity_label, unit_price_kobo, rate_kobo, total_kobo, position)
    select v_new_id, item_name, description, quantity, quantity_label, unit_price_kobo, rate_kobo, total_kobo, position
    from document_items where document_id = src.id order by position;

    update documents set status = 'converted', converted_to_document_id = v_new_id where id = src.id;

    insert into document_conversions (source_document_id, destination_document_id, conversion_type, created_by, idempotency_key)
    values (src.id, v_new_id, 'quotation_to_invoice', auth.uid(), src.id::text || ':invoice');

    insert into audit_logs (business_id, actor_id, action, entity_type, entity_id, metadata)
    values (v_business, auth.uid(), 'document.converted', 'document', v_new_id,
            jsonb_build_object('from', src.document_number, 'to', v_number, 'type', 'quotation_to_invoice'));

    return jsonb_build_object('id', v_new_id, 'number', v_number, 'type', 'invoice');
  end if;

  -- invoice -> receipt
  if src.document_type <> 'invoice' then
    raise exception 'only_invoices_convert_to_receipts' using errcode = 'P0014';
  end if;
  if src.balance_remaining_kobo <= 0 then
    raise exception 'invoice_already_paid' using errcode = 'P0015';
  end if;

  v_amount := coalesce(nullif(p_amount_paid_kobo, 0), src.balance_remaining_kobo);
  if v_amount <= 0 then
    raise exception 'amount_must_be_positive' using errcode = 'P0016';
  end if;
  if v_amount > src.balance_remaining_kobo then
    raise exception 'amount_exceeds_balance' using errcode = 'P0017';
  end if;

  -- A repeat tap within two minutes is almost certainly the same payment.
  select id into v_existing
  from documents
  where business_id = v_business
    and source_document_id = src.id
    and document_type = 'receipt'
    and receipt_for_payment_kobo = v_amount
    and created_at > now() - interval '2 minutes'
  limit 1;
  if v_existing is not null then
    raise exception 'duplicate_payment:%', v_existing using errcode = 'P0018';
  end if;

  v_paid := src.amount_paid_kobo + v_amount;
  v_balance := src.total_kobo - v_paid;
  v_status := case when v_balance = 0 then 'paid' else 'balance_owed' end;
  v_key := src.id::text || ':receipt:' || v_paid::text;

  select destination_document_id into v_existing from document_conversions where idempotency_key = v_key;
  if v_existing is not null then
    raise exception 'duplicate_payment:%', v_existing using errcode = 'P0018';
  end if;

  insert into document_number_sequences (business_id, document_type, issued_date, last_value)
  values (v_business, 'receipt', current_date, 1)
  on conflict (business_id, document_type, issued_date)
    do update set last_value = document_number_sequences.last_value + 1
  returning last_value into v_seq;
  v_number := 'REC-' || to_char(current_date, 'YYYYMMDD') || '-' || lpad(v_seq::text, 4, '0');

  insert into documents (
    business_id, created_by, document_type, document_number, issued_date, daily_sequence,
    customer_name, customer_phone, customer_email, customer_show_on_public, mode, show_quantity,
    quantity_label, status, subtotal_kobo, discount_kobo, tax_kobo, total_kobo,
    amount_paid_kobo, balance_remaining_kobo, payment_method, source_document_id,
    receipt_for_payment_kobo
  ) values (
    v_business, auth.uid(), 'receipt', v_number, current_date, v_seq,
    src.customer_name, src.customer_phone, src.customer_email, src.customer_show_on_public,
    src.mode, src.show_quantity, src.quantity_label, v_status, src.subtotal_kobo,
    src.discount_kobo, src.tax_kobo, src.total_kobo, v_paid, v_balance,
    nullif(trim(coalesce(p_payment_method, '')), ''), src.id, v_amount
  ) returning id into v_new_id;

  insert into document_items (document_id, item_name, description, quantity, quantity_label, unit_price_kobo, rate_kobo, total_kobo, position)
  select v_new_id, item_name, description, quantity, quantity_label, unit_price_kobo, rate_kobo, total_kobo, position
  from document_items where document_id = src.id order by position;

  update documents
    set amount_paid_kobo = v_paid,
        balance_remaining_kobo = v_balance,
        status = case when v_balance = 0 then 'paid' else 'partially_paid' end
    where id = src.id;

  insert into document_conversions (source_document_id, destination_document_id, conversion_type, created_by, idempotency_key)
  values (src.id, v_new_id, 'invoice_to_receipt', auth.uid(), v_key);

  insert into audit_logs (business_id, actor_id, action, entity_type, entity_id, metadata)
  values (v_business, auth.uid(), 'payment.recorded', 'document', src.id,
          jsonb_build_object('receipt', v_number, 'amount_kobo', v_amount, 'balance_kobo', v_balance));

  return jsonb_build_object('id', v_new_id, 'number', v_number, 'type', 'receipt',
                            'paid_kobo', v_paid, 'balance_kobo', v_balance);
end $fn$;

revoke all on function convert_document(uuid, document_type, bigint, text) from public;
grant execute on function convert_document(uuid, document_type, bigint, text) to authenticated;

-- Status moves that are not payments. Payment status is owned by convert_document.
create or replace function set_document_status(p_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  src documents%rowtype;
begin
  select * into src from documents where id = p_id and business_id = current_business_id();
  if not found then
    raise exception 'document_not_found' using errcode = 'P0010';
  end if;

  if src.document_type = 'quotation' and p_status not in ('sent','accepted','declined','expired') then
    raise exception 'invalid_quotation_status' using errcode = 'P0019';
  end if;
  if src.document_type = 'invoice' and p_status not in ('sent','draft') then
    raise exception 'use_convert_to_receipt_for_payments' using errcode = 'P0020';
  end if;
  if src.document_type = 'receipt' then
    raise exception 'receipt_status_is_managed' using errcode = 'P0021';
  end if;

  update documents set status = p_status where id = p_id;
end $fn$;

revoke all on function set_document_status(uuid, text) from public;
grant execute on function set_document_status(uuid, text) to authenticated;
-- Single-row site settings: things only the Rela team may change, everyone may read.
create table if not exists public.site_settings (
  id boolean primary key default true check (id),
  logo_url text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id)
);

alter table public.site_settings enable row level security;

drop policy if exists site_settings_read on public.site_settings;
create policy site_settings_read on public.site_settings
  for select using (true);

-- No insert/update/delete policies: writes happen only via the service role
-- (admin server action), which bypasses RLS.
insert into public.site_settings (id) values (true)
on conflict (id) do nothing;
alter table public.documents
  add constraint documents_direct_receipt_fully_paid
  check (
    document_type <> 'receipt'
    or source_document_id is not null
    or balance_remaining_kobo = 0
  ) not valid;
-- 0005 — multi-currency documents + payment instructions.
-- Businesses pick a default currency and save reusable payment instructions
-- (Wise, bank wire, Payoneer…). Each document snapshots its currency and,
-- for invoices/quotations, the instructions that tell the customer how to pay.
alter table public.businesses
  add column if not exists default_currency text not null default 'NGN';

alter table public.businesses
  add column if not exists payment_instructions text;

alter table public.businesses
  add constraint businesses_default_currency_allowed
  check (default_currency in ('NGN', 'USD', 'GBP', 'EUR')) not valid;

alter table public.documents
  add column if not exists payment_instructions text;

comment on column public.documents.payment_instructions is
  'How to pay this document (bank wire, Wise, etc.). Snapshot from the business default at create; shown on the print sheet and public verify page.';

-- Expose the document's currency and (for unpaid document types) its payment
-- instructions on the public verify page. Whitelist projection only.
create or replace function public_document(p_token text)
returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'type', d.document_type,
    'number', d.document_number,
    'issued_date', d.issued_date,
    'status', d.status,
    'business', jsonb_build_object(
      'name', b.name,
      'logo_url', b.logo_url,
      'phone', b.phone,
      'email', b.email,
      'address', b.address
    ),
    'customer_name', case when d.customer_show_on_public then d.customer_name else null end,
    'mode', d.mode,
    'quantity_label', d.quantity_label,
    'currency', d.currency,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', i.item_name,
        'description', i.description,
        'quantity', i.quantity,
        'quantity_label', i.quantity_label,
        'unit_price_kobo', i.unit_price_kobo,
        'rate_kobo', i.rate_kobo,
        'total_kobo', i.total_kobo
      ) order by i.position)
      from document_items i where i.document_id = d.id
    ), '[]'::jsonb),
    'subtotal_kobo', d.subtotal_kobo,
    'discount_kobo', d.discount_kobo,
    'tax_kobo', d.tax_kobo,
    'total_kobo', d.total_kobo,
    'amount_paid_kobo', d.amount_paid_kobo,
    'balance_remaining_kobo', d.balance_remaining_kobo,
    'due_date', d.due_date,
    'valid_until', d.valid_until,
    'payment_instructions', case
      when d.document_type in ('invoice', 'quotation') then d.payment_instructions
      else null
    end,
    'verified_with', 'rela'
  )
  from documents d
  join businesses b on b.id = d.business_id
  where d.public_token = p_token
    and d.visibility = 'link'
    and d.status <> 'void';
$$;
-- 0006 — allow payments on invoices created without an optional due date.
-- Previously the first payment moved 'draft' to 'partially_paid' (or 'paid')
-- and unexpectedly violated the due-date check. Sending an invoice still
-- requires a due date; recording a real payment does not.
alter table public.documents
  drop constraint documents_due_date_required;

alter table public.documents
  add constraint documents_due_date_required
  check (
    document_type <> 'invoice'
    or due_date is not null
    or status in ('draft', 'partially_paid', 'paid')
  ) not valid;
-- 0007 — store currency/instructions in the same transaction as the document.
-- No best-effort follow-up PATCH: a $ invoice must never become a ₦ invoice.
-- Also records the existing delivery-fee schema/RPC behaviour for fresh installs.
alter table public.documents
  add column if not exists delivery_kobo bigint not null default 0 check (delivery_kobo >= 0);
alter table public.documents drop constraint documents_total_matches;
alter table public.documents add constraint documents_total_matches
  check (total_kobo = subtotal_kobo - discount_kobo + tax_kobo + delivery_kobo);
alter table public.documents add constraint documents_currency_allowed
  check (currency in ('NGN', 'USD', 'GBP', 'EUR')) not valid;

-- New name avoids the two legacy create_document overloads and leaves the
-- previous production build working during rollout. All money is minor units.
create or replace function public.create_document_in_currency(
  p_type document_type,
  p_customer_name text,
  p_customer_phone text default null,
  p_customer_email text default null,
  p_mode document_mode default 'product',
  p_show_quantity boolean default true,
  p_quantity_label quantity_label default 'qty',
  p_items jsonb default '[]'::jsonb,
  p_discount_kobo bigint default 0,
  p_tax_kobo bigint default 0,
  p_amount_paid_kobo bigint default 0,
  p_payment_method text default null,
  p_due_date date default null,
  p_valid_until date default null,
  p_terms text default null,
  p_payment_terms text default null,
  p_notes text default null,
  p_delivery_kobo bigint default 0,
  p_currency text default 'NGN',
  p_payment_instructions text default null
)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
  v_business uuid;
  v_seq integer;
  v_number text;
  v_id uuid;
  v_subtotal bigint := 0;
  v_line bigint;
  v_total bigint;
  v_balance bigint;
  v_status text;
  v_item jsonb;
  v_pos integer := 0;
  v_qty numeric(12,3);
  v_price bigint;
begin
  select id into v_business from businesses where owner_id = auth.uid();
  if v_business is null then
    raise exception 'no_business_for_user' using errcode = 'P0003';
  end if;
  if p_currency is null or p_currency not in ('NGN', 'USD', 'GBP', 'EUR') then
    raise exception 'unsupported_currency' using errcode = '22023';
  end if;
  if length(coalesce(p_payment_instructions, '')) > 500 then
    raise exception 'payment_instructions_too_long' using errcode = '22023';
  end if;
  if p_customer_name is null or length(trim(p_customer_name)) = 0 then
    raise exception 'customer_name_required' using errcode = 'P0004';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'items_required' using errcode = 'P0005';
  end if;

  -- Recompute all totals from integer minor units, never from the client total.
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce(nullif(v_item->>'quantity', '')::numeric, 1);
    v_price := coalesce(nullif(v_item->>'unit_price_kobo', '')::bigint,
                        nullif(v_item->>'rate_kobo', '')::bigint, 0);
    if v_qty <= 0 or v_price <= 0 then
      raise exception 'invalid_item_amount' using errcode = '22023';
    end if;
    v_line := round(v_qty * v_price)::bigint;
    v_subtotal := v_subtotal + v_line;
  end loop;
  if p_discount_kobo < 0 or p_tax_kobo < 0 or p_amount_paid_kobo < 0 or p_delivery_kobo < 0 then
    raise exception 'negative_amount' using errcode = 'P0007';
  end if;
  v_total := v_subtotal - p_discount_kobo + p_tax_kobo + p_delivery_kobo;
  if v_total < 0 then
    raise exception 'negative_total' using errcode = 'P0008';
  end if;
  if p_amount_paid_kobo > v_total then
    raise exception 'paid_exceeds_total' using errcode = 'P0009';
  end if;
  v_balance := v_total - p_amount_paid_kobo;
  if p_type = 'receipt' and (v_balance <> 0 or v_total <= 0) then
    raise exception 'receipt_requires_full_payment' using errcode = '22023';
  end if;
  v_status := case p_type
    when 'receipt' then 'paid'
    when 'invoice' then case
      when v_balance = 0 then 'paid'
      when p_amount_paid_kobo > 0 then 'partially_paid'
      else 'draft'
    end
    else 'draft'
  end;

  insert into document_number_sequences (business_id, document_type, issued_date, last_value)
  values (v_business, p_type, current_date, 1)
  on conflict (business_id, document_type, issued_date)
    do update set last_value = document_number_sequences.last_value + 1
  returning last_value into v_seq;
  v_number := case p_type when 'receipt' then 'REC' when 'invoice' then 'INV' else 'QUO' end
    || '-' || to_char(current_date, 'YYYYMMDD') || '-' || lpad(v_seq::text, 4, '0');

  insert into documents (
    business_id, created_by, document_type, document_number, issued_date, daily_sequence,
    customer_name, customer_phone, customer_email, mode, show_quantity, quantity_label,
    status, currency, payment_instructions, subtotal_kobo, discount_kobo, tax_kobo,
    delivery_kobo, total_kobo, amount_paid_kobo, balance_remaining_kobo,
    due_date, valid_until, terms, payment_terms, payment_method, internal_notes
  ) values (
    v_business, auth.uid(), p_type, v_number, current_date, v_seq,
    trim(p_customer_name), nullif(trim(coalesce(p_customer_phone, '')), ''),
    nullif(lower(trim(coalesce(p_customer_email, ''))), ''), p_mode, p_show_quantity, p_quantity_label,
    v_status, p_currency,
    case when p_type in ('invoice', 'quotation') then nullif(trim(p_payment_instructions), '') else null end,
    v_subtotal, p_discount_kobo, p_tax_kobo, p_delivery_kobo, v_total, p_amount_paid_kobo, v_balance,
    p_due_date, p_valid_until, p_terms, p_payment_terms, p_payment_method, p_notes
  ) returning id into v_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_pos := v_pos + 1;
    v_qty := coalesce(nullif(v_item->>'quantity', '')::numeric, 1);
    v_price := coalesce(nullif(v_item->>'unit_price_kobo', '')::bigint,
                        nullif(v_item->>'rate_kobo', '')::bigint, 0);
    insert into document_items (
      document_id, item_name, description, quantity, quantity_label,
      unit_price_kobo, rate_kobo, total_kobo, position
    ) values (
      v_id, trim(coalesce(v_item->>'name', 'Item')),
      nullif(trim(coalesce(v_item->>'description', '')), ''),
      v_qty, p_quantity_label, v_price, v_price, round(v_qty * v_price)::bigint, v_pos
    );
  end loop;
  insert into audit_logs (business_id, actor_id, action, entity_type, entity_id, metadata)
  values (v_business, auth.uid(), 'document.created', 'document', v_id,
          jsonb_build_object('type', p_type, 'number', v_number, 'currency', p_currency));
  return jsonb_build_object('id', v_id, 'number', v_number, 'total_kobo', v_total, 'status', v_status);
end $fn$;

revoke all on function public.create_document_in_currency(document_type, text, text, text, document_mode, boolean, quantity_label, jsonb, bigint, bigint, bigint, text, date, date, text, text, text, bigint, text, text) from public;
grant execute on function public.create_document_in_currency(document_type, text, text, text, document_mode, boolean, quantity_label, jsonb, bigint, bigint, bigint, text, date, date, text, text, text, bigint, text, text) to authenticated;

-- Conversions keep currency, delivery and invoice payment instructions inside
-- the same transaction as the balance update. No client follow-up is required.
create or replace function public.convert_document(
  p_source_id uuid,
  p_target document_type,
  p_amount_paid_kobo bigint default 0,
  p_payment_method text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  src documents%rowtype;
  v_business uuid := current_business_id();
  v_new_id uuid;
  v_seq integer;
  v_number text;
  v_paid bigint;
  v_balance bigint;
  v_status text;
  v_amount bigint;
  v_key text;
  v_existing uuid;
begin
  if v_business is null then
    raise exception 'no_business_for_user' using errcode = 'P0003';
  end if;

  select * into src from documents where id = p_source_id and business_id = v_business for update;
  if not found then
    raise exception 'document_not_found' using errcode = 'P0010';
  end if;

  if p_target = 'quotation' then
    raise exception 'invalid_conversion_target' using errcode = 'P0011';
  end if;

  -- quotation -> invoice
  if p_target = 'invoice' then
    if src.document_type <> 'quotation' then
      raise exception 'only_quotations_convert_to_invoices' using errcode = 'P0012';
    end if;
    if src.converted_to_document_id is not null then
      raise exception 'already_converted:%', src.converted_to_document_id using errcode = 'P0013';
    end if;

    insert into document_number_sequences (business_id, document_type, issued_date, last_value)
    values (v_business, 'invoice', current_date, 1)
    on conflict (business_id, document_type, issued_date)
      do update set last_value = document_number_sequences.last_value + 1
    returning last_value into v_seq;
    v_number := 'INV-' || to_char(current_date, 'YYYYMMDD') || '-' || lpad(v_seq::text, 4, '0');

    insert into documents (
      business_id, created_by, document_type, document_number, issued_date, daily_sequence,
      customer_name, customer_phone, customer_email, customer_show_on_public, mode, show_quantity,
      quantity_label, status, currency, payment_instructions, subtotal_kobo, discount_kobo, tax_kobo, delivery_kobo, total_kobo,
      amount_paid_kobo, balance_remaining_kobo, due_date, terms, source_document_id
    ) values (
      v_business, auth.uid(), 'invoice', v_number, current_date, v_seq,
      src.customer_name, src.customer_phone, src.customer_email, src.customer_show_on_public,
      src.mode, src.show_quantity, src.quantity_label, 'draft', src.currency, src.payment_instructions, src.subtotal_kobo,
      src.discount_kobo, src.tax_kobo, src.delivery_kobo, src.total_kobo, 0, src.total_kobo,
      current_date + 14, src.terms, src.id
    ) returning id into v_new_id;

    insert into document_items (document_id, item_name, description, quantity, quantity_label, unit_price_kobo, rate_kobo, total_kobo, position)
    select v_new_id, item_name, description, quantity, quantity_label, unit_price_kobo, rate_kobo, total_kobo, position
    from document_items where document_id = src.id order by position;

    update documents set status = 'converted', converted_to_document_id = v_new_id where id = src.id;

    insert into document_conversions (source_document_id, destination_document_id, conversion_type, created_by, idempotency_key)
    values (src.id, v_new_id, 'quotation_to_invoice', auth.uid(), src.id::text || ':invoice');

    insert into audit_logs (business_id, actor_id, action, entity_type, entity_id, metadata)
    values (v_business, auth.uid(), 'document.converted', 'document', v_new_id,
            jsonb_build_object('from', src.document_number, 'to', v_number, 'type', 'quotation_to_invoice'));

    return jsonb_build_object('id', v_new_id, 'number', v_number, 'type', 'invoice');
  end if;

  -- invoice -> receipt
  if src.document_type <> 'invoice' then
    raise exception 'only_invoices_convert_to_receipts' using errcode = 'P0014';
  end if;
  if src.balance_remaining_kobo <= 0 then
    raise exception 'invoice_already_paid' using errcode = 'P0015';
  end if;

  v_amount := coalesce(nullif(p_amount_paid_kobo, 0), src.balance_remaining_kobo);
  if v_amount <= 0 then
    raise exception 'amount_must_be_positive' using errcode = 'P0016';
  end if;
  if v_amount > src.balance_remaining_kobo then
    raise exception 'amount_exceeds_balance' using errcode = 'P0017';
  end if;

  -- A repeat tap within two minutes is almost certainly the same payment.
  select id into v_existing
  from documents
  where business_id = v_business
    and source_document_id = src.id
    and document_type = 'receipt'
    and receipt_for_payment_kobo = v_amount
    and created_at > now() - interval '2 minutes'
  limit 1;
  if v_existing is not null then
    raise exception 'duplicate_payment:%', v_existing using errcode = 'P0018';
  end if;

  v_paid := src.amount_paid_kobo + v_amount;
  v_balance := src.total_kobo - v_paid;
  v_status := case when v_balance = 0 then 'paid' else 'balance_owed' end;
  v_key := src.id::text || ':receipt:' || v_paid::text;

  select destination_document_id into v_existing from document_conversions where idempotency_key = v_key;
  if v_existing is not null then
    raise exception 'duplicate_payment:%', v_existing using errcode = 'P0018';
  end if;

  insert into document_number_sequences (business_id, document_type, issued_date, last_value)
  values (v_business, 'receipt', current_date, 1)
  on conflict (business_id, document_type, issued_date)
    do update set last_value = document_number_sequences.last_value + 1
  returning last_value into v_seq;
  v_number := 'REC-' || to_char(current_date, 'YYYYMMDD') || '-' || lpad(v_seq::text, 4, '0');

  insert into documents (
    business_id, created_by, document_type, document_number, issued_date, daily_sequence,
    customer_name, customer_phone, customer_email, customer_show_on_public, mode, show_quantity,
    quantity_label, status, currency, payment_instructions, subtotal_kobo, discount_kobo, tax_kobo, delivery_kobo, total_kobo,
    amount_paid_kobo, balance_remaining_kobo, payment_method, source_document_id,
    receipt_for_payment_kobo
  ) values (
    v_business, auth.uid(), 'receipt', v_number, current_date, v_seq,
    src.customer_name, src.customer_phone, src.customer_email, src.customer_show_on_public,
    src.mode, src.show_quantity, src.quantity_label, v_status, src.currency, null, src.subtotal_kobo,
    src.discount_kobo, src.tax_kobo, src.delivery_kobo, src.total_kobo, v_paid, v_balance,
    nullif(trim(coalesce(p_payment_method, '')), ''), src.id, v_amount
  ) returning id into v_new_id;

  insert into document_items (document_id, item_name, description, quantity, quantity_label, unit_price_kobo, rate_kobo, total_kobo, position)
  select v_new_id, item_name, description, quantity, quantity_label, unit_price_kobo, rate_kobo, total_kobo, position
  from document_items where document_id = src.id order by position;

  update documents
    set amount_paid_kobo = v_paid,
        balance_remaining_kobo = v_balance,
        status = case when v_balance = 0 then 'paid' else 'partially_paid' end
    where id = src.id;

  insert into document_conversions (source_document_id, destination_document_id, conversion_type, created_by, idempotency_key)
  values (src.id, v_new_id, 'invoice_to_receipt', auth.uid(), v_key);

  insert into audit_logs (business_id, actor_id, action, entity_type, entity_id, metadata)
  values (v_business, auth.uid(), 'payment.recorded', 'document', src.id,
          jsonb_build_object('receipt', v_number, 'amount_kobo', v_amount, 'balance_kobo', v_balance));

  return jsonb_build_object('id', v_new_id, 'number', v_number, 'type', 'receipt',
                            'paid_kobo', v_paid, 'balance_kobo', v_balance);
end $fn$;

revoke all on function convert_document(uuid, document_type, bigint, text) from public;
grant execute on function convert_document(uuid, document_type, bigint, text) to authenticated;


-- Public projection remains explicitly whitelisted; delivery is not lost.
create or replace function public_document(p_token text)
returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'type', d.document_type,
    'number', d.document_number,
    'issued_date', d.issued_date,
    'status', d.status,
    'business', jsonb_build_object(
      'name', b.name,
      'logo_url', b.logo_url,
      'phone', b.phone,
      'email', b.email,
      'address', b.address
    ),
    'customer_name', case when d.customer_show_on_public then d.customer_name else null end,
    'mode', d.mode,
    'quantity_label', d.quantity_label,
    'currency', d.currency,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', i.item_name,
        'description', i.description,
        'quantity', i.quantity,
        'quantity_label', i.quantity_label,
        'unit_price_kobo', i.unit_price_kobo,
        'rate_kobo', i.rate_kobo,
        'total_kobo', i.total_kobo
      ) order by i.position)
      from document_items i where i.document_id = d.id
    ), '[]'::jsonb),
    'subtotal_kobo', d.subtotal_kobo,
    'discount_kobo', d.discount_kobo,
    'tax_kobo', d.tax_kobo,
    'delivery_kobo', d.delivery_kobo,
    'total_kobo', d.total_kobo,
    'amount_paid_kobo', d.amount_paid_kobo,
    'balance_remaining_kobo', d.balance_remaining_kobo,
    'due_date', d.due_date,
    'valid_until', d.valid_until,
    'payment_instructions', case
      when d.document_type in ('invoice', 'quotation') then d.payment_instructions
      else null
    end,
    'verified_with', 'rela'
  )
  from documents d
  join businesses b on b.id = d.business_id
  where d.public_token = p_token
    and d.visibility = 'link'
    and d.status <> 'void';
$$;

revoke all on function public_document(text) from public;
grant execute on function public_document(text) to anon, authenticated;
-- 0008 — Security hardening
-- 1. Restrict next_document_number so it cannot be invoked directly by anon or authenticated users.
--    All document numbering is handled internally by create_document_in_currency and convert_document.
revoke all on function public.next_document_number(uuid, document_type, date) from public, anon, authenticated;
grant execute on function public.next_document_number(uuid, document_type, date) to service_role;

-- 2. Restrict direct table INSERT on documents.
--    All document creation must go through create_document_in_currency or convert_document.
--    This prevents bypassing quota, numbering, items, or receipt payment rules via direct REST inserts.
drop policy if exists documents_insert_own on public.documents;
revoke insert on public.documents from authenticated, anon;

-- 3. Hardened free quota enforcement trigger:
--    Only active, unexpired Starter subscriptions bypass the 5-document monthly limit.
--    Accounts with expired or inactive subscriptions correctly fall back to the free allowance.
create or replace function public.enforce_free_document_limit()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $fn$
declare
  v_plan plan_tier;
  v_sub_status subscription_state;
  v_sub_ends timestamptz;
  v_count integer;
begin
  if new.source_document_id is not null then
    return new;
  end if;

  select p.plan, p.subscription_status, p.subscription_ends_at
  into v_plan, v_sub_status, v_sub_ends
  from profiles p
  join businesses b on b.owner_id = p.id
  where b.id = new.business_id;

  -- Only active, unexpired Starter accounts bypass the free limit
  if not (v_plan = 'starter' and v_sub_status = 'active' and (v_sub_ends is null or v_sub_ends > now())) then
    select coalesce(document_count, 0) into v_count
    from document_usage
    where business_id = new.business_id
      and period_month = date_trunc('month', new.issued_date)::date;

    if coalesce(v_count, 0) >= 5 then
      raise exception 'free_document_limit_reached' using errcode = 'P0001';
    end if;
  end if;

  return new;
end $fn$;
-- 0009 — Storefront API keys and API receipts
-- Provides authenticated endpoints for approved storefronts to issue receipts,
-- generate verifiable documents, and download PDFs.

create table if not exists public.api_keys (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  key_prefix text not null,
  key_hash text not null unique,
  business_id uuid references public.businesses (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'revoked')),
  rate_limit_per_minute integer not null default 120,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists api_keys_hash_idx on public.api_keys (key_hash);
create index if not exists api_keys_business_idx on public.api_keys (business_id);

create table if not exists public.api_receipts (
  id text primary key,
  document_id uuid references public.documents (id) on delete set null,
  api_key_id uuid references public.api_keys (id) on delete set null,
  receipt_number text not null,
  order_number text,
  business_name text not null,
  business_address text,
  business_phone text,
  business_email text,
  customer_name text not null,
  customer_email text,
  customer_phone text,
  items jsonb not null default '[]'::jsonb,
  charges jsonb not null default '[]'::jsonb,
  discount numeric not null default 0,
  tax numeric not null default 0,
  total_amount numeric not null default 0,
  currency text not null default 'NGN',
  payment_method text,
  payment_reference text,
  payment_status text not null default 'paid',
  purchase_date timestamptz not null default now(),
  verification_url text not null,
  public_token text not null,
  download_token text not null,
  pdf_base64 text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists api_receipts_public_token_idx on public.api_receipts (public_token);
create index if not exists api_receipts_download_token_idx on public.api_receipts (download_token);
create index if not exists api_receipts_receipt_number_idx on public.api_receipts (receipt_number);
create index if not exists api_receipts_order_number_idx on public.api_receipts (order_number);

alter table public.api_keys enable row level security;
alter table public.api_receipts enable row level security;

grant all on public.api_keys to service_role;
grant all on public.api_receipts to service_role;
-- 0010 — RELA PARTNERS: Multi-agency platform, client onboarding, projects,
-- project API credentials, agency wallets, and atomic ₦100 receipt billing engine.

-- 1. Agencies
create table if not exists public.agencies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  slug text not null unique,
  email text not null,
  phone text,
  website text,
  logo_url text,
  status text not null default 'active' check (status in ('active', 'suspended', 'pending')),
  low_balance_threshold_kobo bigint not null default 500000, -- ₦5,000 threshold
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists agencies_slug_idx on public.agencies (slug);
create index if not exists agencies_status_idx on public.agencies (status);

-- 2. Agency Members (Multi-user agency teams)
create table if not exists public.agency_members (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'admin', 'developer', 'viewer')),
  created_at timestamptz not null default now(),
  unique (agency_id, user_id)
);

create index if not exists agency_members_user_idx on public.agency_members (user_id);
create index if not exists agency_members_agency_idx on public.agency_members (agency_id);

-- 3. Agency Wallets (Prepaid balance for ₦100 receipt generation)
create table if not exists public.wallets (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null unique references public.agencies (id) on delete cascade,
  balance_kobo bigint not null default 0 check (balance_kobo >= 0),
  currency text not null default 'NGN',
  total_funded_kobo bigint not null default 0,
  total_spent_kobo bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists wallets_agency_idx on public.wallets (agency_id);

-- 4. Relax businesses table constraints to support agency client onboarding
-- A client business may be created by an agency before the client owner creates their own personal user account.
alter table public.businesses alter column owner_id drop not null;
alter table public.businesses drop constraint if exists businesses_owner_id_key;
create index if not exists businesses_owner_id_idx on public.businesses (owner_id);

-- 5. Agency - Business Relationships (Decoupled client management)
create table if not exists public.agency_business_relationships (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'suspended', 'transferred', 'archived')),
  spending_limit_kobo bigint, -- null = unlimited (uses agency wallet balance)
  spent_kobo bigint not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (agency_id, business_id)
);

create index if not exists agency_biz_rel_agency_idx on public.agency_business_relationships (agency_id);
create index if not exists agency_biz_rel_business_idx on public.agency_business_relationships (business_id);

-- 6. Website Projects (Websites / stores under a business managed by an agency)
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  website_url text,
  environment text not null default 'production' check (environment in ('sandbox', 'production')),
  status text not null default 'active' check (status in ('active', 'inactive', 'revoked')),
  receipts_count integer not null default 0,
  last_receipt_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists projects_agency_idx on public.projects (agency_id);
create index if not exists projects_business_idx on public.projects (business_id);
create index if not exists projects_status_idx on public.projects (status);

-- 7. Extend API keys for project-specific credentials
alter table public.api_keys add column if not exists project_id uuid references public.projects (id) on delete cascade;
alter table public.api_keys add column if not exists agency_id uuid references public.agencies (id) on delete cascade;
alter table public.api_keys add column if not exists environment text not null default 'production' check (environment in ('sandbox', 'production'));
alter table public.api_keys add column if not exists key_hint text;

create index if not exists api_keys_project_idx on public.api_keys (project_id);
create index if not exists api_keys_agency_idx on public.api_keys (agency_id);

-- 8. Wallet Transactions Ledger
create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  wallet_id uuid not null references public.wallets (id) on delete cascade,
  agency_id uuid not null references public.agencies (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  business_id uuid references public.businesses (id) on delete set null,
  type text not null check (type in ('deposit', 'receipt_deduction', 'refund', 'adjustment')),
  amount_kobo bigint not null, -- positive for deposit, negative for deduction
  balance_after_kobo bigint not null,
  currency text not null default 'NGN',
  reference text not null unique,
  idempotency_key text unique,
  status text not null default 'success' check (status in ('pending', 'success', 'failed')),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists wallet_tx_agency_idx on public.wallet_transactions (agency_id, created_at desc);
create index if not exists wallet_tx_project_idx on public.wallet_transactions (project_id);
create index if not exists wallet_tx_reference_idx on public.wallet_transactions (reference);

-- 9. Extend API Receipts with agency and project links
alter table public.api_receipts add column if not exists agency_id uuid references public.agencies (id) on delete set null;
alter table public.api_receipts add column if not exists project_id uuid references public.projects (id) on delete set null;

create index if not exists api_receipts_agency_idx on public.api_receipts (agency_id);
create index if not exists api_receipts_project_idx on public.api_receipts (project_id);

-- 10. API Request & Audit Logs
create table if not exists public.api_request_logs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects (id) on delete set null,
  agency_id uuid references public.agencies (id) on delete set null,
  business_id uuid references public.businesses (id) on delete set null,
  api_key_id uuid references public.api_keys (id) on delete set null,
  endpoint text not null,
  method text not null,
  status_code integer not null,
  duration_ms integer not null,
  ip_address text,
  user_agent text,
  request_payload jsonb,
  response_summary jsonb,
  error_message text,
  created_at timestamptz not null default now()
);

create index if not exists api_request_logs_project_idx on public.api_request_logs (project_id, created_at desc);
create index if not exists api_request_logs_agency_idx on public.api_request_logs (agency_id, created_at desc);

-- 11. Atomic Function: Debit Agency Wallet for Receipt (₦100 = 10,000 kobo)
create or replace function public.debit_agency_wallet_for_receipt(
  p_agency_id uuid,
  p_project_id uuid,
  p_business_id uuid,
  p_amount_kobo bigint default 10000,
  p_reference text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_wallet public.wallets%rowtype;
  v_rel public.agency_business_relationships%rowtype;
  v_existing_tx public.wallet_transactions%rowtype;
  v_new_balance bigint;
begin
  -- 1. Idempotency Check: Return existing success if already deducted
  if p_idempotency_key is not null then
    select * into v_existing_tx
    from public.wallet_transactions
    where idempotency_key = p_idempotency_key
    limit 1;

    if found then
      return jsonb_build_object(
        'success', true,
        'already_processed', true,
        'transaction_id', v_existing_tx.id,
        'balance_kobo', v_existing_tx.balance_after_kobo
      );
    end if;
  end if;

  -- 2. Lock Agency Wallet row
  select * into v_wallet
  from public.wallets
  where agency_id = p_agency_id
  for update;

  if not found then
    return jsonb_build_object(
      'success', false,
      'error', 'wallet_not_found',
      'message', 'Agency wallet does not exist.'
    );
  end if;

  -- 3. Verify Wallet Balance
  if v_wallet.balance_kobo < p_amount_kobo then
    return jsonb_build_object(
      'success', false,
      'error', 'insufficient_funds',
      'message', 'Agency wallet balance is insufficient. Please top up your wallet.',
      'balance_kobo', v_wallet.balance_kobo,
      'required_kobo', p_amount_kobo
    );
  end if;

  -- 4. Check Client Spending Limit
  if p_business_id is not null then
    select * into v_rel
    from public.agency_business_relationships
    where agency_id = p_agency_id and business_id = p_business_id
    for update;

    if found and v_rel.spending_limit_kobo is not null then
      if (v_rel.spent_kobo + p_amount_kobo) > v_rel.spending_limit_kobo then
        return jsonb_build_object(
          'success', false,
          'error', 'client_spending_limit_exceeded',
          'message', 'Client spending limit exceeded for this business.',
          'spent_kobo', v_rel.spent_kobo,
          'limit_kobo', v_rel.spending_limit_kobo
        );
      end if;
    end if;
  end if;

  -- 5. Deduct Balance Atomically
  v_new_balance := v_wallet.balance_kobo - p_amount_kobo;

  update public.wallets
  set balance_kobo = v_new_balance,
      total_spent_kobo = total_spent_kobo + p_amount_kobo,
      updated_at = now()
  where id = v_wallet.id;

  if v_rel.id is not null then
    update public.agency_business_relationships
    set spent_kobo = spent_kobo + p_amount_kobo,
        updated_at = now()
    where id = v_rel.id;
  end if;

  -- 6. Insert Transaction Record
  insert into public.wallet_transactions (
    wallet_id,
    agency_id,
    project_id,
    business_id,
    type,
    amount_kobo,
    balance_after_kobo,
    currency,
    reference,
    idempotency_key,
    status,
    metadata
  ) values (
    v_wallet.id,
    p_agency_id,
    p_project_id,
    p_business_id,
    'receipt_deduction',
    -p_amount_kobo,
    v_new_balance,
    'NGN',
    coalesce(p_reference, 'REC-DED-' || gen_random_uuid()::text),
    p_idempotency_key,
    'success',
    jsonb_build_object('project_id', p_project_id, 'business_id', p_business_id)
  );

  -- 7. Increment Project Receipt Counter
  if p_project_id is not null then
    update public.projects
    set receipts_count = receipts_count + 1,
        last_receipt_at = now(),
        updated_at = now()
    where id = p_project_id;
  end if;

  return jsonb_build_object(
    'success', true,
    'already_processed', false,
    'balance_kobo', v_new_balance,
    'deducted_kobo', p_amount_kobo
  );
end;
$$;

-- 12. Atomic Function: Credit Agency Wallet (e.g. from Paystack checkout)
create or replace function public.credit_agency_wallet(
  p_agency_id uuid,
  p_amount_kobo bigint,
  p_reference text,
  p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_wallet public.wallets%rowtype;
  v_new_balance bigint;
  v_existing_tx public.wallet_transactions%rowtype;
begin
  -- Idempotency check on deposit reference (Paystack transaction reference)
  select * into v_existing_tx
  from public.wallet_transactions
  where reference = p_reference and type = 'deposit'
  limit 1;

  if found then
    return jsonb_build_object(
      'success', true,
      'already_credited', true,
      'balance_kobo', v_existing_tx.balance_after_kobo
    );
  end if;

  -- Lock or create wallet
  select * into v_wallet
  from public.wallets
  where agency_id = p_agency_id
  for update;

  if not found then
    insert into public.wallets (agency_id, balance_kobo, total_funded_kobo)
    values (p_agency_id, p_amount_kobo, p_amount_kobo)
    returning * into v_wallet;
    v_new_balance := p_amount_kobo;
  else
    v_new_balance := v_wallet.balance_kobo + p_amount_kobo;
    update public.wallets
    set balance_kobo = v_new_balance,
        total_funded_kobo = total_funded_kobo + p_amount_kobo,
        updated_at = now()
    where id = v_wallet.id;
  end if;

  -- Record in ledger
  insert into public.wallet_transactions (
    wallet_id,
    agency_id,
    type,
    amount_kobo,
    balance_after_kobo,
    currency,
    reference,
    status,
    metadata
  ) values (
    v_wallet.id,
    p_agency_id,
    'deposit',
    p_amount_kobo,
    v_new_balance,
    'NGN',
    p_reference,
    'success',
    p_metadata
  );

  return jsonb_build_object(
    'success', true,
    'balance_kobo', v_new_balance,
    'credited_kobo', p_amount_kobo
  );
end;
$$;

-- RLS & Grants
alter table public.agencies enable row level security;
alter table public.agency_members enable row level security;
alter table public.wallets enable row level security;
alter table public.agency_business_relationships enable row level security;
alter table public.projects enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.api_request_logs enable row level security;

grant all on public.agencies to service_role;
grant all on public.agency_members to service_role;
grant all on public.wallets to service_role;
grant all on public.agency_business_relationships to service_role;
grant all on public.projects to service_role;
grant all on public.wallet_transactions to service_role;
grant all on public.api_request_logs to service_role;
