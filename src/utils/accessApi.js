import { auth } from '../firebase';

const baseUrl = import.meta.env.VITE_ACCESS_API_URL;

export async function accessApi(path, payload, authenticated = true, method = 'POST') {
  if (!baseUrl) throw new Error('Serviço de convites ainda não configurado.');
  const token = authenticated ? await auth.currentUser?.getIdToken() : null;
  if (authenticated && !token) throw new Error('Entre novamente para continuar.');
  const response = await fetch(`${baseUrl.replace(/\/$/, '')}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(method === 'GET' ? {} : { body: JSON.stringify(payload) })
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Não foi possível concluir a operação.');
  return body;
}
