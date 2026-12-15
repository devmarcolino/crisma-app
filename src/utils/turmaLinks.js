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
