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
  const turmas = new Map([['first', { nome: 'Turma A', ativo: true, catequistaIds: ['cat'], crismandoIds: ['student-a'] }]]);
  const students = new Map([
    ['student-a', { nome: 'Jovem Fictício A', fichaUrl: 'https://drive.google.com/file/a', batismo: false }],
    ['student-b', { nome: 'Jovem Fictício B', fichaUrl: 'https://drive.google.com/file/b', batismo: true }],
  ]);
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
    if (endpoint.includes('firestore.googleapis.com') && endpoint.includes('/documents/crismandos?')) return response({ documents: [...students].map(([id, student]) => ({ name: `projects/demo-crisma/databases/(default)/documents/crismandos/${id}`, fields: { nome: { stringValue: student.nome }, fichaUrl: { stringValue: student.fichaUrl }, batismo: { booleanValue: student.batismo }, ativo: { booleanValue: true } } })) });
    if (endpoint.includes('firestore.googleapis.com') && endpoint.includes('/documents/crismandos/')) return response({ fields: { ativo: { booleanValue: true } } });
    if (endpoint.includes('firestore.googleapis.com') && endpoint.endsWith('/documents:commit')) {
      for (const write of JSON.parse(options.body).writes) {
        const id = write.update.name.split('/').pop();
        turmas.get(id).crismandoIds = write.update.fields.crismandoIds.arrayValue.values.map(item => item.stringValue);
      }
      return response({ writeResults: [] });
    }
    if (endpoint.includes('firestore.googleapis.com') && endpoint.includes('/documents/users?')) return response({ documents: [...users].map(([uid, user]) => ({ name: `projects/demo-crisma/databases/(default)/documents/users/${uid}`, fields: { role: { stringValue: user.role }, ativo: { booleanValue: user.ativo } } })) });
    if (endpoint.includes('firestore.googleapis.com') && endpoint.includes('/documents/turmas?')) return response({ documents: [...turmas].map(([id, turma]) => ({ name: `projects/demo-crisma/databases/(default)/documents/turmas/${id}`, fields: { ativo: { booleanValue: turma.ativo }, catequistaIds: { arrayValue: { values: turma.catequistaIds.map(stringValue => ({ stringValue })) } }, crismandoIds: { arrayValue: { values: turma.crismandoIds.map(stringValue => ({ stringValue })) } } } })) });
    if (endpoint.includes('firestore.googleapis.com') && endpoint.includes('/documents/turmas/') && options.method === 'PATCH') { const id = endpoint.split('/turmas/')[1].split('?')[0]; const fields = JSON.parse(options.body).fields; turmas.set(id, { nome: fields.nome?.stringValue || turmas.get(id)?.nome, ativo: fields.ativo.booleanValue, catequistaIds: fields.catequistaIds?.arrayValue?.values.map(item => item.stringValue) || [], crismandoIds: fields.crismandoIds?.arrayValue?.values.map(item => item.stringValue) || [] }); return response({ name: `projects/demo-crisma/databases/(default)/documents/turmas/${id}` }); }
    if (endpoint.includes('firestore.googleapis.com') && endpoint.endsWith('/documents/turmas') && options.method === 'POST') { const id = 'second'; const fields = JSON.parse(options.body).fields; turmas.set(id, { nome: fields.nome.stringValue, ativo: true, catequistaIds: fields.catequistaIds.arrayValue.values.map(item => item.stringValue), crismandoIds: fields.crismandoIds.arrayValue.values.map(item => item.stringValue) }); return response({ name: `projects/demo-crisma/databases/(default)/documents/turmas/${id}` }); }
    if (endpoint.includes('firestore.googleapis.com') && endpoint.includes('/users/') && options.method === 'PATCH') { const uid = endpoint.split('/users/')[1].split('?')[0]; const fields = JSON.parse(options.body).fields; users.set(uid, { nome: fields.nome.stringValue, email: fields.email.stringValue, role: fields.role.stringValue, ativo: fields.ativo.booleanValue }); return response({}); }
    if (endpoint.includes('firestore.googleapis.com') && endpoint.includes('/users/')) { const uid = endpoint.split('/users/')[1]; const user = users.get(uid); if (!user) return response({}, 404); return response({ fields: { nome: { stringValue: user.nome }, email: { stringValue: user.email }, role: { stringValue: user.role }, ativo: { booleanValue: user.ativo } } }); }
    if (endpoint.includes('/accounts:update')) { auth.push(JSON.parse(options.body)); return response({}); }
    if (endpoint.endsWith('/accounts?key=demo-key')) { auth.push(JSON.parse(options.body)); return response({ localId: 'new-user' }); }
    return response({ error: { message: 'unexpected' } }, 500);
  };
  return { env: { DB, GOOGLE_SERVICE_ACCOUNT_JSON: service, FIREBASE_PROJECT_ID: 'demo-crisma', FIREBASE_API_KEY: 'demo-key', APP_ORIGIN: 'https://example.test' }, fetchMock, users, auth, tokens, turmas };
}

