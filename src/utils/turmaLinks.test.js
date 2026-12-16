import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { turmaAssignments } from './turmaLinks.js';

test('identifica crismando vinculado a duas turmas ativas', () => {
  const links = turmaAssignments([
    { id: 'a', nome: 'Turma A', crismandoIds: ['jovem-1'] },
    { id: 'b', nome: 'Turma B', crismandoIds: ['jovem-1'] },
    { id: 'antiga', ativo: false, crismandoIds: ['jovem-1'] },
  ], 'crismando');
  assert.deepEqual(links.get('jovem-1').map(item => item.nome), ['Turma A', 'Turma B']);
});
