import { after, before, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';

let env;
const dbFor = uid => uid ? env.authenticatedContext(uid).firestore() : env.unauthenticatedContext().firestore();
before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-crisma-rules', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'users', 'coord'), { nome: 'Coordenação Fictícia', email: 'coord@example.test', role: 'coordenacao', ativo: true });
    await setDoc(doc(db, 'users', 'cat'), { nome: 'Catequista Fictício', email: 'cat@example.test', role: 'catequista', ativo: true });
    await setDoc(doc(db, 'users', 'inactive'), { nome: 'Pessoa Inativa', email: 'inactive@example.test', role: 'catequista', ativo: false });
    await setDoc(doc(db, 'turmas', 'turma-a'), { nome: 'Turma A', catequistaIds: ['cat'], crismandoIds: ['aluno-a'] });
    await setDoc(doc(db, 'turmas', 'turma-b'), { nome: 'Turma B', catequistaIds: [], crismandoIds: ['aluno-b'] });
    await setDoc(doc(db, 'crismandos', 'aluno-a'), { nome: 'Aluno Fictício' });
    await setDoc(doc(db, 'chamadas', 'turma-b_2026-01-04_aluno-b'), { turmaId: 'turma-b', data: '2026-01-04', crismandoId: 'aluno-b', status: 'P' });
  });
});
after(async () => { if (env) await env.cleanup(); });

test('sem sessão ou sem perfil não acessa dados', async () => {
  await assertFails(getDoc(doc(dbFor(), 'crismandos', 'aluno-a')));
  await assertFails(getDoc(doc(dbFor('desconhecido'), 'crismandos', 'aluno-a')));
  await assertFails(getDoc(doc(dbFor('inactive'), 'crismandos', 'aluno-a')));
});
test('coordenação lê e edita dados, mas perfil só muda pelo servidor', async () => {
  await assertSucceeds(getDoc(doc(dbFor('coord'), 'crismandos', 'aluno-a')));
  await assertSucceeds(setDoc(doc(dbFor('coord'), 'crismandos', 'aluno-c'), { nome: 'Outro Aluno Fictício' }));
  await assertFails(updateDoc(doc(dbFor('coord'), 'users', 'cat'), { role: 'coordenacao' }));
  await assertFails(setDoc(doc(dbFor('coord'), 'surpresa', 'x'), { valor: 1 }));
  await assertFails(setDoc(doc(dbFor('coord'), 'turmas', 'nova'), { nome: 'Turma direta' }));
  await assertSucceeds(setDoc(doc(dbFor('coord'), 'solenidades', '2027-01-01'), { date: '2027-01-01', name: 'Maria, Mãe de Deus', preceito: true, updatedAt: '2026-12-15T12:00:00Z', updatedBy: 'coord' }));
});
test('catequista não lê crismandos nem turmas diretamente; apenas o servidor filtra sua turma', async () => {
  await assertFails(getDoc(doc(dbFor('cat'), 'crismandos', 'aluno-a')));
  await assertFails(getDoc(doc(dbFor('cat'), 'crismandos', 'aluno-b')));
  await assertFails(getDocs(collection(dbFor('cat'), 'crismandos')));
  await assertFails(getDoc(doc(dbFor('cat'), 'turmas', 'turma-a')));
  await assertFails(getDoc(doc(dbFor('cat'), 'turmas', 'turma-b')));
  await assertFails(updateDoc(doc(dbFor('cat'), 'crismandos', 'aluno-a'), { nome: 'Alterado' }));
  await assertFails(setDoc(doc(dbFor('cat'), 'config', 'geral'), { dataCorte: '2026-01-01' }));
  await assertFails(getDocs(collection(dbFor('cat'), 'users')));
  await assertFails(setDoc(doc(dbFor('cat'), 'solenidades', '2027-01-01'), { date: '2027-01-01', name: 'Maria, Mãe de Deus', preceito: false, updatedAt: '2026-12-15T12:00:00Z', updatedBy: 'cat' }));
});
test('catequista registra somente a chamada da turma atribuída', async () => {
  await assertSucceeds(setDoc(doc(dbFor('cat'), 'chamadas', 'turma-a_2026-01-04_aluno-a'), { turmaId: 'turma-a', data: '2026-01-04', crismandoId: 'aluno-a', status: 'P' }));
  await assertSucceeds(getDocs(query(collection(dbFor('cat'), 'chamadas'), where('turmaId', '==', 'turma-a'))));
  await assertSucceeds(getDocs(query(collection(dbFor('cat'), 'chamadas'), where('turmaId', '==', 'turma-a'), where('data', '>=', '2026-01-01'), where('data', '<=', '2026-12-31'))));
  await assertFails(setDoc(doc(dbFor('cat'), 'chamadas', 'turma-a_2026-01-11_aluno-b'), { turmaId: 'turma-a', data: '2026-01-11', crismandoId: 'aluno-b', status: 'P' }));
  await assertFails(getDoc(doc(dbFor('cat'), 'chamadas', 'turma-b_2026-01-04_aluno-b')));
  await assertFails(setDoc(doc(dbFor('cat'), 'chamadas', 'turma-b_2026-01-11_aluno-b'), { turmaId: 'turma-b', data: '2026-01-11', crismandoId: 'aluno-b', status: 'P' }));
});
