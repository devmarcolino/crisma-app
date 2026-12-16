import { useEffect, useState } from 'react';
import { collection, doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import DateField from '../components/DateField';
import { isValidCycleDates } from '../utils/cycle';
import { useAuth } from '../contexts/AuthContext';
import AccessManagement from '../components/AccessManagement';
import { Settings, Save, Calendar, Shield } from 'lucide-react';
import { turmaAssignments } from '../utils/turmaLinks';

export default function Configuracoes() {
  const { isCoordenacao } = useAuth();
  const [form, setForm] = useState({ dataCorte: '', dataCrisma: '', proximaDataCorte: '', cicloStatus: 'em_andamento', avisoAntecedencia: 60 });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [catequistas, setCatequistas] = useState([]);
  const [turmas, setTurmas] = useState([]);
  useEffect(() => {
    if (!isCoordenacao) return;
    getDoc(doc(db, 'config', 'geral')).then(snapshot => { if (snapshot.exists()) setForm(previous => ({ ...previous, ...snapshot.data() })); }).catch(() => setError('Não foi possível carregar as configurações.'));
  }, [isCoordenacao]);
  useEffect(() => {
    if (!isCoordenacao) return;
    const stopUsers = onSnapshot(collection(db, 'users'), snapshot => setCatequistas(snapshot.docs.map(item => ({ id: item.id, ...item.data() })).filter(item => item.ativo !== false && item.role === 'catequista')));
    const stopTurmas = onSnapshot(collection(db, 'turmas'), snapshot => setTurmas(snapshot.docs.map(item => ({ id: item.id, ...item.data() }))));
    return () => { stopUsers(); stopTurmas(); };
  }, [isCoordenacao]);
  const assignments = turmaAssignments(turmas, 'catequista');
  const unassigned = catequistas.filter(item => !assignments.has(item.id));
  if (!isCoordenacao) return <div className="p-6 text-center"><Shield size={40} className="mx-auto mb-3 text-gray-300"/><p className="text-gray-500">Acesso restrito à coordenação.</p></div>;
  const change = (key, value) => setForm(previous => ({ ...previous, [key]: value }));
  async function save(event) {
    event.preventDefault(); setError(''); setMessage('');
    if (!isValidCycleDates(form.dataCorte, form.dataCrisma, form.proximaDataCorte)) { setError('A data da crisma e a próxima data de corte devem ser posteriores à data de corte atual.'); return; }
    setBusy(true);
    try { await setDoc(doc(db, 'config', 'geral'), { dataCorte: form.dataCorte, dataCrisma: form.dataCrisma, proximaDataCorte: form.proximaDataCorte, cicloStatus: form.cicloStatus, avisoAntecedencia: Number(form.avisoAntecedencia) }, { merge: true }); setMessage('Datas salvas.'); }
    catch { setError('Não foi possível salvar as datas. Confira sua conexão.'); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
    <h1 className="flex items-center gap-2 text-2xl font-bold text-navy-700"><Settings size={22}/>Configurações</h1>
    {unassigned.length > 0 && <section className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><h2 className="font-semibold">Catequistas sem turma ({unassigned.length})</h2><p className="mt-1">Vincule em Turmas: {unassigned.map(item => item.nome).join(', ')}.</p><a href="/turmas" className="mt-2 inline-block font-semibold underline">Abrir turmas</a></section>}
    <form onSubmit={save} className="card space-y-4">
      <h2 className="section-title mb-0 flex items-center gap-2"><Calendar size={18} className="text-gold-500"/>Ciclo da crisma</h2>
      <p className="text-sm text-gray-600">Defina as datas do ciclo atual e planeje o próximo.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="min-w-0 text-sm font-medium">Data de corte<DateField value={form.dataCorte} onChange={event => change('dataCorte', event.target.value)} label="Data de corte" className="mt-1"/></label>
        <label className="min-w-0 text-sm font-medium">Data da crisma<DateField value={form.dataCrisma} onChange={event => change('dataCrisma', event.target.value)} label="Data da crisma" className="mt-1"/></label>
      </div>
      <label className="block min-w-0 text-sm font-medium">Próxima data de corte<DateField value={form.proximaDataCorte} onChange={event => change('proximaDataCorte', event.target.value)} label="Próxima data de corte" className="mt-1"/></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">Situação do ciclo<select value={form.cicloStatus} onChange={event => change('cicloStatus', event.target.value)} className="input-field mt-1"><option value="planejado">Planejado</option><option value="em_andamento">Em andamento</option><option value="concluido">Concluído</option></select></label>
        <label className="text-sm font-medium">Avisar antes da crisma<select value={form.avisoAntecedencia} onChange={event => change('avisoAntecedencia', Number(event.target.value))} className="input-field mt-1"><option value={60}>60 dias</option><option value={30}>30 dias</option><option value={7}>7 dias</option></select></label>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-700">{message}</p>}
      <button disabled={busy} className="btn-primary min-h-11"><Save size={16}/>{busy ? 'Salvando...' : 'Salvar datas'}</button>
    </form>
    <AccessManagement />
  </main>;
}
