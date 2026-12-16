import { AlertTriangle } from 'lucide-react';
import { recordAlerts } from '../utils/turmaLinks';

export default function RecordAlerts({ crismando }) {
  const alerts = recordAlerts(crismando);
  if (!alerts.length) return null;
  return <details className="group text-left">
    <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2 text-xs font-semibold text-amber-950 hover:bg-amber-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-600 [&::-webkit-details-marker]:hidden" aria-label={`Ver ${alerts.length} pendências de ${crismando.nome}`}>
      <AlertTriangle size={16} aria-hidden="true"/>
      <span className="sr-only">Ver pendências de {crismando.nome}</span>
      <span aria-hidden="true">{alerts.length}</span>
    </summary>
    <ul className="mt-2 space-y-1 rounded-lg border border-amber-200 bg-white p-2 text-xs text-gray-800 shadow-sm">
      {alerts.map(alert => <li key={alert.id} className="leading-snug">{alert.label}</li>)}
    </ul>
  </details>;
}
