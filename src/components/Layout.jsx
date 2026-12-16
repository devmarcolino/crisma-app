import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { LayoutDashboard, Users, BookOpen, ClipboardList, MessageSquare, CalendarDays, Settings, LogOut, Menu, X } from 'lucide-react';

const navItems = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/crismandos', label: 'Crismandos', icon: Users },
  { to: '/turmas', label: 'Turmas', icon: BookOpen },
  { to: '/chamada', label: 'Chamada', icon: ClipboardList },
  { to: '/avisos', label: 'Mural de Avisos', icon: MessageSquare },
  { to: '/cronograma', label: 'Cronograma', icon: CalendarDays },
  { to: '/configuracoes', label: 'Configurações', icon: Settings, coordinatorOnly: true },
];

function Sidebar({ mobile, items, userProfile, isCoordenacao, onClose, onLogout }) {
  return (
    <aside id={mobile ? 'mobile-navigation' : undefined} className={`flex h-full flex-col bg-gradient-to-b from-navy-700 to-navy-800 text-white ${mobile ? 'w-[min(18rem,calc(100vw-3rem))] mobile-panel' : 'w-64'}`}>
      <div className="flex items-center gap-2 border-b border-navy-500 px-3 py-3">
        <img src="/brand-logo.png" alt="Logo da Paróquia São João Clímaco" className="brand-mark h-16 w-16 shrink-0 object-contain"/>
        <div className="min-w-0 flex-1"><p className="text-sm font-bold">Gestão de Crisma</p><p className="text-xs text-gold-200">Paróquia São João Clímaco</p></div>
        {mobile && <button type="button" onClick={onClose} aria-label="Fechar menu" className="touch-target rounded-lg text-navy-200 hover:bg-navy-600"><X size={20}/></button>}
      </div>
      <div className="border-b border-navy-600 px-5 py-3">
        <p className="truncate text-sm font-medium">{userProfile?.nome || 'Usuário'}</p>
        <p className="text-xs text-gold-300">{isCoordenacao ? 'Coordenação' : 'Catequista'}</p>
      </div>
      <nav aria-label="Navegação principal" className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
        {items.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} onClick={onClose} className={({ isActive }) => `nav-item flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium ${isActive ? 'bg-gold-400 text-navy-800' : 'text-navy-100 hover:bg-navy-600 hover:text-white'}`}>
            <Icon size={18} aria-hidden="true"/><span>{label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-navy-600 px-3 py-3">
        <button type="button" onClick={onLogout} className="nav-item flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm text-navy-200 hover:bg-navy-600 hover:text-white"><LogOut size={18} aria-hidden="true"/>Sair</button>
      </div>
    </aside>
  );
}

export default function Layout({ children }) {
  const { userProfile, logout, isCoordenacao } = useAuth();
  const [open, setOpen] = useState(false);
  const menuButton = useRef(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const visibleItems = navItems.filter(item => !item.coordinatorOnly || isCoordenacao);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = event => {
      if (event.key === 'Escape') {
        setOpen(false);
        menuButton.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="flex h-screen overflow-hidden print:hidden">
      <div className="hidden shrink-0 lg:flex"><Sidebar items={visibleItems} userProfile={userProfile} isCoordenacao={isCoordenacao} onClose={() => {}} onLogout={handleLogout}/></div>
      {open && <div className="fixed inset-0 z-40 lg:hidden" role="presentation">
        <button type="button" tabIndex={-1} aria-label="Fechar menu" className="mobile-scrim absolute inset-0 h-full w-full bg-black/50" onClick={() => setOpen(false)}/>
        <div className="relative z-10 h-full w-fit"><Sidebar mobile items={visibleItems} userProfile={userProfile} isCoordenacao={isCoordenacao} onClose={() => setOpen(false)} onLogout={handleLogout}/></div>
      </div>}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex min-h-14 items-center gap-2 border-b border-gold-500/30 bg-navy-700 px-2 text-white shadow-sm sm:px-4 lg:hidden">
          <button ref={menuButton} type="button" aria-label="Abrir menu" aria-expanded={open} aria-controls="mobile-navigation" onClick={() => setOpen(true)} className="touch-target rounded-lg text-white hover:bg-navy-600"><Menu size={22}/></button>
          <img src="/brand-logo.png" alt="" className="h-10 w-10 shrink-0 object-contain"/>
          <p className="min-w-0 flex-1 truncate text-sm font-semibold text-white">Gestão de Crisma</p>
          <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gold-400 text-xs font-semibold text-navy-900">{(userProfile?.nome || 'U')[0].toUpperCase()}</span>
        </header>
        <main className="flex-1 overflow-y-auto bg-[#fcfaf6]"><div className="page-content" key={pathname}>{children}</div></main>
      </div>
    </div>
  );
}
