import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const orgA = '00000000-0000-4000-8000-000000000001';
const orgB = '00000000-0000-4000-8000-000000000002';
const cashier = '00000000-0000-4000-8000-000000000011';
const ownerB = '00000000-0000-4000-8000-000000000012';
const superadmin = '00000000-0000-4000-8000-000000000014';
const read = (name) => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8');

async function setup(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema storage;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table auth.users (id uuid primary key);
    grant usage on schema public, auth, storage to authenticated, anon;
    grant execute on function auth.uid() to authenticated, anon;
    create table public.organizations (id uuid primary key, name text);
    create table public.staff (id uuid primary key, organization_id uuid, role text, full_name text, is_active boolean default true);
    create table public.super_admins (user_id uuid primary key);
    grant select on public.super_admins to authenticated;
    create function public.is_super_admin() returns boolean language sql stable as $$
      select exists (select 1 from public.super_admins where user_id = auth.uid())
    $$;
    create table storage.buckets (id text primary key, name text, public boolean);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant select, insert on storage.objects to authenticated;
    create function storage.foldername(name text) returns text[] language sql immutable as $$
      select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
    $$;
    create table public.app_feedback (id uuid primary key default gen_random_uuid(), organization_id uuid, created_by uuid, description text not null, image_url text, created_at timestamptz default now());
  `);
  await db.query("insert into organizations values ($1, 'Sushi'), ($2, 'Otra')", [orgA, orgB]);
  await db.query('insert into auth.users values ($1), ($2), ($3)', [cashier, ownerB, superadmin]);
  await db.query("insert into staff values ($1, $2, 'cashier', 'María Ruiz'), ($3, $4, 'owner', 'Pedro León')", [cashier, orgA, ownerB, orgB]);
  await db.query('insert into super_admins values ($1)', [superadmin]);
  await db.query("insert into app_feedback (organization_id, created_by, description, image_url, created_at) values ($1, $2, 'No imprime la comanda', 'https://x/img.png', '2026-07-20 16:28:07+00')", [orgA, cashier]);
  await db.exec(await read('20261221120000_support_tickets.sql'));
  const as = async (role, id = '') => {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    if (role) await db.exec(`set role ${role}`);
  };
  const newTicket = async (org = orgA) => {
    const { rows: [ticket] } = await db.query(
      "insert into support_tickets (organization_id, subject, status, priority, page_path) values ($1, 'No carga la cocina', 'resolved', 'urgent', '/kitchen') returning *", [org]);
    await db.query("insert into support_ticket_messages (ticket_id, author_kind, body) values ($1, 'customer', 'Se queda en blanco')", [ticket.id]);
    return ticket;
  };
  return { db, as, newTicket };
}

test('un cajero crea un ticket de su negocio: estado y prioridad los fija el sistema, autor desde staff', async (t) => {
  const { db, as, newTicket } = await setup(t);
  await as('authenticated', cashier);
  const ticket = await newTicket();
  assert.equal(ticket.status, 'open');
  assert.equal(ticket.priority, 'normal');
  assert.equal(ticket.created_by, cashier);
  assert.equal(ticket.created_by_name, 'María Ruiz');
  assert.equal(ticket.created_by_role, 'cashier');
  assert.ok(Number(ticket.number) > 0);
  const { rows: [after] } = await db.query('select last_reply_by from support_tickets where id = $1', [ticket.id]);
  assert.equal(after.last_reply_by, 'customer');
  // El negocio no puede cambiar el estado: la actualización no afecta filas.
  const { rows: changed } = await db.query("update support_tickets set status = 'closed' where id = $1 returning id", [ticket.id]);
  assert.equal(changed.length, 0);
  await assert.rejects(db.query("update support_tickets set subject = 'otro' where id = $1", [ticket.id]), /permission denied/);
  await assert.rejects(db.query("insert into support_ticket_messages (ticket_id, author_kind, body) values ($1, 'support', 'falso')", [ticket.id]), /row-level/);
  await assert.rejects(db.query("insert into support_tickets (organization_id, subject) values ($1, 'ajeno')", [orgB]), /row-level/);
});

test('cada negocio ve solo sus tickets y nunca las notas internas', async (t) => {
  const { db, as, newTicket } = await setup(t);
  await as('authenticated', cashier);
  const ticket = await newTicket();
  await as('authenticated', superadmin);
  await db.query("insert into support_ticket_messages (ticket_id, author_kind, body, is_internal) values ($1, 'support', 'Revisar KitchenView', true)", [ticket.id]);
  await db.query("insert into support_ticket_messages (ticket_id, author_kind, body) values ($1, 'support', 'Ya lo estamos revisando')", [ticket.id]);
  await as('authenticated', cashier);
  const { rows: messages } = await db.query('select author_kind, author_name, body from support_ticket_messages where ticket_id = $1 order by created_at', [ticket.id]);
  assert.deepEqual(messages.map((m) => m.body), ['Se queda en blanco', 'Ya lo estamos revisando']);
  assert.equal(messages[1].author_name, 'Soporte FoodHub');
  await as('authenticated', ownerB);
  assert.equal((await db.query('select id from support_tickets where id = $1', [ticket.id])).rows.length, 0);
  await as('anon');
  await assert.rejects(db.query('select id from support_tickets'), /permission denied/);
});

test('el superadministrador cambia estado; si el cliente responde a un ticket en espera, se reabre', async (t) => {
  const { db, as, newTicket } = await setup(t);
  await as('authenticated', cashier);
  const ticket = await newTicket();
  await as('authenticated', superadmin);
  assert.equal((await db.query('select id from support_tickets')).rows.length, 2, 've también el ticket antiguo');
  await db.query("update support_tickets set status = 'waiting_customer', priority = 'high' where id = $1", [ticket.id]);
  await as('authenticated', cashier);
  await db.query("insert into support_ticket_messages (ticket_id, author_kind, body) values ($1, 'customer', 'Sigue pasando')", [ticket.id]);
  await as('authenticated', superadmin);
  const { rows: [reopened] } = await db.query('select status, priority from support_tickets where id = $1', [ticket.id]);
  assert.equal(reopened.status, 'open');
  assert.equal(reopened.priority, 'high');
  const { rows: [done] } = await db.query("update support_tickets set status = 'resolved', resolution_commit = 'abc1234' where id = $1 returning resolved_at", [ticket.id]);
  assert.ok(done.resolved_at);
});

test('los reportes antiguos pasan como tickets cerrados con su fecha, autor y mensaje', async (t) => {
  const { db, as } = await setup(t);
  await as('authenticated', superadmin);
  const { rows: [legacy] } = await db.query("select * from support_tickets where legacy_image_url is not null");
  assert.equal(legacy.status, 'closed');
  assert.equal(legacy.subject, 'No imprime la comanda');
  assert.equal(legacy.created_by_name, 'María Ruiz');
  assert.equal(new Date(legacy.created_at).toISOString(), '2026-07-20T16:28:07.000Z');
  assert.equal(new Date(legacy.resolved_at).toISOString(), '2026-07-20T16:28:07.000Z');
  const { rows: messages } = await db.query('select body, author_name from support_ticket_messages where ticket_id = $1', [legacy.id]);
  assert.deepEqual(messages, [{ body: 'No imprime la comanda', author_name: 'María Ruiz' }]);
});

test('capturas privadas: cada negocio sube y lee solo en su carpeta', async (t) => {
  const { db, as } = await setup(t);
  await as('authenticated', cashier);
  await db.query("insert into storage.objects (bucket_id, name) values ('support-screenshots', $1)", [`${orgA}/a.png`]);
  await assert.rejects(db.query("insert into storage.objects (bucket_id, name) values ('support-screenshots', $1)", [`${orgB}/b.png`]), /row-level/);
  await as('authenticated', ownerB);
  assert.equal((await db.query("select id from storage.objects where bucket_id = 'support-screenshots'")).rows.length, 0);
  await as('authenticated', superadmin);
  assert.equal((await db.query("select id from storage.objects where bucket_id = 'support-screenshots'")).rows.length, 1);
  await as('');
  const { rows: [bucket] } = await db.query("select public from storage.buckets where id = 'support-screenshots'");
  assert.equal(bucket.public, false);
});
