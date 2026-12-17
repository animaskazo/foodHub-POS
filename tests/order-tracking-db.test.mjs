import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const orgA = '00000000-0000-4000-8000-000000000001';
const orgB = '00000000-0000-4000-8000-000000000002';
const migration = readFile(new URL('../supabase/migrations/20261217120000_public_order_tracking.sql', import.meta.url), 'utf8');

async function setup(t) {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated;
    grant usage on schema public to anon, authenticated;
    create type order_type as enum ('table', 'pickup', 'online', 'whatsapp');
    create table public.orders (
      id uuid primary key default gen_random_uuid(), organization_id uuid not null, order_number text not null,
      order_type order_type not null default 'online', customer_phone text, created_at timestamptz default now()
    );
    alter table public.orders enable row level security;
  `);
  await db.exec(await migration);
  await db.query(`insert into orders (organization_id, order_number, order_type, customer_phone, created_at) values
    ($1, '0042', 'online', '+56 9 1234 5678', now() - interval '2 hours'),
    ($1, '0043', 'pickup', '+56912345678', now()),
    ($1, '0007', 'online', '912345678', now() - interval '40 days'),
    ($2, '0042', 'online', '+56 9 1234 5678', now())`, [orgA, orgB]);
  await db.exec('set role anon');
  const find = async (org, num, phone) => (await db.query('select * from public_find_order($1, $2, $3)', [org, num, phone])).rows;
  return { db, find };
}

test('encuentra el pedido online con número y teléfono, sin importar el formato', async (t) => {
  const { find } = await setup(t);
  for (const [num, phone] of [['0042', '+56 9 1234 5678'], ['42', '912345678'], ['#0042', '9 1234-5678'], [' 42 ', '12345678']]) {
    const rows = await find(orgA, num, phone);
    assert.equal(rows.length, 1, `${num} / ${phone}`);
    assert.equal(rows[0].order_number, '0042');
  }
});

test('no lo entrega con otro teléfono, de otro local, antiguo, no online o con datos vacíos', async (t) => {
  const { find, db } = await setup(t);
  assert.equal((await find(orgA, '42', '+56 9 8765 4321')).length, 0);
  assert.equal((await find(orgA, '43', '+56912345678')).length, 0);
  assert.equal((await find(orgA, '7', '912345678')).length, 0);
  assert.equal((await find(orgA, '', '912345678')).length, 0);
  assert.equal((await find(orgA, '000', '912345678')).length, 0);
  assert.equal((await find(orgA, '42', '1234')).length, 0);
  const [other] = await find(orgB, '42', '912345678');
  const [mine] = await find(orgA, '42', '912345678');
  assert.notEqual(other.id, mine.id);
  // anon no lee la tabla directamente: solo por la función
  await assert.rejects(db.query('select * from orders'), /permission denied/);
});
