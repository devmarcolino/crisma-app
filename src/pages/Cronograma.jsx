import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, query, setDoc, where, deleteDoc } from 'firebase/firestore';
import { ChevronLeft, ChevronRight, CalendarDays, Download, Plus, X, Save, Trash2 } from 'lucide-react';
import { db } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import { dateKey, monthCells, monthLabel, SCHEDULE_TYPES } from '../utils/calendar';
import { loadHolidays } from '../utils/holidays';
import { loadSolemnities } from '../utils/solemnities';
import DateField from '../components/DateField';

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const EMPTY_MEETING = { hasMeeting: true, theme: '', suggestion: '', notes: '' };
const EMPTY_CYCLE = { dataCorte: '', dataCrisma: '', proximaDataCorte: '' };

function solemnityEmoji(name) {
  const value = name.toLocaleLowerCase('pt-BR');
  if (value.includes('pentecost')) return '🕊️';
  if (value.includes('páscoa') || value.includes('ressurreição')) return '✨';
  if (value.includes('natal') || value.includes('natividade')) return '🌟';
  if (value.includes('santa cruz') || value.includes('paixão')) return '✝️';
  if (value.includes('cristo rei')) return '👑';
  if (value.includes('assunção') || value.includes('imaculada') || value.includes('maria')) return '🌹';
  if (value.includes('todos os santos')) return '😇';
  return '⛪';
}

function cycleEventsForDate(cycle, date) {
  return [
    cycle.dataCorte === date && { label: 'Data de corte', emoji: '📌' },
    cycle.dataCrisma === date && { label: 'Crisma', emoji: '🕊️' },
    cycle.proximaDataCorte === date && { label: 'Próxima data de corte', emoji: '📌' },
  ].filter(Boolean);
}

function formatDay(date) {
  return new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' });
}

