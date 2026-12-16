const encode = new TextEncoder();
const url64 = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const esc = encodeURIComponent;
let cached = null;
let cachedUntil = 0;

export async function accessToken(env) {
  if (cached && Date.now() < cachedUntil) return cached;
  const service = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON || '{}');
  if (service.project_id !== env.FIREBASE_PROJECT_ID || !service.private_key || !service.client_email) throw new Error('Serviço não configurado.');
  const time = Math.floor(Date.now() / 1000);
  const header = url64(encode.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const payload = url64(encode.encode(JSON.stringify({ iss: service.client_email, scope: 'https://www.googleapis.com/auth/cloud-platform', aud: 'https://oauth2.googleapis.com/token', iat: time, exp: time + 3600 })));
  const der = Uint8Array.from(atob(service.private_key.replace(/-----[^-]+-----|\s/g, '')), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const signature = url64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encode.encode(`${header}.${payload}`))));
  const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${header}.${payload}.${signature}` }) });
  if (!response.ok) throw new Error('Falha na autenticação do serviço.');
  cached = (await response.json()).access_token;
  cachedUntil = Date.now() + 50 * 60 * 1000;
  return cached;
}

async function requestJson(url, method, body, bearer) {
  const response = await fetch(url, { method, headers: { Authorization: `Bearer ${bearer}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (data.error?.message?.includes('EMAIL_EXISTS')) throw new Error('Este e-mail já possui uma conta.');
    throw new Error('Serviço Google indisponível.');
  }
  return data;
}

export const authAdmin = (env, suffix, body, bearer) => requestJson(`https://identitytoolkit.googleapis.com/v1/projects/${esc(env.FIREBASE_PROJECT_ID)}/accounts${suffix}?key=${esc(env.FIREBASE_API_KEY)}`, 'POST', body, bearer);
const profileUrl = (env, uid) => `https://firestore.googleapis.com/v1/projects/${esc(env.FIREBASE_PROJECT_ID)}/databases/(default)/documents/users/${esc(uid)}`;
const value = text => ({ stringValue: String(text) });
export async function getProfile(env, uid, bearer) {
  const response = await fetch(profileUrl(env, uid), { headers: { Authorization: `Bearer ${bearer}` } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Não foi possível consultar o perfil.');
  const fields = (await response.json()).fields || {};
  return { uid, nome: fields.nome?.stringValue || '', email: fields.email?.stringValue || '', role: fields.role?.stringValue || '', ativo: fields.ativo?.booleanValue !== false };
}
export async function putProfile(env, uid, profile, bearer) {
  const fields = { nome: value(profile.nome), email: value(profile.email), role: value(profile.role), ativo: { booleanValue: profile.ativo } };
  const mask = Object.keys(fields).map(key => `updateMask.fieldPaths=${key}`).join('&');
  await requestJson(`${profileUrl(env, uid)}?${mask}`, 'PATCH', { fields }, bearer);
}
export async function requireActiveUser(request, env, bearer) {
  const match = /^Bearer (\S+)$/.exec(request.headers.get('Authorization') || '');
  if (!match) throw new Error('Acesso não autorizado.');
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${esc(env.FIREBASE_API_KEY)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: match[1] }) });
  if (!response.ok) throw new Error('Sessão inválida.');
  const authUser = (await response.json()).users?.[0];
  if (!authUser?.localId || authUser.disabled) throw new Error('Sessão inválida.');
  const profile = await getProfile(env, authUser.localId, bearer);
  if (!profile?.ativo || !['coordenacao', 'catequista'].includes(profile.role)) throw new Error('Acesso não autorizado.');
  return profile;
}
export async function requireCoordinator(request, env, bearer) {
  const profile = await requireActiveUser(request, env, bearer);
  if (profile.role !== 'coordenacao') throw new Error('Acesso restrito à coordenação.');
  return profile;
}
export async function hasOtherCoordinator(env, uid, bearer) {
  let pageToken = '';
  do {
    const url = `https://firestore.googleapis.com/v1/projects/${esc(env.FIREBASE_PROJECT_ID)}/databases/(default)/documents/users?pageSize=100${pageToken ? `&pageToken=${esc(pageToken)}` : ''}`;
    const response = await fetch(url, { headers: { Authorization: `Bearer ${bearer}` } });
    if (!response.ok) throw new Error('Não foi possível verificar a coordenação.');
    const page = await response.json();
    if ((page.documents || []).some(item => item.name.split('/').pop() !== uid && item.fields?.role?.stringValue === 'coordenacao' && item.fields?.ativo?.booleanValue !== false)) return true;
    pageToken = page.nextPageToken || '';
  } while (pageToken);
  return false;
}

const collectionUrl = env => `https://firestore.googleapis.com/v1/projects/${esc(env.FIREBASE_PROJECT_ID)}/databases/(default)/documents/turmas`;
const parseTurma = item => ({
  id: item.name.split('/').pop(),
  nome: item.fields?.nome?.stringValue || '',
  sala: item.fields?.sala?.stringValue || '',
  catequistasNomes: (item.fields?.catequistasNomes?.arrayValue?.values || []).map(value => value.stringValue),
  catequistaNome: item.fields?.catequistaNome?.stringValue || '',
  ativo: item.fields?.ativo?.booleanValue !== false,
  catequistaId: item.fields?.catequistaId?.stringValue || '',
  catequistaIds: (item.fields?.catequistaIds?.arrayValue?.values || []).map(value => value.stringValue),
  crismandoIds: (item.fields?.crismandoIds?.arrayValue?.values || []).map(value => value.stringValue),
});

