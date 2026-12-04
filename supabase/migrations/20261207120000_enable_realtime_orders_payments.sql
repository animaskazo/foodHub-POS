-- Habilita Supabase Realtime para pedidos y pagos.
-- El dashboard, la cocina y el contador de pedidos escuchan cambios de estas
-- tablas; sin estar en la publicación, Realtime nunca envía eventos y la
-- pantalla solo se actualizaba por polling.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'payments'
  ) then
    alter publication supabase_realtime add table public.payments;
  end if;
end $$;
