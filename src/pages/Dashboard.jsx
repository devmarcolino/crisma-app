import { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDocs, onSnapshot, query, where } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import { ArrowRight, Bell, CalendarDays, ChevronLeft, ChevronRight, Download, FileWarning, Users } from 'lucide-react';
import { db } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import { accessApi } from '../utils/accessApi';
import { catequistaIds, MISSING_DOCUMENTS, recordAlertCounts, recordAlerts } from '../utils/turmaLinks';
import { dateKey, monthCells, monthLabel, SCHEDULE_TYPES } from '../utils/calendar';
import { loadHolidays } from '../utils/holidays';
import { loadSolemnities } from '../utils/solemnities';

const formatDate = value => value ? new Date(`${value}T12:00:00`).toLocaleDateString('pt-BR') : 'A definir';
const avisoDate = value => {
  if (!value) return '';
  const date = value.seconds ? new Date(value.seconds * 1000) : new Date(value);
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
};

function StatCard({ icon: Icon, label, value, note, tone = 'brown' }) {
  const colors = tone === 'amber' ? 'bg-amber-50 text-amber-700' : tone === 'rose' ? 'bg-rose-50 text-rose-800' : 'bg-navy-50 text-navy-700';
  return <div className="card flex min-h-32 items-start gap-3 p-4 sm:p-5">
    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${colors}`}><Icon size={21}/></span>
    <div className="min-w-0"><p className="text-3xl font-bold leading-none text-navy-800">{value}</p><p className="mt-2 text-sm font-semibold text-navy-800">{label}</p>{note && <p className="mt-0.5 text-xs text-gray-500">{note}</p>}</div>
  </div>;
}

function BarRow({ label, value, total, color }) {
  const percent = total ? Math.round(value / total * 100) : 0;
  return <div className="space-y-1.5">
    <div className="flex items-center justify-between gap-2 text-sm"><span className="text-gray-700">{label}</span><strong className="text-navy-800">{value}</strong></div>
    <div className="h-2.5 overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={total || 1}>
      <div className={`h-full rounded-full transition-[width] duration-500 ${color}`} style={{ width: `${percent}%` }}/>
    </div>
  </div>;
}

export default function Dashboard() {
  const { isCoordenacao, userProfile, user } = useAuth();
  const [avisos, setAvisos] = useState([]);
  const [config, setConfig] = useState(null);
  const [crismandos, setCrismandos] = useState([]);
  const [turmas, setTurmas] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [today] = useState(() => new Date());
  const [view, setView] = useState(() => ({ year: today.getFullYear(), month: today.getMonth() }));
  const [monthMeetings, setMonthMeetings] = useState([]);
  const [pngBusy, setPngBusy] = useState(false);
  const [pngError, setPngError] = useState('');

  useEffect(() => {
    let active = true;
    const stopConfig = onSnapshot(doc(db, 'config', 'geral'), snap => setConfig(snap.exists() ? snap.data() : null));
    const stopAvisos = onSnapshot(collection(db, 'avisos'), snap => setAvisos(snap.docs.map(item => ({ id: item.id, ...item.data() })).filter(item => item.ativo !== false).sort((a, b) => (b.criadoEm?.seconds || 0) - (a.criadoEm?.seconds || 0)).slice(0, 3)));
    let stopTurmas = () => {};
    let stopCrismandos = () => {};
    if (isCoordenacao) {
      stopTurmas = onSnapshot(collection(db, 'turmas'), snap => setTurmas(snap.docs.map(item => ({ id: item.id, ...item.data() })).filter(item => item.ativo !== false)));
      stopCrismandos = onSnapshot(collection(db, 'crismandos'), snap => setCrismandos(snap.docs.map(item => ({ id: item.id, ...item.data() })).filter(item => item.ativo !== false)));
    } else {
      accessApi('/me/overview', null, true, 'GET').then(data => {
        if (active) { setTurmas(data.turmas); setCrismandos(data.crismandos); }
      }).catch(() => { if (active) setLoadError('Não foi possível carregar seus dados. Tente atualizar a página.'); });
    }
    return () => { active = false; stopConfig(); stopAvisos(); stopTurmas(); stopCrismandos(); };
  }, [isCoordenacao]);

  useEffect(() => {
    const start = dateKey(view.year, view.month, 1);
    const end = dateKey(view.year, view.month, new Date(view.year, view.month + 1, 0).getDate());
    return onSnapshot(query(collection(db, 'cronograma'), where('date', '>=', start), where('date', '<=', end)), snap => {
      setMonthMeetings(snap.docs.map(item => ({ id: item.id, ...item.data() })).filter(item => item.type === 'padrao' && item.hasMeeting));
    });
  }, [view.year, view.month]);

  const visibleTurmas = isCoordenacao ? turmas : turmas.filter(turma => catequistaIds(turma).includes(user?.uid));
  const total = crismandos.length;
  const cutoff = config?.dataCorte ? new Date(`${config.dataCorte}T23:59:59`) : null;
  const expected = cutoff ? crismandos.filter(item => item.dataCadastro && new Date(item.dataCadastro) <= cutoff).length : 0;
  const pendingCount = crismandos.filter(item => recordAlerts(item).length > 0).length;
  const pending = recordAlertCounts(crismandos);
  const completeDocs = crismandos.filter(item => MISSING_DOCUMENTS.every(([key]) => item[key])).length;
  const sacramentCounts = [
    { label: 'Batismo', count: crismandos.filter(item => item.sacramentoBatismo).length, color: 'bg-amber-500' },
    { label: '1ª Comunhão', count: crismandos.filter(item => item.sacramentoPrimeiraComunhao).length, color: 'bg-orange-500' },
    { label: 'Crisma', count: crismandos.filter(item => item.sacramentoCrisma).length, color: 'bg-navy-600' },
  ];
  const turmaRows = visibleTurmas.map(turma => {
    const members = crismandos.filter(item => turma.crismandoIds?.includes(item.id));
    return { ...turma, members: members.length, pending: members.filter(item => recordAlerts(item).length > 0).length };
  });
  const daysUntilCrisma = config?.dataCrisma ? Math.ceil((new Date(`${config.dataCrisma}T12:00:00`) - today) / 86400000) : null;
  const meetingDates = useMemo(() => new Set(monthMeetings.map(item => item.date)), [monthMeetings]);
  const cells = useMemo(() => monthCells(view.year, view.month), [view.year, view.month]);
  const monthAgenda = monthMeetings.slice().sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3);

  function changeMonth(offset) {
    const next = new Date(view.year, view.month + offset, 1, 12);
    setView({ year: next.getFullYear(), month: next.getMonth() });
  }

  async function exportCalendar() {
    setPngBusy(true);
    setPngError('');
    try {
      const start = dateKey(view.year, view.month, 1);
      const end = dateKey(view.year, view.month, new Date(view.year, view.month + 1, 0).getDate());
      const [meetSnap, localSnap, preceptSnap, publicHolidays, solemnities, { downloadMonthPng }] = await Promise.all([
        getDocs(query(collection(db, 'cronograma'), where('date', '>=', start), where('date', '<=', end))),
        getDocs(collection(db, 'feriadosLocais')),
        getDocs(collection(db, 'solenidades')),
        loadHolidays(view.year),
        loadSolemnities(view.year),
        import('./Cronograma'),
      ]);
      const meetings = meetSnap.docs.map(item => item.data()).filter(item => item.type === 'padrao' && item.hasMeeting).sort((a, b) => a.date.localeCompare(b.date));
      const holidaysByDate = new Map([...publicHolidays.items, ...localSnap.docs.map(item => item.data())].map(item => [item.date, item]));
      const precepts = new Map(preceptSnap.docs.map(item => [item.id, item.data().preceito === true]));
      const holidays = [...holidaysByDate.values(), ...solemnities.filter(item => item.date >= start && item.date <= end).map(item => ({ ...item, preceito: precepts.get(item.date) }))].filter(item => item.date >= start && item.date <= end).sort((a, b) => a.date.localeCompare(b.date));
      await downloadMonthPng({ year: view.year, month: view.month, type: SCHEDULE_TYPES[0], meetings, holidays });
    } catch { setPngError('Não foi possível gerar o PNG. Tente novamente.'); }
    finally { setPngBusy(false); }
  }

  return <main className="mx-auto max-w-6xl space-y-5 p-4 sm:space-y-6 sm:p-6">
    <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-navy-700 via-navy-600 to-[#80502b] p-5 text-white shadow-lg sm:p-7">
      <div className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full border border-white/10"/>
      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div><p className="text-sm font-semibold text-gold-200">Visão geral · {isCoordenacao ? 'Coordenação' : 'Minha turma'}</p><h1 className="mt-1 text-2xl font-bold sm:text-3xl">Olá, {userProfile?.nome?.split(' ')[0] || 'bem-vindo(a)'}</h1><p className="mt-2 max-w-xl text-sm text-white/80">Acompanhe a catequese, as datas e o que precisa de atenção em um só lugar.</p></div>
        <img src="/brand-logo.png" alt="Paróquia São João Clímaco" className="h-20 w-20 shrink-0 object-contain sm:h-24 sm:w-24"/>
      </div>
      <div className="relative mt-5 flex flex-wrap items-center gap-2 text-sm"><span className="rounded-lg bg-white/15 px-3 py-2">Crisma: <strong>{formatDate(config?.dataCrisma)}</strong></span>{daysUntilCrisma !== null && daysUntilCrisma >= 0 && <span className="rounded-lg bg-white/15 px-3 py-2">Faltam <strong>{daysUntilCrisma} dias</strong></span>}<span className="rounded-lg bg-white/15 px-3 py-2">Corte: <strong>{formatDate(config?.dataCorte)}</strong></span></div>
    </section>

    {loadError && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{loadError}</p>}

    <section aria-label="Indicadores" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard icon={Users} label={isCoordenacao ? 'Crismandos ativos' : 'Meus crismandos'} value={total} note={`${visibleTurmas.length} turma${visibleTurmas.length !== 1 ? 's' : ''}`}/>
      <StatCard icon={CalendarDays} label="No ciclo atual" value={expected} note={cutoff ? `Inscritos até ${formatDate(config.dataCorte)}` : 'Defina a data de corte'} tone="amber"/>
      <StatCard icon={FileWarning} label="Com pendências" value={pendingCount} note={`${pending.withoutFicha} sem link da ficha`} tone="rose"/>
      <StatCard icon={Bell} label="Documentos completos" value={completeDocs} note={`De ${total} cadastros`} tone="amber"/>
    </section>

    <div className="grid gap-5 lg:grid-cols-5">
      <section className="card space-y-5 lg:col-span-3" aria-label="Gráficos dos crismandos">
        <div><h2 className="text-lg font-bold text-navy-800">Sacramentos sinalizados</h2><p className="text-xs text-gray-500">Contagem dos campos marcados nos cadastros visíveis para você.</p></div>
        <div className="space-y-4">{sacramentCounts.map(item => <BarRow key={item.label} label={item.label} value={item.count} total={total} color={item.color}/>)}</div>
        <div className="grid grid-cols-2 gap-3 border-t border-gray-100 pt-4 text-sm"><div><p className="text-2xl font-bold text-navy-800">{pending.withMissingDocuments}</p><p className="text-gray-600">Com documento pendente</p></div><div><p className="text-2xl font-bold text-navy-800">{pending.withoutLgpd}</p><p className="text-gray-600">Com termo pendente</p></div></div>
      </section>

      <section className="card lg:col-span-2" aria-label="Calendário resumido">
        <div className="flex items-center justify-between gap-2"><div><h2 className="text-lg font-bold text-navy-800">Calendário</h2><p className="text-xs capitalize text-gray-500">{monthLabel(view.year, view.month)}</p></div><div className="flex"><button type="button" onClick={() => changeMonth(-1)} aria-label="Mês anterior" className="touch-target text-navy-700"><ChevronLeft size={18}/></button><button type="button" onClick={() => changeMonth(1)} aria-label="Próximo mês" className="touch-target text-navy-700"><ChevronRight size={18}/></button></div></div>
        <div className="mt-4 grid grid-cols-7 gap-1 text-center text-[11px] text-gray-500">{['D','S','T','Q','Q','S','S'].map((day, index) => <span key={index} className="py-1 font-semibold">{day}</span>)}{cells.map((cell, index) => cell ? <span key={cell.date} title={`${formatDate(cell.date)}${meetingDates.has(cell.date) ? ' · Encontro' : ''}`} className={`flex aspect-square items-center justify-center rounded-lg text-xs font-medium ${config?.dataCrisma === cell.date ? 'bg-purple-700 text-white' : meetingDates.has(cell.date) ? 'bg-navy-600 text-white' : cell.sunday ? 'bg-amber-50 text-navy-800' : 'text-gray-600'}`}>{cell.day}</span> : <span key={`empty-${index}`}/>)}</div>
        <div className="mt-4 space-y-1.5 border-t border-gray-100 pt-3 text-xs text-gray-600">{monthAgenda.length ? monthAgenda.map(item => <p key={item.id}>● <strong>{formatDate(item.date)}</strong> · Encontro</p>) : <p>Nenhum encontro programado neste mês.</p>}</div>
        <div className="mt-4 flex flex-wrap gap-2"><Link to="/cronograma" className="btn-secondary min-h-10 text-xs">Ver cronograma <ArrowRight size={14}/></Link><button type="button" onClick={exportCalendar} disabled={pngBusy} className="btn-primary min-h-10 text-xs"><Download size={14}/>{pngBusy ? 'Gerando...' : 'Baixar PNG'}</button></div>
        {pngError && <p role="alert" className="mt-2 text-xs text-red-700">{pngError}</p>}
      </section>
    </div>

    <div className="grid gap-5 lg:grid-cols-5">
      <section className="card lg:col-span-3"><div className="mb-4 flex items-center justify-between"><div><h2 className="text-lg font-bold text-navy-800">Turmas</h2><p className="text-xs text-gray-500">Somente turmas que você pode acompanhar.</p></div><Link to="/turmas" className="text-xs font-semibold text-navy-700 underline">Ver todas</Link></div>{turmaRows.length ? <div className="space-y-2">{turmaRows.map(row => <div key={row.id} className="flex items-center justify-between gap-3 rounded-xl border border-gray-100 bg-[#fffcf7] px-3 py-3"><div className="min-w-0"><p className="truncate text-sm font-semibold text-navy-800">{row.nome}</p><p className="text-xs text-gray-500">{row.members} crismandos</p></div>{row.pending > 0 && <span className="shrink-0 text-xs font-semibold text-amber-900">⚠ {row.pending} com pendências</span>}</div>)}</div> : <p className="text-sm text-gray-500">Nenhuma turma vinculada.</p>}</section>
      <section className="card lg:col-span-2"><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold text-navy-800">Avisos recentes</h2><Link to="/avisos" className="text-xs font-semibold text-navy-700 underline">Ver mural</Link></div>{avisos.length ? <ul className="space-y-3">{avisos.map(item => <li key={item.id} className="border-b border-gray-100 pb-3 last:border-0 last:pb-0"><p className="text-sm font-semibold text-navy-800">{item.titulo}</p><p className="mt-1 line-clamp-2 text-xs text-gray-600">{item.texto}</p><p className="mt-1 text-[11px] text-gray-400">{avisoDate(item.criadoEm)}</p></li>)}</ul> : <p className="text-sm text-gray-500">Nenhum aviso publicado.</p>}</section>
    </div>
  </main>;
}
