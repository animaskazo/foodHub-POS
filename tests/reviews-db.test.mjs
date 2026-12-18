import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const orgA = '00000000-0000-4000-8000-000000000001';
const orgB = '00000000-0000-4000-8000-000000000002';
const owner = '00000000-0000-4000-8000-000000000011';
const superadmin = '00000000-0000-4000-8000-000000000014';
const read = (name) => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8');

async function setup(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema public, auth to authenticated, anon;
    grant execute on function auth.uid() to authenticated, anon;
    create table public.organizations (id uuid primary key, name text);
    create table public.orders (id uuid primary key default gen_random_uuid(), organization_id uuid references public.organizations, status text);
    create table public.staff (id uuid primary key, organization_id uuid, role text, is_active boolean default true);
    create table public.super_admins (user_id uuid primary key);
    grant select on public.super_admins, public.staff to authenticated;
    create function public.is_super_admin() returns boolean language sql stable as $$
      select exists (select 1 from public.super_admins where user_id = auth.uid())
    $$;
  `);
  await db.exec(await read('20261209120000_order_reviews.sql'));
  await db.exec(await read('20261218120000_superadmin_reviews_read.sql'));
  await db.query("insert into organizations values ($1, 'Sushi'), ($2, 'Otra')", [orgA, orgB]);
  await db.query("insert into staff values ($1, $2, 'owner')", [owner, orgA]);
  await db.query('insert into super_admins values ($1)', [superadmin]);
  for (const org of [orgA, orgB]) {
    const { rows: [order] } = await db.query('insert into orders (organization_id) values ($1) returning id', [org]);
    // El disparador del pedido ya creó la solicitud.
    const { rows: [request] } = await db.query(
      "update order_review_requests set status = 'completed', completed_at = now() where order_id = $1 returning id", [order.id]);
    await db.query('insert into order_reviews (order_id, organization_id, review_request_id, rating, comment) values ($1, $2, $3, 5, $4)', [order.id, org, request.id, 'Rico']);
  }
  const as = async (role, id = '') => {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    if (role) await db.exec(`set role ${role}`);
  };
  return { db, as };
}

test('el superadministrador ve reseñas y solicitudes de todos los negocios, sin el token ni poder cambiarlas', async (t) => {
  const { db, as } = await setup(t);
  await as('authenticated', superadmin);
  assert.equal((await db.query('select * from order_reviews')).rows.length, 2);
  const { rows } = await db.query('select id, status, scheduled_for, sent_at, completed_at, skip_reason, last_error, attempts from order_review_requests');
  assert.equal(rows.length, 2);
  await assert.rejects(db.query('select token from order_review_requests'), /permission denied/);
  await assert.rejects(db.query("update order_review_requests set status = 'sent'"), /permission denied/);
  await assert.rejects(db.query('delete from order_reviews'), /permission denied/);
});

test('un dueño ve solo sus reseñas y ninguna solicitud; anon nada', async (t) => {
  const { db, as } = await setup(t);
  await as('authenticated', owner);
  assert.equal((await db.query('select * from order_reviews')).rows.length, 1);
  assert.equal((await db.query('select id from order_review_requests')).rows.length, 0);
  await as('anon');
  await assert.rejects(db.query('select * from order_reviews'), /permission denied/);
  await assert.rejects(db.query('select id from order_review_requests'), /permission denied/);
});
