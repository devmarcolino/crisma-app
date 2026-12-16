export function catequistaIds(turma) {
  return [...new Set([...(turma.catequistaIds || []), ...(turma.catequistaId ? [turma.catequistaId] : [])])];
}

export function turmaAssignments(turmas, field) {
  const linked = new Map();
  for (const turma of turmas.filter(item => item.ativo !== false)) {
    const ids = field === 'catequista' ? catequistaIds(turma) : turma.crismandoIds || [];
    for (const id of ids) linked.set(id, [...(linked.get(id) || []), turma]);
  }
  return linked;
}

export const MISSING_DOCUMENTS = [
  ['batismo', 'Certidão de Batismo'],
  ['primeiraComunhao', 'Certidão de 1ª Comunhão'],
  ['docsPadrinhos', 'Documentos dos Padrinhos'],
  ['comprovanteResidencia', 'Comprovante de Residência'],
];

export function missingDocuments(crismando) {
  return MISSING_DOCUMENTS.filter(([key]) => !crismando[key]).map(([, label]) => label);
}

export function recordAlerts(crismando) {
  const alerts = [];
  const hasFicha = typeof crismando.hasFicha === 'boolean' ? crismando.hasFicha : Boolean(crismando.fichaUrl?.trim());
  if (!hasFicha) alerts.push({ id: 'ficha', label: 'Ficha sem link no Drive', shortLabel: 'Ficha não vinculada', tone: 'red' });
  for (const [key, label] of MISSING_DOCUMENTS) {
    if (!crismando[key]) alerts.push({ id: key, label: `Falta ${label}`, shortLabel: label, tone: 'amber' });
  }
  if (!crismando.lgpdAssinado) alerts.push({ id: 'lgpd', label: 'Termo LGPD pendente', shortLabel: 'LGPD pendente', tone: 'amber' });
  return alerts;
}

export function recordAlertCounts(crismandos) {
  return crismandos.reduce((counts, crismando) => {
    const alerts = recordAlerts(crismando);
    if (alerts.some(item => item.id === 'ficha')) counts.withoutFicha++;
    if (alerts.some(item => item.id !== 'ficha' && item.id !== 'lgpd')) counts.withMissingDocuments++;
    if (alerts.some(item => item.id === 'lgpd')) counts.withoutLgpd++;
    return counts;
  }, { withoutFicha: 0, withMissingDocuments: 0, withoutLgpd: 0 });
}
