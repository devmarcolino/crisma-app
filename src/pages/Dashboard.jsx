import { useEffect, useState } from 'react';
import { collection, onSnapshot, doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import { Users, CalendarCheck, Bell, MessageSquare, ExternalLink } from 'lucide-react';
import { catequistaIds, recordAlerts } from '../utils/turmaLinks';
export default function Dashboard() {
  const { isCoordenacao, userProfile, user } = useAuth();
  const [stats, setStats] = useState({ total:0, proxCrisma:0, anoCorte:null });
  const [avisos, setAvisos] = useState([]);
  const [config, setConfig] = useState(null);
  const [crismandos, setCrismandos] = useState([]);
  const [turmas, setTurmas] = useState([]);
  const [today] = useState(() => new Date());
  useEffect(() => {
    let active = true;
    let unsubC = () => {};
    getDoc(doc(db,'config','geral')).then(snap => {
      if (!active) return;
      const cfg = snap.exists()?snap.data():null; setConfig(cfg);
      unsubC = onSnapshot(collection(db,'crismandos'),(snap)=>{
        const ativos=snap.docs.map(d=>({id:d.id,...d.data()})).filter(c=>c.ativo!==false);
        setCrismandos(ativos);
        let count=0,anoCorte=null;
        if(cfg?.dataCorte){const corte=new Date(cfg.dataCorte+'T23:59:59');anoCorte=corte.getFullYear()+1;count=ativos.filter(c=>c.dataCadastro&&new Date(c.dataCadastro)<=corte).length;}
        setStats({total:ativos.length,proxCrisma:count,anoCorte});
      });
    });
    const unsubA=onSnapshot(collection(db,'avisos'),snap=>setAvisos(snap.docs.map(d=>({id:d.id,...d.data()})).filter(a=>a.ativo!==false).sort((a,b)=>(b.criadoEm?.seconds||0)-(a.criadoEm?.seconds||0))));
    const unsubT=onSnapshot(collection(db,'turmas'),snap=>setTurmas(snap.docs.map(d=>({id:d.id,...d.data()})).filter(t=>t.ativo!==false)));
    return ()=>{active=false;unsubC();unsubA();unsubT();};
  },[]);
  const myTurmas = turmas.filter(t => catequistaIds(t).includes(user?.uid));
  const myIds = new Set(myTurmas.flatMap(t => t.crismandoIds || []));
  const pendencias = !isCoordenacao ? crismandos.filter(c => myIds.has(c.id)).map(c => ({...c, missing:recordAlerts(c).map(item => item.label)})).filter(c => c.missing.length) : [];
  const fmt=ts=>{if(!ts)return'';const d=ts.seconds?new Date(ts.seconds*1000):new Date(ts);return d.toLocaleDateString('pt-BR',{day:'2-digit',month:'long',year:'numeric'});};
  const daysUntilCrisma = config?.dataCrisma ? Math.ceil((new Date(config.dataCrisma+'T12:00:00') - today) / 86400000) : null;
  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div><h1 className="text-2xl font-bold text-navy-700">Dashboard</h1><p className="text-gray-500 text-sm mt-1">Bem-vindo, <span className="font-medium text-navy-600">{userProfile?.nome}</span>{config?.dataCorte&&<> · Data de corte: <span className="font-medium">{new Date(config.dataCorte+'T12:00:00').toLocaleDateString('pt-BR')}</span></>}</p></div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="card flex items-center gap-4"><div className="w-14 h-14 bg-navy-50 rounded-xl flex items-center justify-center shrink-0"><Users size={26} className="text-navy-600"/></div><div><p className="text-3xl font-bold text-navy-700">{stats.total}</p><p className="text-sm text-gray-500">Crismandos ativos</p></div></div>
        <div className="card flex items-center gap-4"><div className="w-14 h-14 bg-gold-50 rounded-xl flex items-center justify-center shrink-0"><CalendarCheck size={26} className="text-gold-500"/></div><div><p className="text-3xl font-bold text-gold-600">{stats.proxCrisma}</p><p className="text-sm text-gray-500">{stats.anoCorte?`Previsto para Crisma ${stats.anoCorte}`:'Configure a data de corte'}</p>{config?.dataCorte&&stats.anoCorte&&<p className="text-xs text-gray-400">Cadastrados até {new Date(config.dataCorte+'T12:00:00').toLocaleDateString('pt-BR')}</p>}</div></div>
      </div>
      {config?.dataCrisma&&<div className="card border-l-4 border-l-gold-400"><p className="text-sm font-semibold text-navy-700">Data da crisma: {new Date(config.dataCrisma+'T12:00:00').toLocaleDateString('pt-BR')}</p>{isCoordenacao&&daysUntilCrisma<=Number(config.avisoAntecedencia||60)&&<p className="mt-1 text-sm text-gray-700">{daysUntilCrisma>=0?`Faltam ${daysUntilCrisma} dias para a crisma.`:'A data da crisma já passou.'} {config.proximaDataCorte?`Próxima data de corte: ${new Date(config.proximaDataCorte+'T12:00:00').toLocaleDateString('pt-BR')}.`:<span>Defina a próxima data de corte em <a href="/configuracoes" className="font-semibold text-navy-700 underline">Configurações</a>.</span>}</p>}</div>}
      {!isCoordenacao && myTurmas.length > 0 && <section className="card border-l-4 border-l-amber-400"><h2 className="font-semibold text-navy-700">Pendências da sua turma</h2>{pendencias.length ? <><p className="mt-1 text-sm text-amber-900">{pendencias.length} crismando{pendencias.length !== 1 ? 's' : ''} com ficha, documentos ou termo pendente.</p><ul className="mt-3 space-y-2 text-sm">{pendencias.map(c => <li key={c.id}><strong>{c.nome}</strong>: {c.missing.join(', ')}</li>)}</ul></> : <p className="mt-1 text-sm text-gray-600">Nenhuma pendência nos cadastros vinculados.</p>}</section>}
      <div>
        <div className="flex items-center justify-between mb-4"><h2 className="section-title mb-0 flex items-center gap-2"><Bell size={18} className="text-gold-500"/>Mural de Avisos</h2>{isCoordenacao&&<a href="/avisos" className="text-xs text-navy-500 hover:text-navy-700 font-medium flex items-center gap-1">Gerenciar <ExternalLink size={12}/></a>}</div>
        {avisos.length===0?<div className="card text-center py-10"><MessageSquare size={32} className="text-gray-300 mx-auto mb-2"/><p className="text-gray-400 text-sm">Nenhum aviso publicado ainda.</p></div>:
        <div className="space-y-3">{avisos.map(a=><div key={a.id} className="card border-l-4 border-l-gold-400"><div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4"><div className="min-w-0 flex-1"><h3 className="font-semibold text-navy-700 text-sm">{a.titulo}</h3><p className="text-gray-600 text-sm mt-1 whitespace-pre-line">{a.texto}</p></div><span className="text-xs text-gray-500 sm:shrink-0">{fmt(a.criadoEm)}</span></div>{a.autor&&<p className="text-xs text-gray-500 mt-2">— {a.autor}</p>}</div>)}</div>}
      </div>
    </div>
  );
}
