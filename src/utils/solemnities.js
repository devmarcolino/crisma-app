const cache = new Map();

export async function loadSolemnities(year) {
  if (!cache.has(year)) {
    cache.set(year, (async () => {
      const [{ Romcal }, { Brazil_PtBr }] = await Promise.all([import('romcal'), import('@romcal/calendar.brazil')]);
      const calendar = await new Romcal({ localizedCalendar: Brazil_PtBr }).generateCalendar(year);
      return Object.entries(calendar).flatMap(([date, celebrations]) => celebrations
        .filter(item => item.rank === 'SOLEMNITY')
        .map(item => ({ date, name: item.name, rank: item.rank })));
    })());
  }
  return cache.get(year);
}
