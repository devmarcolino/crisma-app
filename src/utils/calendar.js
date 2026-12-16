export const SCHEDULE_TYPES = [
  { id: 'padrao', label: 'Cronograma Padrão', shortLabel: 'Padrão', color: '#57351f' },
  { id: 'novos', label: 'Crismandos mais novos', shortLabel: 'Mais novos', color: '#b87324' },
];

export function dateKey(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function monthCells(year, month) {
  const firstWeekday = new Date(year, month, 1, 12).getDay();
  const days = new Date(year, month + 1, 0, 12).getDate();
  const count = Math.ceil((firstWeekday + days) / 7) * 7;
  return Array.from({ length: count }, (_, index) => {
    const day = index - firstWeekday + 1;
    return day >= 1 && day <= days ? { day, date: dateKey(year, month, day), sunday: index % 7 === 0 } : null;
  });
}

export function monthLabel(year, month) {
  return new Date(year, month, 1, 12).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
}

const FIXED_HOLIDAYS = [
  ['01-01', 'Confraternização Universal'],
  ['04-21', 'Tiradentes'],
  ['05-01', 'Dia do Trabalho'],
  ['09-07', 'Independência do Brasil'],
  ['10-12', 'Nossa Senhora Aparecida'],
  ['11-02', 'Finados'],
  ['11-15', 'Proclamação da República'],
  ['11-20', 'Consciência Negra'],
  ['12-25', 'Natal'],
];

export function fallbackHolidays(year) {
  return FIXED_HOLIDAYS.map(([day, name]) => ({ date: `${year}-${day}`, name }));
}
