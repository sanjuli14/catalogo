// Reglas y permisos de la tarjeta de fidelidad, con todas las migraciones aplicadas en un
// Postgres en memoria (PGlite). No se conecta a Supabase. Se corre con: npm run test:db
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { beforeEach, test } from 'node:test';

import { PGlite } from '@electric-sql/pglite';

const MIGRATIONS = new URL('../migrations/', import.meta.url);
const id = (n) => `00000000-0000-0000-0000-00000000000${n}`;
const [OWNER, OTHER_OWNER, SUPERADMIN, BUSINESS, OTHER_BUSINESS] = [1, 2, 3, 4, 5].map(id);

/** Lo mínimo de Supabase que usan las migraciones: roles, auth y storage. */
const SUPABASE = `
  create role anon; create role authenticated; create role service_role;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
  grant usage on schema auth, storage to anon, authenticated;
  create table storage.buckets (
    id text primary key, name text, public bool, file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (bucket_id text, name text);
  create function storage.foldername(n text) returns text[] language sql
    as $$ select string_to_array(n, '/') $$;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`;

const db = new PGlite();
await db.exec(SUPABASE);
for (const file of readdirSync(MIGRATIONS).sort()) {
  await db.exec(readFileSync(new URL(file, MIGRATIONS), 'utf8'));
}
await db.exec(`
  insert into auth.users values ('${OWNER}', 'a'), ('${OTHER_OWNER}', 'b'), ('${SUPERADMIN}', 's');
  insert into businesses (id, slug, name, status) values
    ('${BUSINESS}', 'uno', 'Uno', 'active'), ('${OTHER_BUSINESS}', 'dos', 'Dos', 'active');
  insert into profiles values
    ('${OWNER}', 'tenant_admin', '${BUSINESS}'),
    ('${OTHER_OWNER}', 'tenant_admin', '${OTHER_BUSINESS}'),
    ('${SUPERADMIN}', 'superadmin', null);
`);

/** Ejecuta como ese usuario. Devuelve las filas, o el código si la base lo rechaza. */
async function as(user, sql) {
  await db.exec(`select set_config('app.uid', '${user ?? ''}', false);
    set role ${user ? 'authenticated' : 'anon'}`);
  try {
    return (await db.query(sql)).rows;
  } catch (e) {
    return e.code;
  } finally {
    await db.exec('reset role');
  }
}

let card;
/** Llama a una función de la tarjeta y devuelve los sellos que quedan (o el código de error). */
async function move(fn, args = '', user = OWNER) {
  const rows = await as(user, `select (${fn}('${card.id}'${args})).stamps`);
  return typeof rows === 'string' ? rows : rows[0].stamps;
}
const nextDay = () =>
  db.exec(`update loyalty_transactions set created_at = created_at - interval '1 day'`);
const byToken = async (token) =>
  (await as(null, `select loyalty_card_by_token('${token}') as card`))[0].card;

/** Cada prueba empieza con una tarjeta de 3 sellos, activa, y una clienta sin sellos. */
beforeEach(async () => {
  await db.exec('delete from loyalty_cards; delete from loyalty_programs');
  await as(
    OWNER,
    `insert into loyalty_programs (business_id, is_active, stamps_required, reward)
     values ('${BUSINESS}', true, 3, 'Un café')`,
  );
  [card] = await as(
    OWNER,
    `insert into loyalty_cards (business_id, name, phone)
     values ('${BUSINESS}', 'Ana', '5355551234') returning id, token`,
  );
});

async function fill() {
  for (let i = 0; i < 3; i++) {
    await move('loyalty_stamp');
    await nextDay();
  }
}

test('un sello por día, también sin zona horaria', async () => {
  assert.equal(await move('loyalty_stamp'), 1);
  assert.equal(await move('loyalty_stamp'), 'LY002');
  assert.equal(await move('loyalty_stamp', ', null'), 'LY002');
  await nextDay();
  assert.equal(await move('loyalty_stamp', ', null'), 2);
});

test('el premio solo con la tarjeta llena, y vuelve a 0', async () => {
  assert.equal(await move('loyalty_redeem'), 'LY004');
  await fill();
  assert.equal(await move('loyalty_stamp'), 'LY003');
  assert.equal(await move('loyalty_redeem'), 0);
});