const studentFields = [
  'nome', 'dataNascimento', 'telefone', 'nomePais', 'dataCadastro', 'cicloAno',
  'batismo', 'primeiraComunhao', 'docsPadrinhos', 'comprovanteResidencia',
  'lgpdAssinado', 'sacramentoBatismo', 'sacramentoPrimeiraComunhao', 'sacramentoCrisma', 'ativo',
];
const firestoreValue = value => value?.stringValue ?? value?.booleanValue ?? (value?.integerValue == null ? null : Number(value.integerValue));

export async function listStudentsForCatechist(env, ids, bearer) {
  if (!ids.length) return [];
  const items = [];
  let pageToken = '';
  const base = `https://firestore.googleapis.com/v1/projects/${esc(env.FIREBASE_PROJECT_ID)}/databases/(default)/documents/crismandos`;
  do {
    const page = await requestJson(`${base}?pageSize=100${pageToken ? `&pageToken=${esc(pageToken)}` : ''}`, 'GET', undefined, bearer);
    items.push(...(page.documents || []));
    pageToken = page.nextPageToken || '';
  } while (pageToken);
  const allowed = new Set(ids);
  return items.filter(item => allowed.has(item.name.split('/').pop()) && item.fields?.ativo?.booleanValue !== false).map(item => ({
    id: item.name.split('/').pop(),
    ...Object.fromEntries(studentFields.map(key => [key, firestoreValue(item.fields?.[key])])),
    nome: item.fields?.nome?.stringValue || '',
    hasFicha: Boolean(item.fields?.fichaUrl?.stringValue?.trim()),
  }));
}
export async function listTurmas(env, bearer) {
  const items = [];
  let pageToken = '';
  do {
    const page = await requestJson(`${collectionUrl(env)}?pageSize=100${pageToken ? `&pageToken=${esc(pageToken)}` : ''}`, 'GET', undefined, bearer);
    items.push(...(page.documents || []).map(parseTurma));
    pageToken = page.nextPageToken || '';
  } while (pageToken);
  return items;
}
export async function writeTurma(env, id, data, bearer) {
  const fields = {
    nome: value(data.nome), sala: value(data.sala),
    catequistaIds: { arrayValue: { values: data.catequistaIds.map(value) } },
    crismandoIds: { arrayValue: { values: data.crismandoIds.map(value) } },
    catequistasNomes: { arrayValue: { values: data.catequistasNomes.map(value) } },
    catequistaNome: value(data.catequistasNomes.join(', ')),
    ativo: { booleanValue: true },
    updatedAt: value(new Date().toISOString()),
  };
  const mask = [...Object.keys(fields), 'catequistaId'].map(key => `updateMask.fieldPaths=${esc(key)}`).join('&');
  const target = id ? `${collectionUrl(env)}/${esc(id)}` : collectionUrl(env);
  return requestJson(id ? `${target}?${mask}` : target, id ? 'PATCH' : 'POST', { fields }, bearer);
}
export async function disableTurma(env, id, actorUid, bearer) {
  const fields = { ativo: { booleanValue: false }, desativadoEm: value(new Date().toISOString()), desativadoPor: value(actorUid) };
  const mask = Object.keys(fields).map(key => `updateMask.fieldPaths=${esc(key)}`).join('&');
  await requestJson(`${collectionUrl(env)}/${esc(id)}?${mask}`, 'PATCH', { fields }, bearer);
}

export async function crismandoIsActive(env, id, bearer) {
  const url = `https://firestore.googleapis.com/v1/projects/${esc(env.FIREBASE_PROJECT_ID)}/databases/(default)/documents/crismandos/${esc(id)}`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${bearer}` } });
  if (response.status === 404) return false;
  if (!response.ok) throw new Error('Não foi possível consultar o crismando.');
  return (await response.json()).fields?.ativo?.booleanValue !== false;
}

export async function moveCrismando(env, id, destinationId, turmas, bearer) {
  const base = `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
  const writes = turmas.filter(turma => turma.ativo && (turma.crismandoIds.includes(id) || turma.id === destinationId)).map(turma => {
    const ids = turma.crismandoIds.filter(memberId => memberId !== id);
    if (turma.id === destinationId) ids.push(id);
    return {
      update: { name: `${base}/turmas/${turma.id}`, fields: {
        crismandoIds: { arrayValue: { values: ids.map(value) } },
        updatedAt: value(new Date().toISOString()),
      } },
      updateMask: { fieldPaths: ['crismandoIds', 'updatedAt'] },
      currentDocument: { exists: true },
    };
  });
  if (!writes.length) return;
  await requestJson(`https://firestore.googleapis.com/v1/${base}:commit`, 'POST', { writes }, bearer);
}
