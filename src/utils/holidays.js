import { fallbackHolidays } from './calendar';

const CACHE_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export async function loadHolidays(year, signal) {
  const key = `crisma-holidays-v1-${year}`;
  try {
    const cached = JSON.parse(localStorage.getItem(key) || 'null');
    if (cached?.savedAt > Date.now() - CACHE_AGE_MS && Array.isArray(cached.items)) return { items: cached.items, fallback: false };
  } catch { /* Cache indisponível: buscar novamente. */ }

  try {
    const response = await fetch(`https://brasilapi.com.br/api/feriados/v1/${year}?uf=SP`, { signal });
    if (!response.ok) throw new Error('Feriados indisponíveis');
    const data = await response.json();
    const items = Array.isArray(data) ? data.filter(item => /^\d{4}-\d{2}-\d{2}$/.test(item.date) && typeof item.name === 'string').map(({ date, name }) => ({ date, name })) : [];
    if (!items.length) throw new Error('Lista de feriados vazia');
    try { localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), items })); } catch { /* O app funciona sem cache. */ }
    return { items, fallback: false };
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    return { items: fallbackHolidays(year), fallback: true };
  }
}
