-- Cambiar el enlace privado de una tarjeta de fidelidad: el anterior (y su QR) deja de
-- funcionar y el cliente conserva sus sellos y su historial.
create or replace function public.loyalty_renew_link(target_card uuid)
returns public.loyalty_cards
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  card public.loyalty_cards := public.loyalty_lock_card(target_card);
begin
  update public.loyalty_cards set token = gen_random_uuid()
  where id = card.id returning * into card;
  return card;
end;
$$;

revoke execute on function public.loyalty_renew_link(uuid) from public, anon;
grant execute on function public.loyalty_renew_link(uuid) to authenticated;
