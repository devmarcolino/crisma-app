import { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { Eye, EyeOff, AlertCircle } from 'lucide-react';
export default function Login() {
  const { login } = useAuth();
  const [email,setEmail]=useState(''); const [password,setPassword]=useState(''); const [showPass,setShowPass]=useState(false); const [error,setError]=useState(''); const [loading,setLoading]=useState(false);
  const handleSubmit=async(e)=>{e.preventDefault();setError('');setLoading(true);try{await login(email,password);}catch(err){const m={'auth/invalid-credential':'Credenciais inválidas.','auth/user-not-found':'Usuário não encontrado.','auth/wrong-password':'Senha incorreta.','auth/too-many-requests':'Muitas tentativas.'};setError(m[err.code]||'Erro ao fazer login.');}finally{setLoading(false);}};
  return (
    <div className="login-backdrop min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="overflow-hidden rounded-2xl border border-gold-300/40 bg-[#fffcf7] shadow-2xl">
          <div className="bg-gradient-to-b from-navy-700 to-navy-600 px-8 py-6 text-center">
            <img src="/brand-logo.png" alt="Paróquia São João Clímaco" className="login-brand-mark mx-auto mb-2 h-40 w-40 object-contain drop-shadow-xl"/>
            <h1 className="text-2xl font-bold text-white">Gestão de Crisma</h1>
            <p className="mt-1 text-sm text-gold-200">Paróquia São João Clímaco</p>
          </div>
          <form onSubmit={handleSubmit} className="px-8 py-8 space-y-5">
            <p className="text-center text-gray-500 text-sm">Acesse o sistema de gestão</p>
            {error && <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm"><AlertCircle size={16}/><span>{error}</span></div>}
            <div><label className="block text-sm font-medium text-gray-700 mb-1.5">E-mail</label><input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="seu@email.com" required className="input-field"/></div>
            <div><label className="block text-sm font-medium text-gray-700 mb-1.5">Senha</label>
              <div className="relative"><input type={showPass?'text':'password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder="••••••••" required className="input-field pr-10"/>
                <button type="button" onClick={()=>setShowPass(!showPass)} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">{showPass?<EyeOff size={16}/>:<Eye size={16}/>}</button>
              </div>
            </div>
            <button type="submit" disabled={loading} className="w-full btn-primary justify-center py-3 text-base">{loading?'Entrando...':'Entrar'}</button>
            <p className="text-center text-xs text-gray-400">Problemas de acesso? Fale com a coordenação.</p>
          </form>
        </div>
      </div>
    </div>
  );
}
