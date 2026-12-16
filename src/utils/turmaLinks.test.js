import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { recordAlertCounts, recordAlerts, turmaAssignments } from './turmaLinks.js';

test('identifica crismando vinculado a duas turmas ativas', () => {
  const links = turmaAssignments([
    { id: 'a', nome: 'Turma A', crismandoIds: ['jovem-1'] },
    { id: 'b', nome: 'Turma B', crismandoIds: ['jovem-1'] },
    { id: 'antiga', ativo: false, crismandoIds: ['jovem-1'] },
  ], 'crismando');
  assert.deepEqual(links.get('jovem-1').map(item => item.nome), ['Turma A', 'Turma B']);
});

test('distingue ficha sem link, documentos faltantes e termo pendente', () => {
  const record = {
    fichaUrl: '   ', batismo: true, primeiraComunhao: false,
    docsPadrinhos: true, comprovanteResidencia: false, lgpdAssinado: false,
  };
  assert.deepEqual(recordAlerts(record).map(item => item.id), [
    'ficha', 'primeiraComunhao', 'comprovanteResidencia', 'lgpd',
  ]);
  assert.deepEqual(recordAlertCounts([record, {
    fichaUrl: 'https://drive.google.com/file/d/example', batismo: true,
    primeiraComunhao: true, docsPadrinhos: true, comprovanteResidencia: true, lgpdAssinado: true,
  }]), { withoutFicha: 1, withMissingDocuments: 1, withoutLgpd: 1 });
});