test('deshacer un sello y un premio', async () => {
  assert.equal(await move('loyalty_undo'), 'LY005');
  await move('loyalty_stamp');
  assert.equal(await move('loyalty_undo'), 0);
  // El sello deshecho no cuenta para el límite del día.
  assert.equal(await move('loyalty_stamp'), 1);
  await move('loyalty_undo');
  await fill();
  await move('loyalty_redeem');
  assert.equal(await move('loyalty_undo'), 3);
});

test('el ajuste pide motivo y se queda entre 0 y la tarjeta llena', async () => {
  assert.equal(await move('loyalty_adjust', `, 1, ' '`), 'LY006');
  assert.equal(await move('loyalty_adjust', `, -1, 'x'`), 'LY006');
  assert.equal(await move('loyalty_adjust', `, 4, 'x'`), 'LY006');
  assert.equal(await move('loyalty_adjust', `, 2, 'x'`), 2);
  assert.equal(await move('loyalty_undo'), 'LY005');
});

test('bajar los sellos necesarios deja llena la tarjeta', async () => {
  await move('loyalty_adjust', `, 2, 'x'`);
  await as(OWNER, `update loyalty_programs set stamps_required = 2`);
  assert.equal(await move('loyalty_redeem'), 0);
});

test('otro dueño y el público no cambian ni ven las tarjetas', async () => {
  for (const user of [OTHER_OWNER, null]) {
    assert.equal(await move('loyalty_stamp', '', user), '42501');
    assert.equal(await move('loyalty_redeem', '', user), '42501');
    assert.equal(await move('loyalty_undo', '', user), '42501');
    assert.equal(await move('loyalty_adjust', `, 1, 'x'`, user), '42501');
    assert.equal(await move('loyalty_renew_link', '', user), '42501');
  }
  assert.deepEqual(await as(OTHER_OWNER, 'select * from loyalty_cards'), []);
  assert.deepEqual(await as(OTHER_OWNER, 'select * from loyalty_transactions'), []);
  assert.equal(await as(null, 'select * from loyalty_cards'), '42501');
  assert.equal(await as(null, 'select * from loyalty_transactions'), '42501');
  assert.equal(await move('loyalty_stamp', '', SUPERADMIN), 1);
});

test('ni el dueño escribe el saldo o el historial directamente', async () => {
  assert.equal(await as(OWNER, 'update loyalty_cards set stamps = 3'), '42501');
  assert.equal(await as(OWNER, 'update loyalty_cards set token = gen_random_uuid()'), '42501');
  assert.equal(
    await as(
      OWNER,
      `insert into loyalty_transactions (card_id, business_id, kind, amount)
       values ('${card.id}', '${BUSINESS}', 'stamp', 1)`,
    ),
    '42501',
  );
});

test('el enlace muestra la tarjeta sin el teléfono ni los motivos', async () => {
  await move('loyalty_adjust', `, 2, 'secreto'`);
  const shown = await byToken(card.token);
  assert.equal(shown.stamps, 2);
  assert.doesNotMatch(JSON.stringify(shown), /secreto|5355551234/);
});

test('cambiar el enlace anula el anterior y conserva los sellos', async () => {
  await move('loyalty_stamp');
  assert.equal(await move('loyalty_renew_link'), 1);
  const [{ token }] = await as(OWNER, 'select token from loyalty_cards');
  assert.equal(await byToken(card.token), null);
  assert.equal((await byToken(token)).name, 'Ana');
});

test('apagada se oculta y conserva el historial', async () => {
  await move('loyalty_stamp');
  await as(OWNER, 'update loyalty_programs set is_active = false');
  assert.deepEqual(await as(null, 'select * from loyalty_programs'), []);
  assert.equal(await byToken(card.token), null);
  assert.equal(await move('loyalty_stamp'), 'LY001');
  assert.equal((await as(OWNER, 'select * from loyalty_transactions')).length, 1);
});

test('un cliente por teléfono, y /tarjeta está reservada', async () => {
  assert.equal(
    await as(
      OWNER,
      `insert into loyalty_cards (business_id, name, phone)
       values ('${BUSINESS}', 'Otra', '5355551234')`,
    ),
    '23505',
  );
  assert.deepEqual(await as(null, `select slug_available('tarjeta') as free`), [{ free: false }]);
});
