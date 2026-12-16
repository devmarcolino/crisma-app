import { useEffect, useState } from 'react';
import { collection, onSnapshot, getDocs } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import { Plus, Edit2, Trash2, X, Users, BookOpen, ChevronDown, ChevronUp, AlertTriangle } from 'lucide-react';
import { catequistaIds, recordAlertCounts, turmaAssignments } from '../utils/turmaLinks';
import { accessApi } from '../utils/accessApi';
import RecordAlerts from '../components/RecordAlerts';
export default function Turmas() {
  const { isCoordenacao, user } = useAuth();
  const [turmas,setTurmas]=useState([]); const [crismandos,setCrismandos]=useState([]); const [allUsers,setAllUsers]=useState([]); const [showForm,setShowForm]=useState(false); const [form,setForm]=useState({nome:'',sala:'',catequistaIds:[],crismandoIds:[]}); const [editId,setEditId]=useState(null); const [expandido,setExpandido]=useState(null); const [saving,setSaving]=useState(false); const [busca,setBusca]=useState(''); const [error,setError]=useState('');
  useEffect(()=>{
    let active = true;
    if (!isCoordenacao) {
      accessApi('/me/overview', null, true, 'GET').then(data=>{if(active){setTurmas(data.turmas);setCrismandos(data.crismandos);}}).catch(()=>{if(active)setError('Não foi possível carregar suas turmas.');});
      return()=>{active=false;};
    }
    const u1=onSnapshot(collection(db,'turmas'),snap=>setTurmas(snap.docs.map(d=>({id:d.id,...d.data()})).filter(t=>t.ativo!==false)));
    const u2=onSnapshot(collection(db,'crismandos'),snap=>setCrismandos(snap.docs.map(d=>({id:d.id,...d.data()})).filter(c=>c.ativo!==false)));
    getDocs(collection(db,'users')).then(snap=>{if(active)setAllUsers(snap.docs.map(d=>({id:d.id,...d.data()})));});
    return()=>{active=false;u1();u2();};
  },[isCoordenacao]);
  const vis=isCoordenacao?turmas:turmas.filter(t=>catequistaIds(t).includes(user?.uid));
  const alunoAssignments = turmaAssignments(turmas, 'crismando');
  const catAssignments = turmaAssignments(turmas, 'catequista');
  const available = (id, links, selected = []) => selected.includes(id) || !links.get(id)?.some(t => t.id !== editId);
  const duplicateStudents = crismandos.filter(c => (alunoAssignments.get(c.id)?.length || 0) > 1);
  const duplicateCatechists = allUsers.filter(person => (catAssignments.get(person.id)?.length || 0) > 1);
  const revealTurma = id => {
    setExpandido(id);
    requestAnimationFrame(() => document.getElementById(`turma-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  };
  const openForm=(t=null)=>{if(t){setForm({nome:t.nome||'',sala:t.sala||'',catequistaIds:catequistaIds(t),crismandoIds:t.crismandoIds||[]});setEditId(t.id);}else{setForm({nome:'',sala:'',catequistaIds:[],crismandoIds:[]});setEditId(null);}setBusca('');setError('');setShowForm(true);};
  const togCat=id=>setForm(f=>({...f,catequistaIds:f.catequistaIds.includes(id)?f.catequistaIds.filter(x=>x!==id):[...f.catequistaIds,id]}));
  const togAluno=id=>setForm(f=>({...f,crismandoIds:f.crismandoIds.includes(id)?f.crismandoIds.filter(x=>x!==id):[...f.crismandoIds,id]}));
  const handleSave=async()=>{if(!form.nome.trim()){setError('Informe o nome da turma.');return;}setSaving(true);setError('');try{await accessApi('/turma/save',{id:editId,...form});setShowForm(false);}catch(cause){setError(cause.message);}finally{setSaving(false);}};
  const filtAlunos=crismandos.filter(c=>available(c.id,alunoAssignments,form.crismandoIds) && c.nome.toLowerCase().includes(busca.toLowerCase()));
  return (
    <div className="p-6 max-w-4xl mx-auto space-y-5">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-bold text-navy-700">Turmas</h1>{isCoordenacao&&<button onClick={()=>openForm()} className="btn-primary"><Plus size={16}/>Nova Turma</button>}</div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {isCoordenacao && duplicateStudents.length > 0 && <section role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><h2 className="font-semibold">Crismandos em mais de uma turma ({duplicateStudents.length})</h2><ul className="mt-2 space-y-2">{duplicateStudents.map(student => <li key={student.id}><strong>{student.nome}</strong> — {alunoAssignments.get(student.id).map(t => <button key={t.id} type="button" onClick={() => revealTurma(t.id)} className="mr-2 font-medium underline underline-offset-2 hover:text-navy-700">{t.nome}</button>)}</li>)}</ul><p className="mt-2">Abra uma das turmas para remover o vínculo incorreto.</p></section>}
      {isCoordenacao && duplicateCatechists.length > 0 && <section role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"><h2 className="font-semibold">Catequistas em mais de uma turma ({duplicateCatechists.length})</h2><ul className="mt-2 space-y-1">{duplicateCatechists.map(person => <li key={person.id}><strong>{person.nome}</strong> — {catAssignments.get(person.id).map(t => t.nome).join(', ')}</li>)}</ul></section>}
      {vis.length===0&&<div className="card text-center py-12"><BookOpen size={36} className="text-gray-300 mx-auto mb-2"/><p className="text-gray-400">Nenhuma turma.</p></div>}
      <div className="space-y-3">{vis.map(t=>{const membros=crismandos.filter(c=>t.crismandoIds?.includes(c.id));const pending=recordAlertCounts(membros);const isOpen=expandido===t.id;const nomes=t.catequistasNomes?.join(', ')||t.catequistaNome||'—';const duplicateMembers=membros.filter(c=>(alunoAssignments.get(c.id)?.length||0)>1);return(
        <div key={t.id} id={`turma-${t.id}`} className="card p-0 overflow-visible">
          <div className="flex items-center gap-3 px-4 py-4 cursor-pointer hover:bg-gray-50" onClick={()=>setExpandido(isOpen?null:t.id)}>
            <div className="w-10 h-10 bg-navy-100 rounded-lg flex items-center justify-center shrink-0"><BookOpen size={18} className="text-navy-600"/></div>
            <div className="flex-1 min-w-0"><p className="font-semibold text-navy-800">{t.nome}</p><p className="text-xs text-gray-500 truncate">Sala: {t.sala||'—'} · {nomes}</p>{duplicateMembers.length > 0 && <p className="mt-1 text-xs font-semibold text-amber-800">{duplicateMembers.length} crismando{duplicateMembers.length !== 1 ? 's' : ''} em outra turma</p>}</div>
            <div className="flex items-center gap-2 shrink-0">{(pending.withoutFicha > 0 || pending.withMissingDocuments > 0 || pending.withoutLgpd > 0) && <details className="relative" onClick={event => event.stopPropagation()}><summary className="flex min-h-9 min-w-9 list-none cursor-pointer items-center justify-center rounded-lg border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 [&::-webkit-details-marker]:hidden" aria-label={`Ver pendências da turma ${t.nome}`}><AlertTriangle size={17}/></summary><div className="absolute right-0 z-10 mt-2 w-60 rounded-xl border border-amber-200 bg-white p-3 text-xs text-gray-800 shadow-lg"><p className="mb-2 font-semibold">Pendências da turma</p>{pending.withoutFicha > 0 && <p>{pending.withoutFicha} sem link da ficha</p>}{pending.withMissingDocuments > 0 && <p>{pending.withMissingDocuments} com documentos pendentes</p>}{pending.withoutLgpd > 0 && <p>{pending.withoutLgpd} com termo LGPD pendente</p>}</div></details>}<span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-700 gap-1"><Users size={11}/>{membros.length}</span>{isOpen?<ChevronUp size={14} className="text-gray-400"/>:<ChevronDown size={14} className="text-gray-400"/>}</div>
          </div>
          {isOpen&&<div className="border-t border-gray-100 px-4 py-4 bg-gray-50">
            {membros.length===0?<p className="text-sm text-gray-400">Nenhum crismando vinculado.</p>:<div className="grid grid-cols-1 sm:grid-cols-2 gap-2">{membros.map(m=>{const otherTurmas=(alunoAssignments.get(m.id)||[]).filter(item=>item.id!==t.id);return <div key={m.id} className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${otherTurmas.length ? 'border-amber-300 bg-amber-50' : 'border-gray-100 bg-white'}`}><div className="w-7 h-7 shrink-0 rounded-full bg-navy-100 flex items-center justify-center text-xs font-bold text-navy-700">{m.nome[0].toUpperCase()}</div><div className="min-w-0 flex-1"><span className="block font-medium">{m.nome}</span>{otherTurmas.length > 0 && <span className="block text-xs font-semibold text-amber-900">Também em: {otherTurmas.map(item=>item.nome).join(', ')}</span>}<div className="mt-1.5"><RecordAlerts crismando={m}/></div></div></div>})}</div>}
            {isCoordenacao&&<div className="flex gap-2 mt-4"><button onClick={()=>openForm(t)} className="btn-secondary text-xs py-1.5 px-3"><Edit2 size={13}/>Editar</button><button onClick={async()=>{if(confirm('Desativar turma? O histórico será preservado.')){try{await accessApi('/turma/disable',{id:t.id});}catch(cause){setError(cause.message);}}}} className="btn-danger text-xs py-1.5 px-3"><Trash2 size={13}/>Desativar</button></div>}
          </div>}
        </div>);
      })}</div>
      {showForm&&<div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 overflow-y-auto"><div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg my-8">
        <div className="flex items-center justify-between px-6 py-4 border-b"><h2 className="font-bold text-navy-700">{editId?'Editar':'Nova'} Turma</h2><button onClick={()=>setShowForm(false)} className="text-gray-400"><X size={18}/></button></div>
        <div className="px-6 py-5 space-y-4">
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <div><label className="block text-xs font-medium text-gray-600 mb-1">Nome *</label><input value={form.nome} onChange={e=>setForm({...form,nome:e.target.value})} className="input-field" placeholder="Ex: Turma Alfa"/></div>
          <div><label className="block text-xs font-medium text-gray-600 mb-1">Sala</label><input value={form.sala} onChange={e=>setForm({...form,sala:e.target.value})} className="input-field" placeholder="Ex: Sala 3"/></div>
          <div><label className="block text-xs font-medium text-gray-600 mb-2">Catequistas ({form.catequistaIds.length} selecionado{form.catequistaIds.length!==1?'s':''})</label>
            <div className="border border-gray-200 rounded-lg divide-y max-h-36 overflow-y-auto">{allUsers.filter(u=>u.ativo !== false && available(u.id,catAssignments,form.catequistaIds)).map(u=><label key={u.id} className="flex items-center gap-3 px-3 py-2 hover:bg-gray-50 cursor-pointer"><input type="checkbox" checked={form.catequistaIds.includes(u.id)} onChange={()=>togCat(u.id)} className="accent-navy-600"/><span className="text-sm flex-1">{u.nome}</span><span className={`text-xs px-1.5 py-0.5 rounded-full ${u.role==='coordenacao'?'bg-gold-100 text-gold-700':'bg-navy-100 text-navy-600'}`}>{u.role==='coordenacao'?'Coord.':'Cat.'}</span></label>)}</div>
          </div>
          <div><label className="block text-xs font-medium text-gray-600 mb-2">Crismandos ({form.crismandoIds.length})</label>
            <input value={busca} onChange={e=>setBusca(e.target.value)} placeholder="Buscar..." className="input-field mb-2"/>
            <div className="max-h-48 overflow-y-auto border border-gray-200 rounded-lg divide-y">{filtAlunos.map(c=>{const others=(alunoAssignments.get(c.id)||[]).filter(t=>t.id!==editId);return <label key={c.id} className={`flex min-h-11 items-center gap-3 px-3 py-2 hover:bg-gray-50 cursor-pointer ${others.length ? 'bg-amber-50' : ''}`}><input type="checkbox" checked={form.crismandoIds.includes(c.id)} onChange={()=>togAluno(c.id)} className="accent-navy-600"/><span className="text-sm">{c.nome}{others.length > 0 && <span className="block text-xs font-semibold text-amber-900">Também em: {others.map(t=>t.nome).join(', ')}</span>}</span></label>})}</div>
          </div>
        </div>
        <div className="flex justify-end gap-2 px-6 py-4 border-t"><button onClick={()=>setShowForm(false)} className="btn-secondary">Cancelar</button><button onClick={handleSave} disabled={saving} className="btn-primary">{saving?'Salvando...':(editId?'Salvar':'Criar')}</button></div>
      </div></div>}
    </div>
  );
}
