import { recordAlerts } from '../utils/turmaLinks';

const TONES = {
  red: 'border-red-200 bg-red-50 text-red-800',
  amber: 'border-amber-200 bg-amber-50 text-amber-900',
};

export default function RecordAlerts({ crismando, compact = false }) {
  const alerts = recordAlerts(crismando);
  if (!alerts.length) return <span className="text-xs font-medium text-green-700">Nenhuma pendência marcada</span>;
  return <span role="list" aria-label="Pendências do crismando" className="flex flex-wrap gap-1.5">
    {alerts.map(alert => <span role="listitem" key={alert.id} className={`max-w-full rounded-md border px-1.5 py-0.5 text-[11px] font-semibold leading-snug ${TONES[alert.tone]}`}>
      {alert.id === 'ficha' ? '📁 ' : alert.id === 'lgpd' ? '✍️ ' : '⚠️ '}{compact ? alert.shortLabel : alert.label}
    </span>)}
  </span>;
}
