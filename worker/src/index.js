import { accessToken, authAdmin, getProfile, putProfile, requireActiveUser, requireCoordinator, hasOtherCoordinator, listTurmas, listStudentsForCatechist, writeTurma, disableTurma, crismandoIsActive, moveCrismando } from './google.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const fail = (message, status = 400) => json({ error: message }, status);
const clock = () => Math.floor(Date.now() / 1000);
const emailOk = email => typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const normalize = value => String(value || '').trim().toLowerCase();
const b64url = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const randomToken = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
const hash = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))).map(byte => byte.toString(16).padStart(2, '0')).join('');

async function createLink(env, kind, actor, input, bearer) {
  const email = normalize(input.email);
  if (!emailOk(email)) return fail('Informe um e-mail válido.');
  if (kind === 'invite' && !['coordenacao', 'catequista'].includes(input.role)) return fail('Função inválida.');
  let uid = null;
  if (kind === 'reset') {
    uid = String(input.uid || '');
    const profile = await getProfile(env, uid, bearer);
    if (!profile?.ativo || normalize(profile.email) !== email) return fail('Usuário não encontrado.', 404);
  }
  const token = randomToken();
  const created = clock();
  const expires = created + (kind === 'invite' ? 48 : 1) * 3600;
  await env.DB.prepare('INSERT INTO access_tokens (token_hash,kind,email,target_uid,role,created_by,created_at,expires_at) VALUES (?,?,?,?,?,?,?,?)').bind(await hash(token), kind, email, uid, kind === 'invite' ? input.role : null, actor.uid, created, expires).run();
  return json({ link: `${env.APP_ORIGIN}/${kind === 'invite' ? 'convite' : 'recuperar-senha'}?token=${encodeURIComponent(token)}`, expiresAt: new Date(expires * 1000).toISOString() }, 201);
}

async function acceptLink(env, kind, input, bearer) {
  const token = String(input.token || '');
  const password = String(input.password || '');
  if (!/^[A-Za-z0-9_-]{43}$/.test(token) || password.length < 10 || password.length > 128) return fail('Link inválido ou senha fora do limite de 10 a 128 caracteres.');
  const digest = await hash(token);
  const row = await env.DB.prepare('SELECT * FROM access_tokens WHERE token_hash=? AND kind=?').bind(digest, kind).first();
  if (!row || row.used_at || row.revoked_at || row.expires_at <= clock()) return fail('Link inválido, expirado ou já utilizado.', 410);
  const nome = String(input.nome || '').trim();
  if (kind === 'invite' && (nome.length < 2 || nome.length > 120)) return fail('Informe um nome de 2 a 120 caracteres.');
  const claimed = await env.DB.prepare('UPDATE access_tokens SET used_at=? WHERE token_hash=? AND used_at IS NULL AND revoked_at IS NULL AND expires_at>?').bind(clock(), digest, clock()).run();
  if (claimed.meta.changes !== 1) return fail('Link já utilizado.', 410);
  if (kind === 'reset') {
    await authAdmin(env, ':update', { localId: row.target_uid, password, validSince: String(clock()) }, bearer);
  } else {
    const created = await authAdmin(env, '', { email: row.email, password, displayName: nome, emailVerified: false }, bearer);
    try { await putProfile(env, created.localId, { nome, email: row.email, role: row.role, ativo: true }, bearer); }
    catch (cause) {
      await authAdmin(env, ':delete', { localId: created.localId }, bearer).catch(() => {});
      throw cause;
    }
  }
  return json({ ok: true });
}

async function rateLimited(env, request, path) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const bucket = `${path}:${ip}:${Math.floor(clock() / 60)}`;
  await env.DB.prepare('INSERT INTO rate_limits (bucket,count,expires_at) VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET count=count+1').bind(bucket, clock() + 120).run();
  const result = await env.DB.prepare('SELECT count FROM rate_limits WHERE bucket=?').bind(bucket).first();
  return result.count > 10;
}

async function manageUser(env, actor, input, bearer) {
  const holder = randomToken();
  const lock = await env.DB.prepare("INSERT INTO management_lock (name,holder,expires_at) VALUES ('users',?,?) ON CONFLICT(name) DO UPDATE SET holder=excluded.holder,expires_at=excluded.expires_at WHERE management_lock.expires_at<?").bind(holder, clock() + 30, clock()).run();
  if (lock.meta.changes !== 1) return fail('Outra alteração de usuário está em andamento. Tente novamente.', 409);
  try { return await manageUserLocked(env, actor, input, bearer); }
  finally { await env.DB.prepare("DELETE FROM management_lock WHERE name='users' AND holder=?").bind(holder).run(); }
}

