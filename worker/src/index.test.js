import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import worker from './index.js';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const service = JSON.stringify({ project_id: 'demo-crisma', client_email: 'test@example.test', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
const response = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function fakeEnvironment() {
  const tokens = new Map();
  const buckets = new Map();
  const users = new Map([['coord', { nome: 'Coordenação Fictícia', email: 'coord@example.test', role: 'coordenacao', ativo: true }], ['cat', { nome: 'Catequista Fictício', email: 'cat@example.test', role: 'catequista', ativo: true }]]);
  const auth = [];
  const DB = { prepare(sql) {
    let args = [];
    return {
      bind(...values) { args = values; return this; },
      async run() {
        if (sql.startsWith('INSERT INTO access_tokens')) tokens.set(args[0], { token_hash: args[0], kind: args[1], email: args[2], target_uid: args[3], role: args[4], created_by: args[5], created_at: args[6], expires_at: args[7], used_at: null, revoked_at: null });
        if (sql.startsWith('INSERT INTO rate_limits')) buckets.set(args[0], (buckets.get(args[0]) || 0) + 1);
        if (sql.startsWith('UPDATE access_tokens SET used_at')) { const row = tokens.get(args[1]); if (row && !row.used_at && !row.revoked_at && row.expires_at > args[2]) { row.used_at = args[0]; return { meta: { changes: 1 } }; } return { meta: { changes: 0 } }; }
        return { meta: { changes: 1 } };
      },
      async first() {
        if (sql.startsWith('SELECT count FROM rate_limits')) return { count: buckets.get(args[0]) || 0 };
        if (sql.startsWith('SELECT * FROM access_tokens')) { const row = tokens.get(args[0]); return row?.kind === args[1] ? row : null; }
        return null;
      },
      async all() { return { results: [...tokens.values()] }; }
    };
  } };
  const fetchMock = async (url, options = {}) => {
    const endpoint = String(url);
    if (endpoint.includes('oauth2.googleapis.com/token')) return response({ access_token: 'fake-service-token' });
    if (endpoint.includes('/v1/accounts:lookup')) return response({ users: [{ localId: JSON.parse(options.body).idToken === 'cat-token' ? 'cat' : 'coord', disabled: false }] });
    if (endpoint.includes('firestore.googleapis.com') && endpoint.includes('/documents/users?')) return response({ documents: [...users].map(([uid, user]) => ({ name: `projects/demo-crisma/databases/(default)/documents/users/${uid}`, fields: { role: { stringValue: user.role }, ativo: { booleanValue: user.ativo } } })) });
    if (endpoint.includes('firestore.googleapis.com') && options.method === 'PATCH') { const uid = endpoint.split('/users/')[1].split('?')[0]; const fields = JSON.parse(options.body).fields; users.set(uid, { nome: fields.nome.stringValue, email: fields.email.stringValue, role: fields.role.stringValue, ativo: fields.ativo.booleanValue }); return response({}); }
    if (endpoint.includes('firestore.googleapis.com') && endpoint.includes('/users/')) { const uid = endpoint.split('/users/')[1]; const user = users.get(uid); if (!user) return response({}, 404); return response({ fields: { nome: { stringValue: user.nome }, email: { stringValue: user.email }, role: { stringValue: user.role }, ativo: { booleanValue: user.ativo } } }); }
    if (endpoint.includes('/accounts:update')) { auth.push(JSON.parse(options.body)); return response({}); }
    if (endpoint.endsWith('/accounts?key=demo-key')) { auth.push(JSON.parse(options.body)); return response({ localId: 'new-user' }); }
    return response({ error: { message: 'unexpected' } }, 500);
  };
  return { env: { DB, GOOGLE_SERVICE_ACCOUNT_JSON: service, FIREBASE_PROJECT_ID: 'demo-crisma', FIREBASE_API_KEY: 'demo-key', APP_ORIGIN: 'https://example.test' }, fetchMock, users, auth, tokens };
}

async function call(env, path, data, credential = null) {
  return worker.fetch(new Request(`https://worker.example.test${path}`, { method: 'POST', headers: { Origin: 'https://example.test', 'Content-Type': 'application/json', ...(credential ? { Authorization: `Bearer ${credential}` } : {}) }, body: JSON.stringify(data) }), env);
}

test('convite fixa e-mail e função no servidor e não pode ser reutilizado', async () => {
  const fake = fakeEnvironment();
  const original = globalThis.fetch;
  globalThis.fetch = fake.fetchMock;
  try {
    const unauthorized = await call(fake.env, '/invite/create', { email: 'person@example.test', role: 'catequista' });
    assert.equal(unauthorized.status, 403);
    const created = await call(fake.env, '/invite/create', { email: 'person@example.test', role: 'catequista' }, 'coord-token');
    assert.equal(created.status, 201);
    const token = new URL((await created.json()).link).searchParams.get('token');
    assert.equal(token.length, 43);
    const accepted = await call(fake.env, '/invite/accept', { token, nome: 'Pessoa Fictícia', password: 'segura-123456', email: 'attacker@example.test', role: 'coordenacao' });
    assert.equal(accepted.status, 200);
    assert.equal(fake.users.get('new-user').role, 'catequista');
    assert.equal(fake.auth[0].email, 'person@example.test');
    const replay = await call(fake.env, '/invite/accept', { token, nome: 'Pessoa Fictícia', password: 'segura-123456' });
    assert.equal(replay.status, 410);
  } finally { globalThis.fetch = original; }
});

test('recuperação manual altera somente a conta vinculada', async () => {
  const fake = fakeEnvironment();
  const original = globalThis.fetch;
  globalThis.fetch = fake.fetchMock;
  try {
    const created = await call(fake.env, '/reset/create', { uid: 'cat', email: 'cat@example.test' }, 'coord-token');
    assert.equal(created.status, 201);
    const token = new URL((await created.json()).link).searchParams.get('token');
    const accepted = await call(fake.env, '/reset/accept', { token, password: 'nova-senha-123', uid: 'coord' });
    assert.equal(accepted.status, 200);
    assert.equal(fake.auth[0].localId, 'cat');
  } finally { globalThis.fetch = original; }
});

test('catequista não muda função e último coordenador não se rebaixa', async () => {
  const fake = fakeEnvironment();
  const original = globalThis.fetch;
  globalThis.fetch = fake.fetchMock;
  try {
    const denied = await call(fake.env, '/user/manage', { uid: 'cat', action: 'role', role: 'coordenacao' }, 'cat-token');
    assert.equal(denied.status, 403);
    const last = await call(fake.env, '/user/manage', { uid: 'coord', action: 'role', role: 'catequista' }, 'coord-token');
    assert.equal(last.status, 400);
    assert.equal(fake.users.get('coord').role, 'coordenacao');
  } finally { globalThis.fetch = original; }
});