export async function downloadMonthPng({ year, month, type, meetings, holidays }) {
  const canvas = document.createElement('canvas');
  const width = 1200;
  const rows = Math.max(1, Math.ceil(meetings.length / 2));
  const holidayRows = Math.ceil(holidays.length / 2);
  const height = 350 + rows * 145 + (holidayRows ? 95 + holidayRows * 100 : 0);
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Não foi possível gerar a imagem neste navegador.');
  ctx.scale(2, 2);
  ctx.fillStyle = '#f6f8fb';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#3d271a';
  ctx.fillRect(0, 0, width, 198);
  ctx.fillStyle = '#d9963b';
  ctx.fillRect(0, 194, width, 4);
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 26px Inter, Arial, sans-serif';
  let brand;
  try { brand = new Image(); brand.src = '/brand-logo.png'; await brand.decode(); ctx.drawImage(brand, 52, 20, 155, 155); } catch { brand = null; }
  const titleX = brand ? 225 : 64;
  ctx.fillText('PARÓQUIA SÃO JOÃO CLÍMACO', titleX, 43);
  ctx.font = '700 48px Inter, Arial, sans-serif';
  ctx.fillText('Encontros de Crisma', titleX, 82);
  ctx.font = '400 24px Inter, Arial, sans-serif';
  ctx.fillText(`${type.label}  •  ${monthLabel(year, month)}`, titleX, 146);
  ctx.fillStyle = '#334155';
  ctx.font = '500 23px Inter, Arial, sans-serif';
  ctx.fillText('Dias com encontro', 64, 235);
  if (!meetings.length) {
    ctx.fillStyle = '#64748b';
    ctx.font = '400 26px Inter, Arial, sans-serif';
    ctx.fillText('Nenhum encontro programado neste mês.', 64, 300);
  }
  meetings.forEach((item, index) => {
    const x = 64 + (index % 2) * 544;
    const y = 287 + Math.floor(index / 2) * 145;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(x, y, 516, 112, 18);
    ctx.fill();
    ctx.fillStyle = type.color;
    ctx.fillRect(x, y, 9, 112);
    ctx.fillStyle = '#3d271a';
    ctx.font = '700 31px Inter, Arial, sans-serif';
    ctx.fillText(formatDay(item.date), x + 35, y + 24);
    ctx.fillStyle = '#64748b';
    ctx.font = '400 21px Inter, Arial, sans-serif';
    ctx.fillText('Domingo • Encontro de Crisma', x + 35, y + 68);
  });
  if (holidayRows) {
    const sectionY = 350 + rows * 145;
    ctx.fillStyle = '#92400e';
    ctx.font = '600 23px Inter, Arial, sans-serif';
    ctx.fillText('Feriados e solenidades', 64, sectionY);
    holidays.forEach((item, index) => {
      const x = 64 + (index % 2) * 544;
      const y = sectionY + 48 + Math.floor(index / 2) * 100;
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      ctx.roundRect(x, y, 516, 78, 14);
      ctx.fill();
      ctx.fillStyle = '#92400e';
      ctx.font = '700 23px Inter, Arial, sans-serif';
      ctx.fillText(formatDay(item.date), x + 22, y + 12);
      ctx.font = '400 18px Inter, Arial, sans-serif';
      const sunday = new Date(`${item.date}T12:00:00`).getDay() === 0;
      let name = `${item.name}${sunday ? ' • domingo' : ''}${item.preceito ? ' • Missa de preceito' : ''}`;
      while (ctx.measureText(name).width > 470 && name.length > 1) name = `${name.slice(0, -2)}…`;
      ctx.fillText(name, x + 22, y + 43);
    });
  }
  const link = document.createElement('a');
  link.download = `cronograma-${type.id}-${year}-${String(month + 1).padStart(2, '0')}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export default function Cronograma() {
  const { isCoordenacao, user } = useAuth();
  const today = new Date();
  const [view, setView] = useState({ year: today.getFullYear(), month: today.getMonth() });
  const [typeId, setTypeId] = useState('padrao');
  const [meetings, setMeetings] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [localHolidays, setLocalHolidays] = useState([]);
  const [solemnities, setSolemnities] = useState([]);
  const [precepts, setPrecepts] = useState([]);
  const [cycle, setCycle] = useState(EMPTY_CYCLE);
  const [holidayStatus, setHolidayStatus] = useState('loading');
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState(EMPTY_MEETING);
  const [localForm, setLocalForm] = useState({ date: '', name: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const type = SCHEDULE_TYPES.find(item => item.id === typeId);
  const cells = useMemo(() => monthCells(view.year, view.month), [view.year, view.month]);

  useEffect(() => {
    const start = dateKey(view.year, view.month, 1);
    const end = dateKey(view.year, view.month, new Date(view.year, view.month + 1, 0).getDate());
    const unsubscribe = onSnapshot(query(collection(db, 'cronograma'), where('date', '>=', start), where('date', '<=', end)), snapshot => {
      setMeetings(snapshot.docs.map(item => ({ id: item.id, ...item.data() })));
    }, () => setError('Não foi possível carregar o cronograma. Tente novamente.'));
    return unsubscribe;
  }, [view.year, view.month]);

  useEffect(() => onSnapshot(collection(db, 'feriadosLocais'), snapshot => {
    setLocalHolidays(snapshot.docs.map(item => ({ id: item.id, ...item.data() })));
  }, () => setError('Não foi possível carregar os feriados locais.')), []);

  useEffect(() => onSnapshot(collection(db, 'solenidades'), snapshot => {
    setPrecepts(snapshot.docs.map(item => ({ id: item.id, ...item.data() })));
  }, () => setError('Não foi possível carregar as marcações de preceito.')), []);

  useEffect(() => onSnapshot(doc(db, 'config', 'geral'), snapshot => {
    setCycle(snapshot.exists() ? { ...EMPTY_CYCLE, ...snapshot.data() } : EMPTY_CYCLE);
  }, () => setError('Não foi possível carregar as datas do ciclo.')), []);

  useEffect(() => {
    let active = true;
    loadSolemnities(view.year).then(items => { if (active) setSolemnities(items); }).catch(() => { if (active) setError('Não foi possível carregar as solenidades.'); });
    return () => { active = false; };
  }, [view.year]);

  useEffect(() => {
    const controller = new AbortController();
    loadHolidays(view.year, controller.signal).then(({ items, fallback }) => {
      setHolidays(items);
      setHolidayStatus(fallback ? 'fallback' : 'ready');
    }).catch(error => { if (error.name !== 'AbortError') setHolidayStatus('fallback'); });
    return () => controller.abort();
  }, [view.year]);

  const meetingByDate = new Map(meetings.filter(item => item.type === typeId).map(item => [item.date, item]));
  const holidayByDate = new Map([...holidays, ...localHolidays].map(item => [item.date, item]));
  const solemnityByDate = new Map(solemnities.map(item => [item.date, item]));
  const preceptByDate = new Map(precepts.map(item => [item.date, item]));
  const scheduled = meetings.filter(item => item.type === typeId && item.hasMeeting).sort((a, b) => a.date.localeCompare(b.date));
  const monthPrefix = `${view.year}-${String(view.month + 1).padStart(2, '0')}`;
  const monthHolidays = [...holidayByDate.values()].filter(item => item.date?.startsWith(monthPrefix)).sort((a, b) => a.date.localeCompare(b.date));
  const monthSolemnities = solemnities.filter(item => item.date.startsWith(monthPrefix)).map(item => ({ ...item, preceito: preceptByDate.get(item.date)?.preceito === true }));
  const monthCycleEvents = [
    { date: cycle.dataCorte, label: 'Data de corte', emoji: '📌' },
    { date: cycle.dataCrisma, label: 'Crisma', emoji: '🕊️' },
    { date: cycle.proximaDataCorte, label: 'Próxima data de corte', emoji: '📌' },
  ].filter(item => item.date?.startsWith(monthPrefix));
  const pngEvents = [...monthHolidays, ...monthSolemnities].sort((a, b) => a.date.localeCompare(b.date));

  const setPrecept = async (item, checked) => {
    setSaving(true); setError('');
    try { await setDoc(doc(db, 'solenidades', item.date), { date: item.date, name: item.name, preceito: checked, updatedAt: new Date().toISOString(), updatedBy: user.uid }); }
    catch { setError('Não foi possível salvar a marcação de preceito.'); }
    finally { setSaving(false); }
  };

  const changeMonth = offset => {
    const next = new Date(view.year, view.month + offset, 1, 12);
    setView({ year: next.getFullYear(), month: next.getMonth() });
    setSelected(null);
  };

  const openDay = date => {
    const item = meetingByDate.get(date);
    setSelected(date);
    setForm(item ? { hasMeeting: item.hasMeeting, theme: item.theme || '', suggestion: item.suggestion || '', notes: item.notes || '' } : EMPTY_MEETING);
    setError('');
  };

  const saveMeeting = async () => {
    if (!selected || !isCoordenacao) return;
    setSaving(true);
    setError('');
    try {
      await setDoc(doc(db, 'cronograma', `${typeId}_${selected}`), { date: selected, type: typeId, ...form, updatedAt: new Date().toISOString() });
      setSelected(null);
    } catch { setError('Não foi possível salvar o encontro. Confira sua conexão e tente novamente.'); }
    finally { setSaving(false); }
  };

  const saveLocalHoliday = async event => {
    event.preventDefault();
    if (!isCoordenacao || !localForm.date || !localForm.name.trim()) return;
    setSaving(true);
    setError('');
    try {
      await setDoc(doc(db, 'feriadosLocais', localForm.date), { date: localForm.date, name: localForm.name.trim() });
      setLocalForm({ date: '', name: '' });
    } catch { setError('Não foi possível salvar o feriado local.'); }
    finally { setSaving(false); }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="flex items-center gap-2 text-2xl font-bold text-navy-700"><CalendarDays size={25}/>Cronograma</h1><p className="mt-1 text-sm text-gray-600">Planeje os domingos e compartilhe os dias de encontro com as famílias.</p></div>
        <button type="button" onClick={async () => { try { await downloadMonthPng({ year: view.year, month: view.month, type, meetings: scheduled, holidays: pngEvents }); } catch (error) { setError(error.message); } }} className="btn-secondary min-h-11 text-sm"><Download size={17}/>Baixar PNG para os pais</button>
      </div>

      <div role="tablist" aria-label="Tipo de cronograma" className="grid grid-cols-2 gap-2 rounded-xl bg-white p-1 shadow-sm">
        {SCHEDULE_TYPES.map(item => <button key={item.id} type="button" role="tab" aria-selected={typeId === item.id} onClick={() => { setTypeId(item.id); setSelected(null); }} className={`min-h-11 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${typeId === item.id ? item.id === 'padrao' ? 'bg-navy-600 text-white' : 'bg-gold-400 text-navy-800' : 'text-gray-600 hover:bg-gray-100'}`}>{item.shortLabel}</button>)}
      </div>

      <section className="card p-3 sm:p-5" aria-label="Calendário mensal">
        <div className="mb-4 flex items-center justify-between gap-2">
          <button type="button" onClick={() => changeMonth(-1)} aria-label="Mês anterior" className="touch-target rounded-lg text-navy-700 hover:bg-navy-50"><ChevronLeft/></button>
          <h2 className="text-center text-lg font-bold capitalize text-navy-700 sm:text-xl">{monthLabel(view.year, view.month)}</h2>
          <button type="button" onClick={() => changeMonth(1)} aria-label="Próximo mês" className="touch-target rounded-lg text-navy-700 hover:bg-navy-50"><ChevronRight/></button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-gray-500 sm:gap-2">{WEEKDAYS.map(day => <div key={day} className="py-2">{day}</div>)}</div>
        <div className="grid grid-cols-7 gap-1 sm:gap-2">{cells.map((cell, index) => {
          if (!cell) return <div key={`empty-${index}`} aria-hidden="true"/>;
          const item = meetingByDate.get(cell.date);
          const holiday = holidayByDate.get(cell.date);
          const solemnity = solemnityByDate.get(cell.date);
          const preceito = preceptByDate.get(cell.date)?.preceito === true;
          const hasMeeting = item?.hasMeeting;
          const cycleEvents = cycleEventsForDate(cycle, cell.date);
          const interactive = cell.sunday || Boolean(holiday || solemnity || cycleEvents.length);
          return <button key={cell.date} type="button" onClick={() => interactive && openDay(cell.date)} disabled={!interactive} aria-label={`${formatDay(cell.date)}${holiday ? `, feriado: ${holiday.name}` : ''}${solemnity ? `, solenidade: ${solemnity.name}` : ''}${preceito ? ', missa de preceito confirmada' : ''}${cycleEvents.map(event => `, ${event.label}`).join('')}${hasMeeting ? ', com encontro' : ''}`} className={`relative flex min-h-24 min-w-0 flex-col gap-1 overflow-hidden rounded-lg border p-1 text-left transition-all sm:min-h-28 sm:p-2 ${solemnity ? 'border-purple-700 bg-purple-700 text-white' : cycleEvents.length ? 'border-rose-300 bg-rose-50' : holiday ? 'border-amber-300 bg-amber-50' : hasMeeting ? typeId === 'padrao' ? 'border-navy-300 bg-navy-50' : 'border-gold-300 bg-gold-50' : 'border-gray-100 bg-white'} ${interactive ? 'cursor-pointer hover:-translate-y-0.5 hover:shadow-md' : 'cursor-default'} disabled:opacity-100`}>
            <span className={`text-sm font-bold ${solemnity ? 'text-white' : cell.sunday ? 'text-navy-800' : 'text-gray-600'}`}>{cell.day}</span>
            {cycleEvents.map(event => <span key={event.label} className={`w-full break-words text-[10px] font-bold leading-tight ${solemnity ? 'text-white' : 'text-rose-900'}`}>{event.emoji} {event.label}</span>)}
            {solemnity && <span className="w-full break-words text-[10px] font-semibold leading-tight text-white" title={solemnity.name}>{solemnityEmoji(solemnity.name)} {solemnity.name}</span>}
            {preceito && solemnity && <span className="w-full text-[9px] font-bold leading-tight text-purple-100">Preceito</span>}
            {holiday && !solemnity && <span title={holiday.name} className="w-full break-words text-[10px] font-semibold leading-tight text-amber-900">🎉 {holiday.name}</span>}
            {hasMeeting && <span className={`mt-auto w-full rounded px-0.5 py-0.5 text-center text-[10px] font-semibold leading-tight sm:text-xs ${solemnity ? 'bg-purple-950 text-white' : typeId === 'padrao' ? 'bg-navy-600 text-white' : 'bg-gold-400 text-navy-900'}`}><span className="sm:hidden">Enc.</span><span className="hidden sm:inline">Encontro</span></span>}
            {cell.sunday && !item && !holiday && <span className="mt-auto hidden text-[10px] text-gray-400 sm:block">{isCoordenacao ? 'Planejar' : 'Sem encontro'}</span>}
          </button>;
        })}</div>
        <div className="mt-4 flex flex-wrap gap-3 text-xs text-gray-600"><span><i className="mr-1 inline-block h-3 w-3 rounded bg-amber-200"/>Feriado — sugestão de pausa</span><span><i className="mr-1 inline-block h-3 w-3 rounded bg-purple-700"/>Solenidade litúrgica</span><span>📌 Data de corte</span><span>🕊️ Crisma</span><span><i className="mr-1 inline-block h-3 w-3 rounded" style={{ background: type.color }}/>Encontro programado</span></div>
        {holidayStatus === 'fallback' && <p className="mt-3 text-xs text-amber-800">Feriados externos indisponíveis. Exibindo a lista local de reserva.</p>}
      </section>

      {monthCycleEvents.length > 0 && <section className="card"><h2 className="section-title mb-3">Datas do ciclo neste mês</h2><ul className="space-y-2">{monthCycleEvents.map(item => <li key={`${item.date}-${item.label}`} className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-950">{item.emoji} {formatDay(item.date)} · {item.label}</li>)}</ul></section>}

      <section className="card"><h2 className="section-title mb-3">Encontros do mês</h2>{scheduled.length ? <ul className="space-y-2">{scheduled.map(item => <li key={item.id}><button type="button" onClick={() => openDay(item.date)} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-gray-100 px-3 py-2 text-left hover:bg-gray-50"><span className="font-semibold text-navy-700">{formatDay(item.date)}</span><span className="text-sm text-gray-600">Ver detalhes</span></button></li>)}</ul> : <p className="text-sm text-gray-500">Nenhum encontro programado neste mês.</p>}</section>

      <section className="card"><h2 className="section-title mb-1">Solenidades do mês</h2><p className="mb-3 text-sm text-gray-600">Sugestões do calendário litúrgico brasileiro. A coordenação confirma quais datas têm missa de preceito na paróquia.</p>{monthSolemnities.length ? <ul className="space-y-2">{monthSolemnities.map(item => <li key={item.date} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-purple-50 px-3 py-2 text-sm"><span>{solemnityEmoji(item.name)} {formatDay(item.date)} · {item.name}</span>{isCoordenacao ? <label className="flex min-h-11 items-center gap-2 font-medium"><input type="checkbox" checked={item.preceito} disabled={saving} onChange={event => setPrecept(item, event.target.checked)} className="h-5 w-5 accent-navy-600"/>Missa de preceito</label> : item.preceito && <span className="font-semibold text-purple-800">Missa de preceito</span>}</li>)}</ul> : <p className="text-sm text-gray-500">Nenhuma solenidade sugerida para este mês.</p>}</section>

      {isCoordenacao && <section className="card"><h2 className="section-title mb-1">Feriados locais</h2><p className="mb-4 text-sm text-gray-600">Adicione feriados municipais ou da paróquia. O destaque amarelo é apenas uma recomendação; você decide se haverá encontro.</p><form onSubmit={saveLocalHoliday} className="flex flex-wrap items-end gap-2"><label className="min-w-0 basis-full text-sm sm:min-w-36 sm:flex-1">Data<DateField required value={localForm.date} onChange={event => setLocalForm({ ...localForm, date: event.target.value })} label="Data do feriado local" className="mt-1"/></label><label className="min-w-0 basis-full text-sm sm:min-w-48 sm:flex-[2]">Nome<input required maxLength={80} value={localForm.name} onChange={event => setLocalForm({ ...localForm, name: event.target.value })} className="input-field mt-1"/></label><button disabled={saving} className="btn-primary min-h-11"><Plus size={16}/>Adicionar</button></form><ul className="mt-3 space-y-1">{localHolidays.filter(item => item.date?.startsWith(`${view.year}-${String(view.month + 1).padStart(2, '0')}`)).map(item => <li key={item.id} className="flex items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm"><span>{formatDay(item.date)} · {item.name}</span><button type="button" aria-label={`Remover feriado de ${formatDay(item.date)}`} onClick={async () => { if (window.confirm('Remover este feriado local?')) await deleteDoc(doc(db, 'feriadosLocais', item.id)); }} className="touch-target text-red-700"><Trash2 size={16}/></button></li>)}</ul></section>}

      {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      {selected && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3" role="presentation"><div role="dialog" aria-modal="true" aria-label={`Detalhes de ${formatDay(selected)}`} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6"><div className="mb-4 flex items-start justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wide" style={{ color: type.color }}>{type.label}</p><h2 className="text-xl font-bold text-navy-700">{formatDay(selected)}</h2></div><button type="button" aria-label="Fechar" onClick={() => setSelected(null)} className="touch-target rounded-lg hover:bg-gray-100"><X size={20}/></button></div>{cycleEventsForDate(cycle, selected).map(event => <p key={event.label} className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-950">{event.emoji} {event.label}</p>)}{solemnityByDate.get(selected) && <p className="mb-3 rounded-lg bg-purple-700 px-3 py-2 text-sm font-semibold text-white">{solemnityEmoji(solemnityByDate.get(selected).name)} {solemnityByDate.get(selected).name}{preceptByDate.get(selected)?.preceito ? ' · Missa de preceito' : ''}</p>}{holidayByDate.get(selected) && <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Feriado: {holidayByDate.get(selected).name}. Considere uma pausa; a decisão é da coordenação.</p>}{new Date(`${selected}T12:00:00`).getDay() === 0 && (isCoordenacao ? <div className="space-y-4"><label className="flex min-h-11 items-center gap-3 text-sm font-medium text-navy-700"><input type="checkbox" checked={form.hasMeeting} onChange={event => setForm({ ...form, hasMeeting: event.target.checked })} className="h-5 w-5 accent-navy-600"/>Haverá encontro neste domingo</label>{form.hasMeeting && <><label className="block text-sm font-medium">Tema<input maxLength={120} value={form.theme} onChange={event => setForm({ ...form, theme: event.target.value })} className="input-field mt-1" placeholder="Ex.: Os dons do Espírito Santo"/></label><label className="block text-sm font-medium">Sugestão para o encontro<textarea maxLength={500} value={form.suggestion} onChange={event => setForm({ ...form, suggestion: event.target.value })} className="input-field mt-1 min-h-20"/></label><label className="block text-sm font-medium">Observações internas<textarea maxLength={500} value={form.notes} onChange={event => setForm({ ...form, notes: event.target.value })} className="input-field mt-1 min-h-20"/></label></>}<button type="button" disabled={saving} onClick={saveMeeting} className="btn-primary min-h-11"><Save size={17}/>{saving ? 'Salvando...' : 'Salvar encontro'}</button></div> : <div className="space-y-3 text-sm"><p className="font-semibold text-navy-700">{form.hasMeeting && meetingByDate.has(selected) ? 'Encontro programado' : 'Sem encontro programado'}</p>{form.theme && <p><strong>Tema:</strong> {form.theme}</p>}{form.suggestion && <p><strong>Sugestão:</strong> {form.suggestion}</p>}{form.notes && <p><strong>Observações:</strong> {form.notes}</p>}</div>)}</div></div>}
    </div>
  );
}