async function manageUserLocked(env, actor, input, bearer) {
  const uid = String(input.uid || '');
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return fail('Usuário inválido.');
  const profile = await getProfile(env, uid, bearer);
  if (!profile) return fail('Usuário não encontrado.', 404);
  const action = input.action;
  if (action === 'role') {
    if (!['coordenacao', 'catequista'].includes(input.role)) return fail('Função inválida.');
    if (profile.role === 'coordenacao' && input.role !== 'coordenacao' && !await hasOtherCoordinator(env, uid, bearer)) return fail('É preciso manter ao menos um coordenador.');
    await putProfile(env, uid, { ...profile, role: input.role }, bearer);
  } else if (action === 'disable' || action === 'enable') {
    if (action === 'disable' && profile.role === 'coordenacao' && !await hasOtherCoordinator(env, uid, bearer)) return fail('É preciso manter ao menos um coordenador.');
    await authAdmin(env, ':update', { localId: uid, disableUser: action === 'disable', validSince: String(clock()) }, bearer);
    await putProfile(env, uid, { ...profile, ativo: action === 'enable' }, bearer);
  } else return fail('Ação inválida.');
  await env.DB.prepare('INSERT INTO access_audit (actor_uid,target_uid,action,created_at) VALUES (?,?,?,?)').bind(actor.uid, uid, action === 'role' ? `role:${input.role}` : action, clock()).run();
  return json({ ok: true });
}

const validId = id => /^[A-Za-z0-9_-]{1,128}$/.test(id);
const validIds = ids => Array.isArray(ids) && ids.length <= 300 && ids.every(validId) && new Set(ids).size === ids.length;

async function manageTurma(env, actor, input, bearer, disable) {
  const holder = randomToken();
  const lock = await env.DB.prepare("INSERT INTO management_lock (name,holder,expires_at) VALUES ('turmas',?,?) ON CONFLICT(name) DO UPDATE SET holder=excluded.holder,expires_at=excluded.expires_at WHERE management_lock.expires_at<?").bind(holder, clock() + 60, clock()).run();
  if (lock.meta.changes !== 1) return fail('Outra turma está sendo salva. Tente novamente.', 409);
  try {
    const id = input.id == null ? null : String(input.id);
    if (id !== null && !validId(id)) return fail('Turma inválida.');
    const turmas = await listTurmas(env, bearer);
    if (id && !turmas.some(item => item.id === id && item.ativo)) return fail('Turma não encontrada.', 404);
    if (disable) {
      if (!id) return fail('Turma inválida.');
      await disableTurma(env, id, actor.uid, bearer);
      return json({ ok: true });
    }
    const nome = String(input.nome || '').trim();
    const sala = String(input.sala || '').trim();
    const catequistaIds = input.catequistaIds;
    const crismandoIds = input.crismandoIds;
    if (nome.length < 2 || nome.length > 120 || sala.length > 100 || !validIds(catequistaIds) || !validIds(crismandoIds)) return fail('Revise os dados da turma.');
    const others = turmas.filter(item => item.ativo && item.id !== id);
    if (others.some(item => catequistaIds.some(uid => item.catequistaIds.includes(uid) || item.catequistaId === uid))) return fail('Um catequista já pertence a outra turma. Atualize a página.', 409);
    if (others.some(item => crismandoIds.some(uid => item.crismandoIds.includes(uid)))) return fail('Um crismando já pertence a outra turma. Atualize a página.', 409);
    const profiles = await Promise.all(catequistaIds.map(uid => getProfile(env, uid, bearer)));
    if (profiles.some(profile => !profile?.ativo || !['catequista', 'coordenacao'].includes(profile.role))) return fail('Selecione apenas catequistas ativos.');
    const result = await writeTurma(env, id, { nome, sala, catequistaIds, crismandoIds, catequistasNomes: profiles.map(profile => profile.nome) }, bearer);
    return json({ ok: true, id: result.name?.split('/').pop() });
  } finally { await env.DB.prepare("DELETE FROM management_lock WHERE name='turmas' AND holder=?").bind(holder).run(); }
}

async function changeCrismandoTurma(env, actor, input, bearer) {
  const id = String(input.id || '');
  const destinationId = input.turmaId == null || input.turmaId === '' ? null : String(input.turmaId);
  if (!validId(id) || (destinationId && !validId(destinationId))) return fail('Crismando ou turma inválidos.');
  const holder = randomToken();
  const lock = await env.DB.prepare("INSERT INTO management_lock (name,holder,expires_at) VALUES ('turmas',?,?) ON CONFLICT(name) DO UPDATE SET holder=excluded.holder,expires_at=excluded.expires_at WHERE management_lock.expires_at<?").bind(holder, clock() + 60, clock()).run();
  if (lock.meta.changes !== 1) return fail('Outra turma está sendo salva. Tente novamente.', 409);
  try {
    if (!await crismandoIsActive(env, id, bearer)) return fail('Crismando ativo não encontrado.', 404);
    const turmas = await listTurmas(env, bearer);
    if (destinationId && !turmas.some(turma => turma.id === destinationId && turma.ativo)) return fail('Turma ativa não encontrada.', 404);
    await moveCrismando(env, id, destinationId, turmas, bearer);
    await env.DB.prepare('INSERT INTO access_audit (actor_uid,target_uid,action,created_at) VALUES (?,?,?,?)').bind(actor.uid, id, `turma:${destinationId || 'sem_turma'}`, clock()).run();
    return json({ ok: true });
  } finally { await env.DB.prepare("DELETE FROM management_lock WHERE name='turmas' AND holder=?").bind(holder).run(); }
}

