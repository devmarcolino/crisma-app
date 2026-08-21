import { useEffect, useState } from 'react';
import { doc, getDoc, setDoc, collection, getDocs, deleteDoc } from 'firebase/firestore';
import { initializeApp, getApps } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword } from 'firebase/auth';
import { db, firebaseConfig } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import { Settings, Save, UserPlus, Trash2, Calendar, Users, Shield } from 'lucide-react';
function getSecondaryAuth(){const e=getApps().find(a=>a.name==='secondary');return getAuth(e??initializeApp(firebaseConfig,'secondary'));}
export default function Configuracoes() {
  const { isCoordenacao } = useAuth();
  const [dataCorte,setDataCorte]=useState(''); const [savingCfg,setSavingCfg]=useState(false); const [savedCfg,setSavedCfg]=useState(false);
  const [users,setUsers]=useState([]); const [newUser,setNewUser]=useState({nome:'',email:'',senha:'',role:'catequista'}); const [creating,setCreating]=useState(false); const [userErr,setUserErr]=useState('');
  useEffect(()=>{if(!isCoordenacao)return;getDoc(doc(db,'config','geral')).then(s=>{if(s.exists())setDataCorte(s.data().dataCorte||'');});getDocs(collection(db,'users')).then(s=>setUsers(s.docs.map(d=>({id:d.id,...d.data()}))));},[ isCoordenacao]);
  if(!isCoordenacao)return <div className="p-6 text-center"><Shield size={40} className="text-gray-300 mx-auto mb-3"/><p className="text-gray-500">Acesso restrito à coordenação.</p></div>;
  const saveCfg=async()=>{setSavingCfg(true);await setDoc(doc(db,'config','geral'),{dataCorte},{merge:true});setSavedCfg(true);setTimeout(()=>setSavedCfg(false),2500);setSavingCfg(false);};
  const createUser=async()=>{setUserErr('');if(!newUser.nome||!newUser.email||!newUser.senha){setUserErr('Preencha tudo.');return;}if(newUser.senha.length<6){setUserErr('Senha mín. 6 chars.');return;}setCreating(true);try{const auth=getSecondaryAuth();const c=await createUserWithEmailAndPassword(auth,newUser.email,newUser.senha);await setDoc(doc(db,'users',c.user.uid),{nome:newUser.nome,email:newUser.email,role:newUser.role});await auth.signOut();setUsers(p=>[...p,{id:c.user.uid,...newUser}]);setNewUser({nome:'',email:'',senha:'',role:'catequista'});}catch(e){const m={'auth/email-already-in-use':'E-mail em uso.','auth/weak-password':'Senha fraca.'};setUserErr(m[e.code]||e.message);}finally{setCreating(false);}};
  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <h1 className="text-2xl font-bold text-navy-700 flex items-center gap-2"><Settings size={22}/>Configurações</h1>
      <div className="card space-y-4">
        <h2 className="section-title flex items-center gap-2 mb-0"><Calendar size={18} className="text-gold-500"/>Data de Corte — Crisma</h2>
        <p className="text-sm text-gray-500">Alunos cadastrados <strong>até</strong> esta data serão crismados no ano seguinte.</p>
        <div className="flex gap-3 items-end"><div className="flex-1"><label className="block text-xs font-medium text-gray-600 mb-1">Data de Corte</label><input type="date" value={dataCorte} onChange={e=>setDataCorte(e.target.value)} className="input-field"/></div><button onClick={saveCfg} disabled={savingCfg} className="btn-primary shrink-0"><Save size={15}/>{savedCfg?'Salvo ✓':savingCfg?'Salvando...':'Salvar'}</button></div>
        {dataCorte&&<p className="text-sm text-green-700 bg-green-50 rounded-lg px-3 py-2">✓ Data: <strong>{new Date(dataCorte+'T12:00:00').toLocaleDateString('pt-BR',{day:'2-digit',month:'long',year:'numeric'})}</strong></p>}
      </div>
      <div className="card space-y-4">
        <h2 className="section-title flex items-center gap-2 mb-0"><Users size={18} className="text-navy-500"/>Gerenciar Usuários</h2>
        <div className="bg-gray-50 rounded-xl p-4 space-y-3">
          <p className="text-xs font-semibold text-gray-600 uppercase">Criar novo acesso</p>
          <div className="grid grid-cols-2 gap-3"><div><label className="block text-xs font-medium text-gray-600 mb-1">Nome</label><input value={newUser.nome} onChange={e=>setNewUser({...newUser,nome:e.target.value})} className="input-field" placeholder="Nome completo"/></div><div><label className="block text-xs font-medium text-gray-600 mb-1">Função</label><select value={newUser.role} onChange={e=>setNewUser({...newUser,role:e.target.value})} className="input-field"><option value="catequista">Catequista</option><option value="coordenacao">Coordenação</option></select></div></div>
          <div><label className="block text-xs font-medium text-gray-600 mb-1">E-mail</label><input type="email" value={newUser.email} onChange={e=>setNewUser({...newUser,email:e.target.value})} className="input-field" placeholder="email@paroquia.com"/></div>
          <div><label className="block text-xs font-medium text-gray-600 mb-1">Senha inicial</label><input type="password" value={newUser.senha} onChange={e=>setNewUser({...newUser,senha:e.target.value})} className="input-field" placeholder="Mínimo 6 caracteres"/></div>
          {userErr&&<p className="text-red-600 text-xs bg-red-50 rounded px-3 py-2">{userErr}</p>}
          <button onClick={createUser} disabled={creating} className="btn-primary text-sm"><UserPlus size={15}/>{creating?'Criando...':'Criar Usuário'}</button>
        </div>
        <div><p className="text-xs font-semibold text-gray-500 uppercase mb-2">Usuários cadastrados</p>
          <div className="space-y-2">{users.map(u=><div key={u.id} className="flex items-center justify-between px-3 py-2 bg-gray-50 rounded-lg"><div><p className="text-sm font-medium">{u.nome}</p><p className="text-xs text-gray-400">{u.email}</p></div><div className="flex items-center gap-2"><span className={`text-xs px-2 py-0.5 rounded-full font-medium ${u.role==='coordenacao'?'bg-gold-100 text-gold-700':'bg-navy-100 text-navy-700'}`}>{u.role==='coordenacao'?'Coordenação':'Catequista'}</span><button onClick={async()=>{if(confirm('Remover?')){await deleteDoc(doc(db,'users',u.id));setUsers(p=>p.filter(x=>x.id!==u.id));}}} className="text-gray-300 hover:text-red-500 transition-colors"><Trash2 size={14}/></button></div></div>)}</div>
        </div>
      </div>
      <div className="card bg-navy-50 border-navy-200"><h2 className="text-sm font-bold text-navy-700 mb-3 flex items-center gap-2"><Shield size={15}/>Regras Firestore</h2><pre className="text-xs bg-navy-800 text-green-300 rounded-lg p-3 overflow-x-auto">{`rules_version = '2';\nservice cloud.firestore {\n  match /databases/{database}/documents {\n    match /{document=**} {\n      allow read, write: if request.auth != null;\n    }\n  }\n}`}</pre></div>
    </div>
  );
}
