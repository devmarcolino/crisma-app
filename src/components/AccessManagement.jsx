import { useEffect, useState } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../firebase';
import { accessApi } from '../utils/accessApi';

export default function AccessManagement() {
  const [users, setUsers] = useState([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('catequista');
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tokens, setTokens] = useState([]);
  const [checkedAt, setCheckedAt] = useState(0);
  useEffect(() => { getDocs(collection(db, 'users')).then(snapshot => setUsers(snapshot.docs.map(item => ({ id: item.id, ...item.data() })))).catch(() => setError('Não foi possível carregar os usuários.')); }, []);
  async function loadTokens() {
    try { setTokens((await accessApi('/tokens', undefined, true, 'GET')).tokens || []); setCheckedAt(Date.now()); }
    catch (cause) { setError(cause.message); }
  }
  async function perform(action, payload, done) {
    setError(''); setBusy(true);
    try { const result = await accessApi(action, payload); if (result.link) setLink(result.link); done?.(); await loadTokens(); }
    catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }
  return <section className="card space-y-4">
    <h2 className="section-title mb-0">Acessos e convites</h2>
    <p className="text-sm text-gray-600">Gere um link individual e envie à pessoa. Ela define a própria senha. O convite dura 48 horas; o link de recuperação dura 1 hora.</p>
    <form onSubmit={event => { event.preventDefault(); perform('/invite/create', { email, role }, () => setEmail('')); }} className="grid gap-3 rounded-xl bg-gray-50 p-4 sm:grid-cols-[1fr_auto_auto] sm:items-end">
      <label className="text-sm font-medium">E-mail do convidado<input type="email" required value={email} onChange={event => setEmail(event.target.value)} className="input-field mt-1" /></label>
      <label className="text-sm font-medium">Função<select value={role} onChange={event => setRole(event.target.value)} className="input-field mt-1"><option value="catequista">Catequista</option><option value="coordenacao">Coordenação</option></select></label>
      <button disabled={busy} className="btn-primary min-h-11">Gerar convite</button>
    </form>
    {link && <div className="rounded-lg border border-gold-300 bg-gold-50 p-3"><p className="mb-1 text-sm font-semibold">Link gerado</p><input readOnly value={link} aria-label="Link gerado" className="input-field mb-2 text-xs" /><button type="button" onClick={() => navigator.clipboard.writeText(link)} className="btn-secondary min-h-11">Copiar link</button></div>}
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <div><button type="button" onClick={loadTokens} className="btn-secondary min-h-11 text-xs">Ver convites e links</button>{tokens.length > 0 && <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto">{tokens.map(item => <li key={item.token_hash} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 p-2 text-xs"><span>{item.kind === 'invite' ? 'Convite' : 'Recuperação'} · {item.email} · {item.used_at ? 'Usado' : item.revoked_at ? 'Revogado' : item.expires_at * 1000 <= checkedAt ? 'Expirado' : 'Pendente'}</span>{!item.used_at && !item.revoked_at && item.expires_at * 1000 > checkedAt && <button type="button" disabled={busy} onClick={() => perform('/token/revoke', { hash: item.token_hash })} className="text-red-700 underline">Revogar</button>}</li>)}</ul>}</div>
    <h3 className="font-semibold text-navy-700">Usuários cadastrados</h3>
    <ul className="space-y-2">{users.map(person => <li key={person.id} className="rounded-xl bg-gray-50 p-3"><div className="mb-2"><p className="font-medium">{person.nome || 'Sem nome'} {person.ativo === false && <span className="text-xs text-red-700">· Desativado</span>}</p><p className="text-xs text-gray-600">{person.email}</p></div><div className="flex flex-wrap items-center gap-2"><select aria-label={`Função de ${person.nome}`} value={person.role || 'catequista'} disabled={busy} onChange={event => { const next = event.target.value; perform('/user/manage', { uid: person.id, action: 'role', role: next }, () => setUsers(items => items.map(item => item.id === person.id ? { ...item, role: next } : item))); }} className="input-field w-auto min-h-11"><option value="catequista">Catequista</option><option value="coordenacao">Coordenação</option></select><button type="button" disabled={busy || person.ativo === false} onClick={() => perform('/reset/create', { uid: person.id, email: person.email })} className="btn-secondary min-h-11 text-xs">Gerar recuperação</button><button type="button" disabled={busy} onClick={() => { const action = person.ativo === false ? 'enable' : 'disable'; if (action === 'disable' && !window.confirm(`Desativar o acesso de ${person.nome}?`)) return; perform('/user/manage', { uid: person.id, action }, () => setUsers(items => items.map(item => item.id === person.id ? { ...item, ativo: action === 'enable' } : item))); }} className="btn-secondary min-h-11 text-xs">{person.ativo === false ? 'Reativar' : 'Desativar'}</button></div></li>)}</ul>
  </section>;
}
