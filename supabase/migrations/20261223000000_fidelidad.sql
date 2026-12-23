-- Paso 10: tarjeta de fidelidad.
-- El dueño registra a sus clientes (nombre y WhatsApp) y suma un sello por compra. Al llenar
-- la tarjeta el cliente gana un premio. El cliente no tiene cuenta: ve su tarjeta con un enlace
-- privado (/tarjeta/{token}). Los sellos solo cambian con las funciones de abajo, y cada
-- cambio queda en el historial.

-- /tarjeta es una página de la app: ningún negocio puede usarla como dirección.
alter table public.businesses
  drop constraint if exists businesses_slug_reserved,
  add constraint businesses_slug_reserved check (
    slug not in (
      'login', 'admin', 'superadmin', 'api', 'assets', 'registro', 'recuperar',
      'definir-contrasena', 'tarjeta'
    )
  );

create or replace function public.slug_available(candidate text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select candidate ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    and length(candidate) between 3 and 50
    and candidate not in (
      'login', 'admin', 'superadmin', 'api', 'assets', 'registro', 'recuperar',
      'definir-contrasena', 'tarjeta'
    )
    and not exists (select 1 from public.businesses where slug = candidate);
$$;

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------
create type public.loyalty_kind as enum ('stamp', 'redeem', 'reversal', 'adjust');

-- Una por negocio. Viene apagada: la activa el dueño.
create table public.loyalty_programs (
  business_id uuid primary key references public.businesses (id) on delete cascade,
  is_active boolean not null default false,
  stamps_required integer not null default 8 check (stamps_required between 2 and 30),
  reward text not null check (length(trim(reward)) between 1 and 80),
  updated_at timestamptz not null default now()
);

create table public.loyalty_cards (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  -- Con código de país y solo números, como lo pide wa.me.
  phone text not null check (phone ~ '^[0-9]{7,15}$'),
  -- Enlace privado del cliente. Quien lo tiene puede ver la tarjeta, no cambiarla.
  token uuid not null unique default gen_random_uuid(),
  -- Copia del saldo: lo mantienen las funciones, junto con el historial.
  stamps integer not null default 0 check (stamps >= 0),
  last_stamp_at timestamptz,
  created_at timestamptz not null default now(),
  constraint loyalty_cards_phone_unique unique (business_id, phone)
);

-- Historial: solo se agregan filas, nunca se editan.
create table public.loyalty_transactions (
  id bigint generated always as identity primary key,
  card_id uuid not null references public.loyalty_cards (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  kind public.loyalty_kind not null,
  amount integer not null,
  note text,
  -- En un 'reversal', el movimiento que anula. Único: nada se anula dos veces.
  reverses_id bigint unique references public.loyalty_transactions (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((kind = 'reversal') = (reverses_id is not null))
);

create index on public.loyalty_transactions (card_id, id desc);
create index on public.loyalty_transactions (business_id, kind);

create trigger loyalty_programs_updated_at
  before update on public.loyalty_programs
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Permisos y RLS
-- ---------------------------------------------------------------------------
alter table public.loyalty_programs enable row level security;
alter table public.loyalty_cards enable row level security;
alter table public.loyalty_transactions enable row level security;

revoke all on public.loyalty_programs, public.loyalty_cards, public.loyalty_transactions
  from anon, authenticated;
grant select on public.loyalty_programs to anon, authenticated;
grant insert, update on public.loyalty_programs to authenticated;
-- Por columnas: el saldo, el token y la fecha del último sello no se escriben desde la API.
grant select, delete on public.loyalty_cards to authenticated;
grant insert (business_id, name, phone), update (name, phone)
  on public.loyalty_cards to authenticated;
grant select on public.loyalty_transactions to authenticated;

create policy "loyalty_programs: lectura"
  on public.loyalty_programs for select to anon, authenticated
  using (
    (is_active and public.is_business_active(business_id))
    or business_id = (select public.my_business_id())
    or (select public.is_superadmin())
  );

create policy "loyalty_programs: alta dueño o superadmin"
  on public.loyalty_programs for insert to authenticated
  with check (business_id = (select public.my_business_id()) or (select public.is_superadmin()));

create policy "loyalty_programs: edición dueño o superadmin"
  on public.loyalty_programs for update to authenticated
  using (business_id = (select public.my_business_id()) or (select public.is_superadmin()))
  with check (business_id = (select public.my_business_id()) or (select public.is_superadmin()));

create policy "loyalty_cards: gestión dueño o superadmin"
  on public.loyalty_cards for all to authenticated
  using (business_id = (select public.my_business_id()) or (select public.is_superadmin()))
  with check (business_id = (select public.my_business_id()) or (select public.is_superadmin()));

create policy "loyalty_transactions: lectura dueño o superadmin"
  on public.loyalty_transactions for select to authenticated
  using (business_id = (select public.my_business_id()) or (select public.is_superadmin()));

-- ---------------------------------------------------------------------------
-- Movimientos. Códigos de error (con su mensaje en la app):
--   LY001 tarjeta apagada · LY002 ya tiene sello hoy · LY003 tarjeta llena
--   LY004 tarjeta sin llenar · LY005 nada que deshacer · LY006 ajuste no válido
-- ---------------------------------------------------------------------------

-- Comprueba el permiso y bloquea la fila, para que dos toques seguidos no se pisen.
create or replace function public.loyalty_lock_card(target_card uuid)
returns public.loyalty_cards
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  card public.loyalty_cards;
begin
  select * into card from public.loyalty_cards where id = target_card for update;
  if card.id is null
    or (card.business_id is distinct from public.my_business_id() and not public.is_superadmin())
  then
    raise exception 'No tienes permiso sobre esta tarjeta' using errcode = '42501';
  end if;
  return card;
end;
$$;

create or replace function public.loyalty_required(target_business uuid)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  required integer;
begin
  select stamps_required into required
  from public.loyalty_programs where business_id = target_business and is_active;
  if required is null then
    raise exception 'La tarjeta de fidelidad está apagada' using errcode = 'LY001';
  end if;
  return required;
end;
$$;

-- +1 sello. Como mucho uno por cliente y día (en la hora local de quien lo suma).
create or replace function public.loyalty_stamp(target_card uuid, time_zone text default 'UTC')
returns public.loyalty_cards
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  card public.loyalty_cards := public.loyalty_lock_card(target_card);
begin
  if card.stamps >= public.loyalty_required(card.business_id) then
    raise exception 'La tarjeta ya está llena' using errcode = 'LY003';
  end if;
  if exists (
    select 1 from public.loyalty_transactions t
    where t.card_id = card.id
      and t.kind = 'stamp'
      and (t.created_at at time zone time_zone)::date = (now() at time zone time_zone)::date
      and not exists (select 1 from public.loyalty_transactions r where r.reverses_id = t.id)
  ) then
    raise exception 'Este cliente ya tiene un sello hoy' using errcode = 'LY002';
  end if;

  insert into public.loyalty_transactions (card_id, business_id, kind, amount, created_by)
  values (card.id, card.business_id, 'stamp', 1, (select auth.uid()));
  update public.loyalty_cards set stamps = stamps + 1, last_stamp_at = now()
  where id = card.id returning * into card;
  return card;
end;
$$;

-- Entrega el premio: la tarjeta vuelve a 0.
create or replace function public.loyalty_redeem(target_card uuid)
returns public.loyalty_cards
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  card public.loyalty_cards := public.loyalty_lock_card(target_card);
begin
  if card.stamps < public.loyalty_required(card.business_id) then
    raise exception 'La tarjeta todavía no está llena' using errcode = 'LY004';
  end if;

  insert into public.loyalty_transactions (card_id, business_id, kind, amount, created_by)
  values (card.id, card.business_id, 'redeem', -card.stamps, (select auth.uid()));
  update public.loyalty_cards set stamps = 0 where id = card.id returning * into card;
  return card;
end;
$$;

-- Deshace el último movimiento, si es un sello o un premio.
create or replace function public.loyalty_undo(target_card uuid)
returns public.loyalty_cards
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  card public.loyalty_cards := public.loyalty_lock_card(target_card);
  last_move public.loyalty_transactions;
begin
  select t.* into last_move from public.loyalty_transactions t
  where t.card_id = card.id
    and t.kind <> 'reversal'
    and not exists (select 1 from public.loyalty_transactions r where r.reverses_id = t.id)
  order by t.id desc limit 1;
  -- Un ajuste no se deshace: se corrige con otro ajuste, que también lleva su motivo.
  if last_move.id is null or last_move.kind = 'adjust' then
    raise exception 'No hay nada que deshacer' using errcode = 'LY005';
  end if;

  insert into public.loyalty_transactions
    (card_id, business_id, kind, amount, reverses_id, created_by)
  values (
    card.id, card.business_id, 'reversal', -last_move.amount, last_move.id, (select auth.uid())
  );
  update public.loyalty_cards
  set
    stamps = stamps - last_move.amount,
    last_stamp_at = (
      select max(t.created_at) from public.loyalty_transactions t
      where t.card_id = card.id
        and t.kind = 'stamp'
        and not exists (select 1 from public.loyalty_transactions r where r.reverses_id = t.id)
    )
  where id = card.id returning * into card;
  return card;
end;
$$;

-- Corrección a mano, con motivo: sin bajar de 0 ni pasar de la tarjeta llena.
create or replace function public.loyalty_adjust(target_card uuid, change integer, reason text)
returns public.loyalty_cards
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  card public.loyalty_cards := public.loyalty_lock_card(target_card);
  required integer := public.loyalty_required(card.business_id);
begin
  if coalesce(change, 0) = 0
    or length(trim(coalesce(reason, ''))) not between 1 and 200
    or card.stamps + change < 0
    or (change > 0 and card.stamps + change > required)
  then
    raise exception 'El ajuste no es válido' using errcode = 'LY006';
  end if;

  insert into public.loyalty_transactions (card_id, business_id, kind, amount, note, created_by)
  values (card.id, card.business_id, 'adjust', change, trim(reason), (select auth.uid()));
  update public.loyalty_cards set stamps = stamps + change where id = card.id returning * into card;
  return card;
end;
$$;

-- Lo que ve el cliente con su enlace. Sin teléfono ni motivos de los ajustes.
-- null si el enlace no existe, la tarjeta está apagada o el negocio no es público.
create or replace function public.loyalty_card_by_token(card_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'business_id', b.id,
    'name', c.name,
    'stamps', c.stamps,
    'stamps_required', p.stamps_required,
    'reward', p.reward,
    'business', jsonb_build_object(
      'slug', b.slug, 'name', b.name, 'logo_path', b.logo_path, 'primary_color', b.primary_color
    ),
    'history', coalesce((
      select jsonb_agg(
        jsonb_build_object('kind', h.kind, 'amount', h.amount, 'created_at', h.created_at)
        order by h.id desc
      )
      from (
        select * from public.loyalty_transactions t
        where t.card_id = c.id order by t.id desc limit 10
      ) h
    ), '[]'::jsonb)
  )
  from public.loyalty_cards c
  join public.businesses b on b.id = c.business_id and b.status = 'active'
  join public.loyalty_programs p on p.business_id = b.id and p.is_active
  where c.token = card_token;
$$;

revoke execute on function
  public.loyalty_lock_card(uuid), public.loyalty_required(uuid)
  from public, anon, authenticated;
revoke execute on function
  public.loyalty_stamp(uuid, text), public.loyalty_redeem(uuid), public.loyalty_undo(uuid),
  public.loyalty_adjust(uuid, integer, text)
  from public, anon;
grant execute on function
  public.loyalty_stamp(uuid, text), public.loyalty_redeem(uuid), public.loyalty_undo(uuid),
  public.loyalty_adjust(uuid, integer, text)
  to authenticated;
revoke execute on function public.loyalty_card_by_token(uuid) from public;
grant execute on function public.loyalty_card_by_token(uuid) to anon, authenticated;