export default {
  async scheduled(_event, env) {
    await env.DB.prepare('DELETE FROM rate_limits WHERE expires_at<?').bind(clock()).run();
    await env.DB.prepare('DELETE FROM access_tokens WHERE expires_at<?').bind(clock() - 90 * 86400).run();
  },
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const allowed = origin === env.APP_ORIGIN || (env.DEV_ORIGIN && origin === env.DEV_ORIGIN);
    const cors = allowed ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'POST, OPTIONS, GET', Vary: 'Origin' } : {};
    const finish = response => { for (const [key, value] of Object.entries(cors)) response.headers.set(key, value); return response; };
    if (request.method === 'OPTIONS') return new Response(null, { status: allowed ? 204 : 403, headers: cors });
    if (origin && !allowed) return fail('Origem não autorizada.', 403);
    const path = new URL(request.url).pathname;
    if (request.method === 'GET' && path === '/health') return finish(json({ ok: true }));
    if (!['GET', 'POST'].includes(request.method)) return finish(fail('Rota não encontrada.', 404));
    try {
      if ((path === '/invite/accept' || path === '/reset/accept') && await rateLimited(env, request, path)) return finish(fail('Muitas tentativas. Aguarde um minuto.', 429));
      const raw = request.method === 'POST' ? await request.text() : '{}';
      if (raw.length > (path === '/turma/save' ? 64000 : 4096)) return finish(fail('Requisição muito grande.', 413));
      const input = JSON.parse(raw);
      const bearer = await accessToken(env);
      let response;
      if (path === '/invite/accept') response = await acceptLink(env, 'invite', input, bearer);
      else if (path === '/reset/accept') response = await acceptLink(env, 'reset', input, bearer);
      else if (request.method === 'GET' && path === '/me/overview') {
        const actor = await requireActiveUser(request, env, bearer);
        if (actor.role !== 'catequista') response = fail('Use o acesso de coordenação.', 403);
        else {
          const turmas = (await listTurmas(env, bearer)).filter(turma => turma.ativo && (turma.catequistaId === actor.uid || turma.catequistaIds.includes(actor.uid)));
          const ids = [...new Set(turmas.flatMap(turma => turma.crismandoIds))];
          response = json({ turmas, crismandos: await listStudentsForCatechist(env, ids, bearer) });
        }
      }
      else {
        const actor = await requireCoordinator(request, env, bearer);
        if (request.method === 'GET' && path === '/tokens') {
          const result = await env.DB.prepare('SELECT token_hash,kind,email,role,created_at,expires_at,used_at,revoked_at FROM access_tokens ORDER BY created_at DESC LIMIT 100').all();
          response = json({ tokens: result.results });
        } else if (path === '/token/revoke') {
          const digest = String(input.hash || '');
          if (!/^[a-f0-9]{64}$/.test(digest)) response = fail('Convite inválido.');
          else { await env.DB.prepare('UPDATE access_tokens SET revoked_at=? WHERE token_hash=? AND used_at IS NULL').bind(clock(), digest).run(); response = json({ ok: true }); }
        } else if (path === '/invite/create') response = await createLink(env, 'invite', actor, input, bearer);
        else if (path === '/reset/create') response = await createLink(env, 'reset', actor, input, bearer);
        else if (path === '/user/manage') response = await manageUser(env, actor, input, bearer);
        else if (path === '/turma/save') response = await manageTurma(env, actor, input, bearer, false);
        else if (path === '/turma/disable') response = await manageTurma(env, actor, input, bearer, true);
        else if (path === '/crismando/move') response = await changeCrismandoTurma(env, actor, input, bearer);
        else response = fail('Rota não encontrada.', 404);
      }
      return finish(response);
    } catch (cause) {
      const safe = ['Acesso não autorizado.', 'Sessão inválida.', 'Acesso restrito à coordenação.', 'Este e-mail já possui uma conta.'];
      const message = safe.includes(cause.message) ? cause.message : 'Não foi possível concluir a operação. Tente novamente.';
      return finish(fail(message, message.includes('Acesso') || message.includes('Sessão') ? 403 : 400));
    }
  }
};