async function call(env, path, data, credential = null) {
  return worker.fetch(new Request(`https://worker.example.test${path}`, { method: 'POST', headers: { Origin: 'https://example.test', 'Content-Type': 'application/json', ...(credential ? { Authorization: `Bearer ${credential}` } : {}) }, body: JSON.stringify(data) }), env);
}

async function callGet(env, path, credential = null) {
  return worker.fetch(new Request(`https://worker.example.test${path}`, { method: 'GET', headers: { Origin: 'https://example.test', ...(credential ? { Authorization: `Bearer ${credential}` } : {}) } }), env);
}

test('catequista recebe somente sua turma e não recebe URL da ficha', async () => {
  const fake = fakeEnvironment();
  fake.turmas.set('other', { nome: 'Turma B', ativo: true, catequistaIds: ['coord'], crismandoIds: ['student-b'] });
  const original = globalThis.fetch;
  globalThis.fetch = fake.fetchMock;
  try {
    assert.equal((await callGet(fake.env, '/me/overview')).status, 403);
    const reply = await callGet(fake.env, '/me/overview', 'cat-token');
    assert.equal(reply.status, 200);
    const data = await reply.json();
    assert.deepEqual(data.turmas.map(item => item.id), ['first']);
    assert.deepEqual(data.crismandos.map(item => item.id), ['student-a']);
    assert.equal(data.crismandos[0].hasFicha, true);
    assert.equal('fichaUrl' in data.crismandos[0], false);
    assert.equal((await callGet(fake.env, '/me/overview', 'coord-token')).status, 403);
  } finally { globalThis.fetch = original; }
});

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

test('turma rejeita vínculo duplicado e permite pessoa livre', async () => {
  const fake = fakeEnvironment();
  const original = globalThis.fetch;
  globalThis.fetch = fake.fetchMock;
  try {
    const denied = await call(fake.env, '/turma/save', { nome: 'Turma B', sala: '', catequistaIds: ['cat'], crismandoIds: [] }, 'coord-token');
    assert.equal(denied.status, 409);
    const studentDenied = await call(fake.env, '/turma/save', { nome: 'Turma B', sala: '', catequistaIds: [], crismandoIds: ['student-a'] }, 'coord-token');
    assert.equal(studentDenied.status, 409);
    const accepted = await call(fake.env, '/turma/save', { nome: 'Turma B', sala: '', catequistaIds: ['coord'], crismandoIds: ['student-b'] }, 'coord-token');
    assert.equal(accepted.status, 200);
    assert.deepEqual(fake.turmas.get('second').crismandoIds, ['student-b']);
  } finally { globalThis.fetch = original; }
});

test('troca de turma remove o jovem de todas as turmas anteriores', async () => {
  const fake = fakeEnvironment();
  fake.turmas.set('duplicate', { nome: 'Turma Duplicada', ativo: true, catequistaIds: [], crismandoIds: ['student-a'] });
  fake.turmas.set('destination', { nome: 'Turma Destino', ativo: true, catequistaIds: [], crismandoIds: ['student-b'] });
  const original = globalThis.fetch;
  globalThis.fetch = fake.fetchMock;
  try {
    const denied = await call(fake.env, '/crismando/move', { id: 'student-a', turmaId: 'destination' }, 'cat-token');
    assert.equal(denied.status, 403);
    const moved = await call(fake.env, '/crismando/move', { id: 'student-a', turmaId: 'destination' }, 'coord-token');
    assert.equal(moved.status, 200);
    assert.deepEqual(fake.turmas.get('first').crismandoIds, []);
    assert.deepEqual(fake.turmas.get('duplicate').crismandoIds, []);
    assert.deepEqual(fake.turmas.get('destination').crismandoIds, ['student-b', 'student-a']);
  } finally { globalThis.fetch = original; }
});
