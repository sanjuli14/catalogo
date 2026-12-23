-- Con la zona horaria en null, la comparación de fechas daba null y el límite de un sello al
-- día no se aplicaba. Ahora cuenta como UTC. (create or replace conserva los permisos.)
create or replace function public.loyalty_stamp(target_card uuid, time_zone text default 'UTC')
returns public.loyalty_cards
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  card public.loyalty_cards := public.loyalty_lock_card(target_card);
  zone text := coalesce(time_zone, 'UTC');
begin
  if card.stamps >= public.loyalty_required(card.business_id) then
    raise exception 'La tarjeta ya está llena' using errcode = 'LY003';
  end if;
  if exists (
    select 1 from public.loyalty_transactions t
    where t.card_id = card.id
      and t.kind = 'stamp'
      and (t.created_at at time zone zone)::date = (now() at time zone zone)::date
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
