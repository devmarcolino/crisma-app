import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { accessApi } from '../utils/accessApi';

export default function AccessLink({ kind }) {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [nome, setNome] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const invite = kind === 'invite';
  async function submit(event) {
    event.preventDefault(); setError('');
    if (!token) { setError('Link inválido. Peça um novo à coordenação.'); return; }
    if (password.length < 10 || password.length > 128) { setError('Use uma senha de 10 a 128 caracteres.'); return; }
    if (password !== confirm) { setError('As senhas não coincidem.'); return; }
    setBusy(true);
    try { await accessApi(invite ? '/invite/accept' : '/reset/accept', { token, nome, password }, false); setDone(true); }
    catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }
  return <main className="login-backdrop flex min-h-screen items-center justify-center p-4"><div className="card w-full max-w-md space-y-4">
    <div className="rounded-xl bg-navy-700 p-2"><img src="/brand-logo.png" alt="Paróquia São João Clímaco" className="brand-mark mx-auto h-28 w-28 object-contain"/></div>
    <h1 className="text-2xl font-bold text-navy-700">{invite ? 'Criar acesso' : 'Nova senha'}</h1>
    {done ? <><p className="text-green-700">{invite ? 'Conta criada.' : 'Senha atualizada.'} Você já pode entrar.</p><Link className="btn-primary inline-flex min-h-11" to="/login">Entrar</Link></> : <form onSubmit={submit} className="space-y-4">
      {invite && <label className="block text-sm font-medium">Seu nome<input required minLength={2} maxLength={120} value={nome} onChange={event => setNome(event.target.value)} className="input-field mt-1" /></label>}
      <label className="block text-sm font-medium">{invite ? 'Crie sua senha' : 'Nova senha'}<input required type="password" minLength={10} maxLength={128} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} className="input-field mt-1" /></label>
      <label className="block text-sm font-medium">Confirme a senha<input required type="password" minLength={10} maxLength={128} autoComplete="new-password" value={confirm} onChange={event => setConfirm(event.target.value)} className="input-field mt-1" /></label>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <button disabled={busy || !token} className="btn-primary min-h-11 w-full">{busy ? 'Aguarde...' : invite ? 'Criar conta' : 'Salvar nova senha'}</button>
    </form>}
  </div></main>;
}
