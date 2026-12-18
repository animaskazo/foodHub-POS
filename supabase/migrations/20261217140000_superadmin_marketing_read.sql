-- Panel de superadministrador: ver las campañas de email marketing de cada negocio y sus envíos.
-- Solo lectura: las políticas son aditivas (OR) y no permiten crear, editar, enviar ni borrar.

drop policy if exists marketing_campaigns_superadmin_select on public.marketing_campaigns;
create policy marketing_campaigns_superadmin_select on public.marketing_campaigns
  for select to authenticated
  using (public.is_super_admin());

drop policy if exists marketing_recipients_superadmin_select on public.marketing_campaign_recipients;
create policy marketing_recipients_superadmin_select on public.marketing_campaign_recipients
  for select to authenticated
  using (public.is_super_admin());
