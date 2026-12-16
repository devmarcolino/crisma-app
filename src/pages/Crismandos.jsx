import { useEffect, useState } from 'react';
import { collection, addDoc, updateDoc, serverTimestamp, doc, onSnapshot, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { normalizeSearch } from '../utils/search';
import { cycleYearForEnrollment } from '../utils/cycle';
import { useAuth } from '../contexts/AuthContext';
import { catequistaIds, turmaAssignments } from '../utils/turmaLinks';
import { accessApi } from '../utils/accessApi';
import RecordAlerts from '../components/RecordAlerts';
import { Plus, Search, Edit2, Trash2, MessageCircle, ExternalLink, X, FileText, ChevronDown, ChevronUp, Users, Filter, Download } from 'lucide-react';

const EMPTY = {
  nome:'', dataNascimento:'', telefone:'', nomePais:'', fichaUrl:'',
  batismo:false, primeiraComunhao:false, docsPadrinhos:false, comprovanteResidencia:false,
  sacramentoBatismo:false, sacramentoPrimeiraComunhao:false, sacramentoCrisma:false,
  lgpdAssinado:false, ativo:true,
};

function phoneMask(v='') {
  v = v.replace(/\D/g,'').slice(0,11);
  if (v.length<=10) return v.replace(/(\d{2})(\d{4})(\d{0,4})/,'($1) $2-$3').replace(/-$/,'');
  return v.replace(/(\d{2})(\d{5})(\d{0,4})/,'($1) $2-$3').replace(/-$/,'');
}

function whatsappUrl(tel, nome) {
  const num = tel.replace(/\D/g,'');
  const full = num.startsWith('55') ? num : '55'+num;
  const msg = encodeURIComponent(`Olá! Sentimos a falta do ${nome} no encontro de hoje da Crisma na Paróquia São João Clímaco. Está tudo bem?`);
  return `https://wa.me/${full}?text=${msg}`;
}

function CB({ label, checked, onChange, warn=false }) {
  return (
    <label className="flex min-h-11 items-center gap-2 cursor-pointer select-none">
      <input type="checkbox" checked={checked} onChange={onChange} className={`h-5 w-5 shrink-0 ${warn ? 'accent-amber-600' : 'accent-navy-600'}`}/>
      <span className="text-sm text-gray-700">{label}</span>
    </label>
  );
}

const FILTROS = [
  { id:'todos',            label:'Todos' },
  { id:'proxima_crisma',   label:'Próxima Crisma' },
  { id:'falta_batismo',    label:'Falta Certidão de Batismo' },
  { id:'falta_comunhao',   label:'Falta Certidão 1ª Comunhão' },
  { id:'falta_padrinhos',  label:'Falta Docs Padrinhos' },
  { id:'falta_residencia', label:'Falta Comp. Residência' },
  { id:'falta_lgpd',       label:'LGPD não assinado' },
  { id:'sacr_batismo',     label:'Fará Batismo' },
  { id:'sacr_comunhao',    label:'Fará 1ª Comunhão' },
  { id:'sacr_crisma',      label:'Fará Crisma' },
  { id:'docs_incompletos', label:'Documentação incompleta' },
  { id:'sem_ficha', label:'Ficha sem link no Drive' },
  { id:'sem_turma', label:'Sem turma' },
  { id:'turma_duplicada', label:'Em mais de uma turma' },
];

export default function Crismandos() {
  const { isCoordenacao, user } = useAuth();
  const [lista, setLista] = useState([]);
  const [turmas, setTurmas] = useState([]);
  const [turmasLoaded, setTurmasLoaded] = useState(false);
  const [busca, setBusca] = useState('');
  const [page, setPage] = useState(1);
  const [filtro, setFiltro] = useState('todos');
  const [dataCorte, setDataCorte] = useState(null);
  const [showFiltros, setShowFiltros] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState(null);
  const [expandido, setExpandido] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [selectedTurmaId, setSelectedTurmaId] = useState('');
  const [initialTurmaId, setInitialTurmaId] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    const unsub = onSnapshot(collection(db,'crismandos'), snap =>
      setLista(snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>a.nome.localeCompare(b.nome)))
    );
    const unsubTurmas = onSnapshot(collection(db,'turmas'), snap => { setTurmas(snap.docs.map(d => ({ id:d.id, ...d.data() }))); setTurmasLoaded(true); });
    getDoc(doc(db,'config','geral')).then(snap => {
      if (snap.exists()&&snap.data().dataCorte) setDataCorte(snap.data().dataCorte);
    });
    return () => { unsub(); unsubTurmas(); };
  }, []);

  const assignments = turmaAssignments(turmas, 'crismando');
  const unassignedCount = lista.filter(c => c.ativo !== false && !assignments.has(c.id)).length;
  const duplicateCount = lista.filter(c => c.ativo !== false && (assignments.get(c.id)?.length || 0) > 1).length;
  const withoutFichaCount = lista.filter(c => c.ativo !== false && !c.fichaUrl?.trim()).length;

  const aplicarFiltro = (c) => {
    if (filtro==='todos') return true;
    if (filtro==='proxima_crisma') {
      if (!dataCorte||!c.dataCadastro) return false;
      return new Date(c.dataCadastro) <= new Date(dataCorte+'T23:59:59');
    }
    if (filtro==='falta_batismo') return !c.batismo;
    if (filtro==='falta_comunhao') return !c.primeiraComunhao;
    if (filtro==='falta_padrinhos') return !c.docsPadrinhos;
    if (filtro==='falta_residencia') return !c.comprovanteResidencia;
    if (filtro==='falta_lgpd') return !c.lgpdAssinado;
    if (filtro==='sacr_batismo') return !!c.sacramentoBatismo;
    if (filtro==='sacr_comunhao') return !!c.sacramentoPrimeiraComunhao;
    if (filtro==='sacr_crisma') return !!c.sacramentoCrisma;
    if (filtro==='docs_incompletos') return [c.batismo,c.primeiraComunhao,c.docsPadrinhos,c.comprovanteResidencia].some(v=>!v);
    if (filtro==='sem_ficha') return !c.fichaUrl?.trim();
    if (filtro==='sem_turma') return !assignments.has(c.id);
    if (filtro==='turma_duplicada') return (assignments.get(c.id)?.length || 0) > 1;
    return true;
  };

  const searchTerm = normalizeSearch(busca);
  const filtrados = lista.filter(c =>
    c.ativo!==false && (isCoordenacao || (assignments.get(c.id) || []).some(t => catequistaIds(t).includes(user?.uid))) && aplicarFiltro(c) &&
    (normalizeSearch(c.nome).includes(searchTerm) || normalizeSearch(c.nomePais).includes(searchTerm))
  );
  const pageCount = Math.max(1, Math.ceil(filtrados.length / 20));
  const currentPage = Math.min(page, pageCount);
  const visibleRows = filtrados.slice((currentPage - 1) * 20, currentPage * 20);

  const openForm = (c=null) => {
    setForm(c?{...EMPTY,...c}:EMPTY);
    setEditId(c?.id||null);
    const linked = c ? assignments.get(c.id) || [] : [];
    const turmaId = linked.length > 1 ? '__choose__' : linked[0]?.id || '';
    setSelectedTurmaId(turmaId);
    setInitialTurmaId(turmaId);
    setFormError('');
    setShowForm(true);
  };
  const tog = f => setForm(p=>({...p,[f]:!p[f]}));

  const handleSave = async () => {
    if (!form.nome.trim()) { setFormError('Informe o nome do crismando.'); return; }
    if (editId && selectedTurmaId === '__choose__') { setFormError('Escolha uma turma para resolver o vínculo duplicado.'); return; }
    setSaving(true);
    setFormError('');
    let turmaMoved = false;
    try {
      const data = {...form, telefone:form.telefone.replace(/\D/g,'')};
      if (editId) {
        if (selectedTurmaId !== initialTurmaId) { await accessApi('/crismando/move', { id: editId, turmaId: selectedTurmaId }); turmaMoved = true; }
        await updateDoc(doc(db,'crismandos',editId), data);
      }
      else { const dataCadastro = new Date().toISOString(); await addDoc(collection(db,'crismandos'), {...data, dataCadastro, cicloAno:cycleYearForEnrollment(dataCadastro,dataCorte)}); }
      setShowForm(false);
    } catch (cause) { setFormError(turmaMoved ? 'A turma foi alterada, mas os demais dados não foram salvos. Reabra o cadastro e confira.' : cause.message || 'Não foi possível salvar. Confira sua conexão.'); }
    finally { setSaving(false); }
  };

  const docOk = c => [c.batismo,c.primeiraComunhao,c.docsPadrinhos,c.comprovanteResidencia].filter(Boolean).length;
  const sacramentos = c => [c.sacramentoBatismo&&'Batismo',c.sacramentoPrimeiraComunhao&&'1ª Comunhão',c.sacramentoCrisma&&'Crisma'].filter(Boolean).join(', ');

  const exportarXLS = async () => {
    const XLSX = await import('xlsx');
    const dados = filtrados.map((c,i) => ({
      'Nº': i+1,
      'Nome': c.nome,
      'Nascimento': c.dataNascimento ? new Date(c.dataNascimento+'T12:00:00').toLocaleDateString('pt-BR') : '',
      'Telefone': phoneMask(c.telefone||''),
      'Pais/Responsáveis': c.nomePais||'',
      'Batismo': c.batismo?'Sim':'Não',
      '1ª Comunhão': c.primeiraComunhao?'Sim':'Não',
      'Docs Padrinhos': c.docsPadrinhos?'Sim':'Não',
      'Comp. Residência': c.comprovanteResidencia?'Sim':'Não',
      'LGPD': c.lgpdAssinado?'Sim':'Não',
      'Fará Batismo': c.sacramentoBatismo?'Sim':'',
      'Fará 1ª Comunhão': c.sacramentoPrimeiraComunhao?'Sim':'',
      'Fará Crisma': c.sacramentoCrisma?'Sim':'',
      'Ficha Drive': c.fichaUrl||'',
      'Data Cadastro': c.dataCadastro ? new Date(c.dataCadastro).toLocaleDateString('pt-BR') : '',
    }));
    const ws = XLSX.utils.json_to_sheet(dados);
    ws['!cols'] = [{wch:4},{wch:30},{wch:12},{wch:16},{wch:28},{wch:8},{wch:10},{wch:13},{wch:14},{wch:6},{wch:12},{wch:14},{wch:10},{wch:30},{wch:14}];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Crismandos');
    const filtroLabel = FILTROS.find(f=>f.id===filtro)?.label||'todos';
    XLSX.writeFile(wb, `crismandos_${filtroLabel}_${new Date().toLocaleDateString('pt-BR').replace(/\//g,'-')}.xlsx`);
  };

  const filtroAtual = FILTROS.find(f=>f.id===filtro);

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-navy-700">Crismandos</h1>
        <div className="flex gap-2">
          {isCoordenacao && <button onClick={exportarXLS} className="btn-secondary text-sm">
            <Download size={15}/>Exportar XLS
          </button>}
          {isCoordenacao && <button onClick={()=>openForm()} className="btn-primary"><Plus size={16}/>Novo</button>}
        </div>
      </div>

      {isCoordenacao && unassignedCount > 0 && <button type="button" onClick={() => { setFiltro('sem_turma'); setPage(1); }} className="w-full rounded-xl border border-amber-300 bg-amber-50 p-3 text-left text-sm font-medium text-amber-900 hover:bg-amber-100">{unassignedCount} crismando{unassignedCount !== 1 ? 's' : ''} sem turma. Toque para conferir.</button>}
      {isCoordenacao && duplicateCount > 0 && <button type="button" onClick={() => { setFiltro('turma_duplicada'); setPage(1); }} className="w-full rounded-xl border border-amber-300 bg-amber-50 p-3 text-left text-sm font-medium text-amber-900 hover:bg-amber-100">{duplicateCount} crismando{duplicateCount !== 1 ? 's' : ''} em mais de uma turma. Toque para ver os nomes e as turmas.</button>}
      {isCoordenacao && withoutFichaCount > 0 && <button type="button" onClick={() => { setFiltro('sem_ficha'); setPage(1); }} className="w-full rounded-xl border border-red-300 bg-red-50 p-3 text-left text-sm font-medium text-red-900 hover:bg-red-100">{withoutFichaCount} crismando{withoutFichaCount !== 1 ? 's' : ''} sem link da ficha no Drive. Toque para conferir.</button>}

      {/* Busca + Filtro */}
      <div className="space-y-2">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
            <input value={busca} onChange={e=>{setBusca(e.target.value);setPage(1);}} placeholder="Buscar por nome ou pais..." aria-label="Buscar por nome ou responsáveis" className="input-field pl-9"/>
          </div>
          <button onClick={()=>setShowFiltros(!showFiltros)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg border text-sm font-medium transition-colors ${filtro!=='todos'?'bg-navy-600 text-white border-navy-600':'bg-white text-gray-600 border-gray-300 hover:bg-gray-50'}`}>
            <Filter size={15}/>Filtrar
          </button>
        </div>

        {showFiltros && (
          <div className="card p-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
            {FILTROS.map(f=>(
              <button key={f.id} onClick={()=>{setFiltro(f.id);setPage(1);setShowFiltros(false);}}
                className={`text-left px-3 py-2 rounded-lg text-xs font-medium transition-colors ${filtro===f.id?'bg-navy-600 text-white':'bg-gray-50 text-gray-700 hover:bg-navy-50 hover:text-navy-700'}`}>
                {f.label}
              </button>
            ))}
          </div>
        )}

        {filtro!=='todos' && (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-3 py-1 bg-navy-100 text-navy-700 rounded-full text-xs font-medium">
              <Filter size={11}/>{filtroAtual?.label} — {filtrados.length} resultado{filtrados.length!==1?'s':''}
            </span>
            <button onClick={()=>setFiltro('todos')} className="text-xs text-gray-400 hover:text-red-500"><X size={14}/></button>
          </div>
        )}
      </div>

      {/* Lista */}
      <div className="space-y-2">
        {filtrados.length===0 && (
          <div className="card text-center py-10">
            <Users size={32} className="text-gray-300 mx-auto mb-2"/>
            <p className="text-gray-400">Nenhum crismando encontrado{filtro!=='todos'?' com este filtro':''}.</p>
            {filtro!=='todos' && <button onClick={()=>setFiltro('todos')} className="text-xs text-navy-500 hover:underline mt-2">Limpar filtro</button>}
          </div>
        )}

        {visibleRows.map(c=>{
          const ok=docOk(c); const isOpen=expandido===c.id; const tel=c.telefone?.replace(/\D/g,''); const sacr=sacramentos(c); const linkedTurmas=assignments.get(c.id)||[];
          return (
            <div key={c.id} className="card p-0 overflow-hidden">
              <button type="button" aria-expanded={isOpen} className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-gray-50" onClick={()=>setExpandido(isOpen?null:c.id)}>
                <div className="w-9 h-9 rounded-full bg-navy-100 flex items-center justify-center shrink-0 text-sm font-semibold text-navy-700">{c.nome[0].toUpperCase()}</div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-navy-800 text-sm">{c.nome}</p>
                  <p className="text-xs text-gray-500 truncate">{linkedTurmas.map(t => t.nome).join(', ') || 'Sem turma'} · {c.nomePais||'—'}</p>
                  {linkedTurmas.length > 1 && <p className="mt-1 text-xs font-semibold text-amber-800">Em mais de uma turma: {linkedTurmas.map(t=>t.nome).join(', ')}</p>}
                  <div className="mt-1.5"><RecordAlerts crismando={c} compact/></div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ok===4?'bg-green-100 text-green-700':ok>0?'bg-yellow-100 text-yellow-700':'bg-red-100 text-red-700'}`}>Docs {ok}/4</span>
                  {isOpen?<ChevronUp size={14} className="text-gray-400"/>:<ChevronDown size={14} className="text-gray-400"/>}
                </div>
              </button>

              {isOpen && (
                <div className="border-t border-gray-100 px-4 py-4 bg-gray-50 space-y-4">
                  <div><p className="mb-2 text-xs font-semibold uppercase text-gray-500">Pendências</p><RecordAlerts crismando={c}/></div>
                  {linkedTurmas.length > 1 && <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-medium text-amber-900">Este crismando está vinculado a {linkedTurmas.map(t=>t.nome).join(', ')}. Corrija o vínculo na aba Turmas.</p>}
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div><p className="text-xs text-gray-400">Nascimento</p><p className="font-medium">{c.dataNascimento?new Date(c.dataNascimento+'T12:00:00').toLocaleDateString('pt-BR'):'—'}</p></div>
                    <div><p className="text-xs text-gray-400">Telefone</p><p className="font-medium">{phoneMask(c.telefone||'')||'—'}</p></div>
                  </div>
                  {sacr && <div><p className="text-xs font-semibold text-gray-500 uppercase mb-1">Sacramentos a realizar</p><p className="text-sm text-navy-700 font-medium">{sacr}</p></div>}
                  <div>
                    <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Documentação</p>
                    <div className="flex flex-wrap gap-2">
                      {[['batismo','Batismo'],['primeiraComunhao','1ª Comunhão'],['docsPadrinhos','Docs Padrinhos'],['comprovanteResidencia','Comp. Residência']].map(([k,l])=>(
                        <span key={k} className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${c[k]?'bg-green-100 text-green-700':'bg-red-100 text-red-600'}`}>{l}</span>
                      ))}
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${c.lgpdAssinado?'bg-green-100 text-green-700':'bg-yellow-100 text-yellow-700'}`}>LGPD</span>
                    </div>
                  </div>
                  {isCoordenacao && c.fichaUrl && <a href={c.fichaUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-navy-600 text-sm hover:underline w-fit"><FileText size={14}/>Ver Ficha no Drive <ExternalLink size={12}/></a>}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {tel && <a href={whatsappUrl(tel,c.nome)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 px-3 py-1.5 bg-green-500 hover:bg-green-600 text-white text-xs font-medium rounded-lg transition-colors"><MessageCircle size={13}/>WhatsApp</a>}
                    {isCoordenacao && <>
                      <button onClick={()=>openForm(c)} disabled={!turmasLoaded} className="btn-secondary text-xs py-1.5 px-3 disabled:opacity-50"><Edit2 size={13}/>Editar</button>
                      <button onClick={()=>setConfirmDelete(c.id)} className="btn-danger text-xs py-1.5 px-3"><Trash2 size={13}/>Desativar</button>
                    </>}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {filtrados.length>20&&<nav aria-label="Páginas de crismandos" className="flex items-center justify-between gap-2 text-sm"><button type="button" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)} className="btn-secondary min-h-11 disabled:opacity-50">Anterior</button><span className="text-gray-600">Página {currentPage} de {pageCount}</span><button type="button" disabled={currentPage===pageCount} onClick={()=>setPage(currentPage+1)} className="btn-secondary min-h-11 disabled:opacity-50">Próxima</button></nav>}

      {/* Modal Form */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg my-8">
            <div className="flex items-center justify-between px-6 py-4 border-b">
              <h2 className="font-bold text-navy-700">{editId?'Editar Crismando':'Novo Crismando'}</h2>
              <button onClick={()=>setShowForm(false)} className="text-gray-400"><X size={18}/></button>
            </div>
            <div className="px-6 py-5 space-y-5">
              {formError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{formError}</p>}
              <div><label className="block text-xs font-medium text-gray-600 mb-1">Nome completo *</label><input value={form.nome} onChange={e=>setForm({...form,nome:e.target.value})} className="input-field" placeholder="Nome do crismando"/></div>
              {editId && <div><label htmlFor="crismando-turma" className="block text-sm font-medium text-navy-700">Turma do crismando</label><select id="crismando-turma" value={selectedTurmaId} onChange={event=>setSelectedTurmaId(event.target.value)} className="input-field mt-1 min-h-11">{selectedTurmaId === '__choose__' && <option value="__choose__">Escolha uma turma</option>}<option value="">Sem turma</option>{turmas.filter(item=>item.ativo!==false).map(item=><option key={item.id} value={item.id}>{item.nome}</option>)}</select><p className="mt-1 text-xs text-gray-600">Ao salvar, o crismando sai das outras turmas e fica apenas na escolhida.</p></div>}
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block text-xs font-medium text-gray-600 mb-1">Data de Nascimento</label><input type="date" value={form.dataNascimento} onChange={e=>setForm({...form,dataNascimento:e.target.value})} className="input-field"/></div>
                <div><label className="block text-xs font-medium text-gray-600 mb-1">Telefone</label><input value={phoneMask(form.telefone)} onChange={e=>setForm({...form,telefone:e.target.value.replace(/\D/g,'')})} className="input-field" placeholder="(11) 99999-9999"/></div>
              </div>
              <div><label className="block text-xs font-medium text-gray-600 mb-1">Nome dos Pais / Responsáveis</label><input value={form.nomePais} onChange={e=>setForm({...form,nomePais:e.target.value})} className="input-field" placeholder="Nome dos pais"/></div>
              <div><label className="block text-xs font-medium text-gray-600 mb-1">Link da Ficha no Google Drive</label><input value={form.fichaUrl} onChange={e=>setForm({...form,fichaUrl:e.target.value})} className="input-field" placeholder="https://drive.google.com/..."/></div>
              <div className="bg-blue-50 border border-blue-100 rounded-lg p-4">
                <p className="text-xs font-semibold text-blue-700 uppercase mb-3">Sacramentos a realizar</p>
                <div className="space-y-2">
                  <CB label="Batismo" checked={form.sacramentoBatismo} onChange={()=>tog('sacramentoBatismo')}/>
                  <CB label="Primeira Comunhão" checked={form.sacramentoPrimeiraComunhao} onChange={()=>tog('sacramentoPrimeiraComunhao')}/>
                  <CB label="Crisma" checked={form.sacramentoCrisma} onChange={()=>tog('sacramentoCrisma')}/>
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase mb-3">Documentação entregue</p>
                <div className="space-y-2">
                  <CB label="Certidão de Batismo" checked={form.batismo} onChange={()=>tog('batismo')}/>
                  <CB label="Certidão de Primeira Comunhão" checked={form.primeiraComunhao} onChange={()=>tog('primeiraComunhao')}/>
                  <CB label="Documentos dos Padrinhos" checked={form.docsPadrinhos} onChange={()=>tog('docsPadrinhos')}/>
                  <CB label="Comprovante de Residência" checked={form.comprovanteResidencia} onChange={()=>tog('comprovanteResidencia')}/>
                </div>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                <CB label="✓ Termo de Consentimento LGPD Assinado" checked={form.lgpdAssinado} onChange={()=>tog('lgpdAssinado')} warn/>
              </div>
            </div>
            <div className="flex justify-end gap-2 px-6 py-4 border-t">
              <button onClick={()=>setShowForm(false)} className="btn-secondary">Cancelar</button>
              <button onClick={handleSave} disabled={saving} className="btn-primary">{saving?'Salvando...':(editId?'Salvar':'Cadastrar')}</button>
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl shadow-xl p-6 max-w-sm w-full">
            <h3 className="font-bold text-gray-800 mb-2">Desativar crismando?</h3>
            <p className="text-gray-500 text-sm mb-5">O cadastro sairá das listas, mas o histórico será preservado.</p>
            <div className="flex gap-2 justify-end">
              <button onClick={()=>setConfirmDelete(null)} className="btn-secondary">Cancelar</button>
              <button onClick={async()=>{await updateDoc(doc(db,'crismandos',confirmDelete),{ativo:false,desativadoEm:serverTimestamp(),desativadoPor:user.uid});setConfirmDelete(null);}} className="btn-danger">Desativar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
