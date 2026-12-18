-- Panel de superadministrador: ver las reseñas de cada negocio y las solicitudes de reseña enviadas.
-- Solo lectura. De las solicitudes no se expone el token (con él se podría enviar una reseña).

drop policy if exists order_reviews_superadmin_select on public.order_reviews;
create policy order_reviews_superadmin_select on public.order_reviews
  for select to authenticated
  using (public.is_super_admin());

grant select (id, order_id, organization_id, status, scheduled_for, attempts, sent_at, completed_at, skip_reason, last_error, created_at)
  on public.order_review_requests to authenticated;

drop policy if exists order_review_requests_superadmin_select on public.order_review_requests;
create policy order_review_requests_superadmin_select on public.order_review_requests
  for select to authenticated
  using (public.is_super_admin());
