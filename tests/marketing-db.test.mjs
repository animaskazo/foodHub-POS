import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const orgA = '00000000-0000-4000-8000-000000000001';
const orgB = '00000000-0000-4000-8000-000000000002';
const owner = '00000000-0000-4000-8000-000000000011';
const cashier = '00000000-0000-4000-8000-000000000012';
const outsider = '00000000-0000-4000-8000-000000000013';
const migration = readFile(new URL('../supabase/migrations/20261216120000_marketing_email_campaigns.sql', import.meta.url), 'utf8');
const superadminMigration = readFile(new URL('../supabase/migrations/20261217140000_superadmin_marketing_read.sql', import.meta.url), 'utf8');
const superadmin = '00000000-0000-4000-8000-000000000014';

async function setup(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema public, auth to authenticated, anon, service_role;
    grant execute on function auth.uid() to authenticated, anon, service_role;
    create type user_role as enum ('owner','admin','manager','cashier','kitchen');
    create table public.organizations (id uuid primary key, name text);
    create table public.staff (id uuid primary key references auth.users, organization_id uuid references public.organizations, role user_role, is_active boolean default true);
    create table public.customers (id uuid primary key default gen_random_uuid(), organization_id uuid references public.organizations, full_name text, email text);
    create table public.super_admins (user_id uuid primary key);
    grant select on public.super_admins to authenticated;
    create function public.is_super_admin() returns boolean language sql stable as $$
      select exists (select 1 from public.super_admins where user_id = auth.uid())
    $$;
    grant all on all tables in schema public to service_role;
  `);
  await db.exec(await migration);
  await db.exec(await superadminMigration);
  await db.exec('grant all on all tables in schema public to service_role');
  await db.query("insert into organizations values ($1, 'Sushi'), ($2, 'Otra')", [orgA, orgB]);
  for (const [id, org, role] of [[owner, orgA, 'owner'], [cashier, orgA, 'cashier'], [outsider, orgB, 'owner']]) {
    await db.query('insert into auth.users values ($1)', [id]);
    await db.query('insert into staff values ($1, $2, $3)', [id, org, role]);
  }
  await db.query('insert into auth.users values ($1)', [superadmin]);
  await db.query('insert into super_admins values ($1)', [superadmin]);
  const as = async (role, id = '') => {
    await db.exec('reset role');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    if (role) await db.exec(`set role ${role}`);
  };
  return { db, as };
}

test('solo dueños, administradores y encargados del negocio gestionan sus campañas', async (t) => {
  const { db, as } = await setup(t);
  await as('authenticated', owner);
  const { rows: [campaign] } = await db.query("insert into marketing_campaigns (organization_id, name) values ($1, 'Promo') returning id", [orgA]);

  await as('authenticated', cashier);
  assert.equal((await db.query('select * from marketing_campaigns')).rows.length, 0);
  await assert.rejects(db.query("insert into marketing_campaigns (organization_id) values ($1)", [orgA]), /row-level security/);

  await as('authenticated', outsider);
  assert.equal((await db.query('select * from marketing_campaigns')).rows.length, 0);
  await db.query("update marketing_campaigns set subject = 'hack' where id = $1", [campaign.id]);
  await assert.rejects(db.query("insert into marketing_campaigns (organization_id) values ($1)", [orgA]), /row-level security/);

  await as('anon');
  await assert.rejects(db.query('select * from marketing_campaigns'), /permission denied/);

  await as('authenticated', owner);
  const { rows: [row] } = await db.query('select subject from marketing_campaigns where id = $1', [campaign.id]);
  assert.equal(row.subject, '');
});

test('el navegador no puede marcar una campaña como enviada ni editar una enviada', async (t) => {
  const { db, as } = await setup(t);
  await as('authenticated', owner);
  await assert.rejects(db.query("insert into marketing_campaigns (organization_id, status) values ($1, 'sent')", [orgA]), /row-level security/);
  const { rows: [campaign] } = await db.query("insert into marketing_campaigns (organization_id) values ($1) returning id", [orgA]);
  await db.query("update marketing_campaigns set subject = 'Hola', content = '{\"type\":\"doc\",\"content\":[]}' where id = $1", [campaign.id]);
  await assert.rejects(db.query("update marketing_campaigns set status = 'sent' where id = $1", [campaign.id]), /Solo se pueden editar/);
  await assert.rejects(db.query('update marketing_campaigns set sent_count = 99 where id = $1', [campaign.id]), /Solo se pueden editar/);
  await assert.rejects(db.query('insert into marketing_campaign_recipients (campaign_id, organization_id, email) values ($1, $2, $3)', [campaign.id, orgA, 'x@x.cl']), /permission denied/);

  await as('service_role');
  await db.query("update marketing_campaigns set status = 'sent', sent_count = 1 where id = $1", [campaign.id]);

  await as('authenticated', owner);
  const updated = await db.query("update marketing_campaigns set subject = 'otro' where id = $1", [campaign.id]);
  assert.equal(updated.affectedRows, 0, 'una campaña enviada no se edita');
  const deleted = await db.query('delete from marketing_campaigns where id = $1', [campaign.id]);
  assert.equal(deleted.affectedRows, 0, 'una campaña enviada no se borra');
});

test('la baja pide confirmación y alcanza todas las fichas con esa dirección', async (t) => {
  const { db, as } = await setup(t);
  await as();
  const { rows: [campaign] } = await db.query("insert into marketing_campaigns (organization_id) values ($1) returning id", [orgA]);
  const { rows: [ana] } = await db.query("insert into customers (organization_id, full_name, email) values ($1, 'Ana', 'Ana@x.cl') returning id", [orgA]);
  await db.query("insert into customers (organization_id, full_name, email) values ($1, 'Ana 2', ' ana@x.cl'), ($2, 'Ana otra tienda', 'ana@x.cl')", [orgA, orgB]);
  const { rows: [recipient] } = await db.query(
    "insert into marketing_campaign_recipients (campaign_id, organization_id, customer_id, email) values ($1, $2, $3, 'ana@x.cl') returning unsubscribe_token",
    [campaign.id, orgA, ana.id]);

  await as('anon');
  const info = (await db.query('select marketing_unsubscribe($1) as r', [recipient.unsubscribe_token])).rows[0].r;
  assert.deepEqual(info, { status: 'subscribed', business_name: 'Sushi' });
  const missing = (await db.query('select marketing_unsubscribe($1) as r', ['00000000-0000-4000-8000-0000000000ff'])).rows[0].r;
  assert.deepEqual(missing, { status: 'not_found' });

  await as();
  assert.equal((await db.query('select count(*)::int n from customers where email_marketing_unsubscribed_at is not null')).rows[0].n, 0, 'consultar no da de baja');

  await as('anon');
  const done = (await db.query('select marketing_unsubscribe($1, true) as r', [recipient.unsubscribe_token])).rows[0].r;
  assert.equal(done.status, 'unsubscribed');

  await as();
  const { rows } = await db.query('select organization_id, email_marketing_unsubscribed_at is not null as off from customers order by full_name');
  assert.deepEqual(rows.map((row) => [row.organization_id, row.off]), [[orgA, true], [orgA, true], [orgB, false]]);

  await as('anon');
  assert.equal((await db.query('select marketing_unsubscribe($1) as r', [recipient.unsubscribe_token])).rows[0].r.status, 'unsubscribed');
});

test('el superadministrador ve las campañas y envíos de todos los negocios, sin poder cambiarlos', async (t) => {
  const { db, as } = await setup(t);
  await as();
  const { rows: [campaign] } = await db.query("insert into marketing_campaigns (organization_id, name) values ($1, 'Promo') returning id", [orgA]);
  await db.query("insert into marketing_campaigns (organization_id, name) values ($1, 'Otra')", [orgB]);
  await db.query("insert into marketing_campaign_recipients (campaign_id, organization_id, email, status) values ($1, $2, 'ana@x.cl', 'sent')", [campaign.id, orgA]);

  await as('authenticated', superadmin);
  assert.equal((await db.query('select * from marketing_campaigns')).rows.length, 2);
  assert.equal((await db.query('select * from marketing_campaign_recipients')).rows.length, 1);
  await db.query("update marketing_campaigns set name = 'hack' where id = $1", [campaign.id]);
  await db.query('delete from marketing_campaigns where id = $1', [campaign.id]);
  await assert.rejects(db.query("insert into marketing_campaigns (organization_id) values ($1)", [orgA]), /row-level security/);
  await assert.rejects(db.query("insert into marketing_campaign_recipients (campaign_id, organization_id, email) values ($1, $2, 'x@x.cl')", [campaign.id, orgA]), /permission denied|row-level security/);

  await as();
  const { rows: [after] } = await db.query('select name from marketing_campaigns where id = $1', [campaign.id]);
  assert.equal(after?.name, 'Promo', 'no puede editar ni borrar');

  await as('authenticated', outsider);
  assert.equal((await db.query('select * from marketing_campaigns')).rows.length, 1, 'un dueño sigue viendo solo lo suyo');
});
