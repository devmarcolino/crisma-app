import { CalendarDays } from 'lucide-react';

function displayDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return 'Selecionar data';
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}

export default function DateField({ value, onChange, label, className = '', required = false, disabled = false }) {
  return <span className={`relative flex min-h-11 w-full min-w-0 max-w-full items-center overflow-hidden rounded-lg border border-gray-300 bg-white px-3 py-2 text-base text-navy-800 focus-within:border-navy-400 focus-within:ring-2 focus-within:ring-navy-400 ${className}`}>
    <span aria-hidden="true" className={`min-w-0 flex-1 truncate ${value ? '' : 'text-gray-500'}`}>{displayDate(value)}</span>
    <CalendarDays size={18} aria-hidden="true" className="ml-2 shrink-0 text-navy-600"/>
    <input type="date" value={value || ''} onChange={onChange} required={required} disabled={disabled} aria-label={label} className="absolute inset-0 z-10 h-full w-full min-w-0 max-w-full cursor-pointer opacity-0" style={{ fontSize: 16 }}/>
  </span>;
}
