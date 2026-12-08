-- Guarda la configuración de reseñas y recalcula las solicitudes pendientes del negocio.
create or replace function public.update_review_settings(p_enabled boolean, p_delay_minutes integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org uuid;
  v_role text;
  v_minutes integer := least(1440, greatest(5, coalesce(p_delay_minutes, 60)));
begin
  select s.organization_id, s.role::text into v_org, v_role
    from public.staff s
    where s.id = auth.uid() and s.is_active is not false;

  if v_org is null or v_role not in ('owner', 'admin') then
    raise exception 'No autorizado.' using errcode = '42501';
  end if;

  update public.organizations
    set review_request_enabled = coalesce(p_enabled, false),
        review_request_delay_minutes = v_minutes
    where id = v_org;

  -- Las solicitudes pendientes se miden desde que se creó cada pedido.
  update public.order_review_requests
    set scheduled_for = greatest(created_at + make_interval(mins => v_minutes), now())
    where organization_id = v_org and status = 'scheduled';
end;
$$;

revoke all on function public.update_review_settings(boolean, integer) from public, anon;
grant execute on function public.update_review_settings(boolean, integer) to authenticated;
