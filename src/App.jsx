import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import AccessLink from './pages/AccessLink';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Crismandos = lazy(() => import('./pages/Crismandos'));
const Turmas = lazy(() => import('./pages/Turmas'));
const Chamada = lazy(() => import('./pages/Chamada'));
const Avisos = lazy(() => import('./pages/Avisos'));
const Configuracoes = lazy(() => import('./pages/Configuracoes'));
const Cronograma = lazy(() => import('./pages/Cronograma'));

function PrivateRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center bg-navy-700"><div className="text-center"><div className="w-12 h-12 border-4 border-gold-400 border-t-transparent rounded-full animate-spin mx-auto mb-4"/><p className="text-navy-200 text-sm">Carregando...</p></div></div>;
  return user ? children : <Navigate to="/login" replace />;
}

function AppRoutes() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/dashboard" replace /> : <Login />} />
      <Route path="/convite" element={<AccessLink kind="invite" />} />
      <Route path="/recuperar-senha" element={<AccessLink kind="reset" />} />
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/*" element={
        <PrivateRoute>
          <Layout>
            <Suspense fallback={<div className="p-6 text-sm text-gray-600" role="status">Carregando tela...</div>}>
            <Routes>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/crismandos" element={<Crismandos />} />
              <Route path="/turmas" element={<Turmas />} />
              <Route path="/chamada" element={<Chamada />} />
              <Route path="/avisos" element={<Avisos />} />
              <Route path="/cronograma" element={<Cronograma />} />
              <Route path="/configuracoes" element={<Configuracoes />} />
            </Routes>
            </Suspense>
          </Layout>
        </PrivateRoute>
      } />
    </Routes>
  );
}

export default function App() {
  return <BrowserRouter><AuthProvider><AppRoutes /></AuthProvider></BrowserRouter>;
}
