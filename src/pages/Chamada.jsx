import { useEffect, useRef, useState } from 'react';
import { collection, onSnapshot, getDocs, query, where, writeBatch, doc, documentId } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../contexts/AuthContext';
import { Printer, ClipboardList, MessageCircle, Save, Download } from 'lucide-react';
import { escapeHtml } from '../utils/escapeHtml';
import { recordAlertCounts, recordAlerts } from '../utils/turmaLinks';
import RecordAlerts from '../components/RecordAlerts';
import DateField from '../components/DateField';
import { accessApi } from '../utils/accessApi';

function whatsappUrl(tel, nome) {
  const num = tel.replace(/\D/g, '');
  const full = num.startsWith('55') ? num : '55' + num;
  const msg = encodeURIComponent(`Olá! Sentimos a falta do ${nome} no encontro de hoje da Crisma na Paróquia São João Clímaco. Está tudo bem?`);
  return `https://wa.me/${full}?text=${msg}`;
}
function getDomingos(inicio, fim) {
  if (!inicio || !fim) return [];
  const domingos = [];
  const d = new Date(inicio + 'T12:00:00');
  const end = new Date(fim + 'T12:00:00');
  if (isNaN(d) || isNaN(end) || d > end) return [];
  while (d.getDay() !== 0) d.setDate(d.getDate() + 1);
  while (d <= end) {
    domingos.push(d.toISOString().slice(0, 10));
    d.setDate(d.getDate() + 7);
  }
  return domingos;
}

function fmtData(iso) {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

function fmtDataLonga(iso) {
  return new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
}

const LINHAS_POR_PAGINA = 14;

function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

// Gera HTML puro para impressão — abre em janela nova como um recibo real
function gerarHTMLImpressao({ turma, membros, domingos, presencas, dataInicio, dataFim }) {
  const catNomes = turma?.catequistasNomes?.join(', ') || turma?.catequistaNome || '—';
  const paginas = [];
  for (let i = 0; i < membros.length; i += LINHAS_POR_PAGINA) {
    paginas.push(membros.slice(i, i + LINHAS_POR_PAGINA));
  }
  if (paginas.length === 0) paginas.push([]);

  const colWidth = Math.max(22, Math.floor(500 / (domingos.length + 3)));

  const paginasHTML = paginas.map((pMembros, pi) => {
    const linhasVazias = Array.from({ length: LINHAS_POR_PAGINA - pMembros.length });

    const linhas = pMembros.map((m, i) => {
      let p = 0, f = 0;
      domingos.forEach(d => {
        const s = presencas[d]?.[m.id];
        if (s === 'P') p++; else if (s === 'F') f++;
      });
      const bg = i % 2 === 0 ? '#ffffff' : '#f9fafb';
      const alerts = recordAlerts(m).map(item => item.label);
      const colunas = domingos.map(d => {
        const s = presencas[d]?.[m.id] || '';
        const bgCell = s === 'P' ? '#dcfce7' : s === 'F' ? '#fee2e2' : '#ffffff';
        const color = s === 'P' ? '#15803d' : s === 'F' ? '#dc2626' : '#000';
        return `<td style="border:1px solid #ccc;text-align:center;width:${colWidth}px;background:${bgCell};color:${color};font-weight:bold;font-size:11px;">${s}</td>`;
      }).join('');
      return `<tr style="background:${bg};">
        <td style="border:1px solid #ccc;padding:4px 6px;font-size:11px;min-width:170px;max-width:245px;">${pi * LINHAS_POR_PAGINA + i + 1}. ${escapeHtml(m.nome)}${alerts.length ? `<div style="margin-top:2px;font-size:8px;line-height:1.2;color:#92400e;">${alerts.map(escapeHtml).join(' · ')}</div>` : ''}</td>
        ${colunas}
        <td style="border:1px solid #ccc;text-align:center;color:#15803d;font-weight:bold;font-size:11px;background:#f0fdf4;">${p || ''}</td>
        <td style="border:1px solid #ccc;text-align:center;color:#dc2626;font-weight:bold;font-size:11px;background:#fef2f2;">${f || ''}</td>
      </tr>`;
    }).join('');

    const linhasVaziasHTML = linhasVazias.map((_, i) => {
      const bg = (pMembros.length + i) % 2 === 0 ? '#ffffff' : '#f9fafb';
      const colunas = domingos.map(() => `<td style="border:1px solid #e5e7eb;height:22px;"></td>`).join('');
      return `<tr style="background:${bg};">
        <td style="border:1px solid #e5e7eb;height:22px;"></td>
        ${colunas}
        <td style="border:1px solid #e5e7eb;background:#f0fdf4;"></td>
        <td style="border:1px solid #e5e7eb;background:#fef2f2;"></td>
      </tr>`;
    }).join('');

    const cabecalhoColunas = domingos.map(d =>
      `<th style="border:1px solid #9ca3af;padding:4px 2px;text-align:center;font-size:9px;background:#57351f;color:white;width:${colWidth}px;">${fmtData(d)}</th>`
    ).join('');

    const pageBreak = pi < paginas.length - 1 ? 'page-break-after:always;' : '';

    return `
    <div style="${pageBreak}padding:20px;font-family:Arial,sans-serif;">
      <div style="text-align:center;border-bottom:2px solid #57351f;padding-bottom:10px;margin-bottom:12px;">
        <div style="font-size:16px;font-weight:bold;color:#57351f;">Paróquia São João Clímaco</div>
        <div style="font-size:13px;font-weight:600;margin-top:3px;">Lista de Presença — Crisma</div>
        <div style="font-size:10px;color:#374151;margin-top:5px;">
          Turma: <b>${escapeHtml(turma?.nome || '—')}</b> &nbsp;|&nbsp;
          Sala: <b>${escapeHtml(turma?.sala || '—')}</b> &nbsp;|&nbsp;
          Catequista(s): <b>${escapeHtml(catNomes)}</b>
        </div>
        <div style="font-size:9px;color:#6b7280;margin-top:3px;">
          Período: ${fmtDataLonga(dataInicio)} a ${fmtDataLonga(dataFim)} · ${domingos.length} encontro${domingos.length !== 1 ? 's' : ''}
          ${paginas.length > 1 ? ` · Folha ${pi + 1} de ${paginas.length}` : ''}
        </div>
      </div>

      <table style="width:100%;border-collapse:collapse;table-layout:auto;">
        <thead>
          <tr>
            <th style="border:1px solid #9ca3af;padding:5px 8px;text-align:left;font-size:10px;background:#57351f;color:white;">Crismando</th>
            ${cabecalhoColunas}
            <th style="border:1px solid #9ca3af;padding:4px;text-align:center;font-size:9px;background:#0e2032;color:white;width:28px;">P</th>
            <th style="border:1px solid #9ca3af;padding:4px;text-align:center;font-size:9px;background:#0e2032;color:white;width:28px;">F</th>
          </tr>
        </thead>
        <tbody>
          ${linhas}
          ${linhasVaziasHTML}
        </tbody>
      </table>

      <div style="display:flex;justify-content:space-between;margin-top:14px;font-size:9px;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:8px;">
        <span>Alunos nesta folha: <b>${pMembros.length}</b> · Total geral: <b>${membros.length}</b></span>
        <span>Assinatura: _________________________________</span>
      </div>
    </div>`;
  }).join('');

  return `<!DOCTYPE html>
<html><head>
<meta charset="UTF-8">
<title>Lista de Presença — ${escapeHtml(turma?.nome || 'Crisma')}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: white; }
  @media print {
    @page { margin: 10mm; size: A4 landscape; }
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
</style>
</head><body>${paginasHTML}</body></html>`;
}

export default function Chamada() {
  const { user, isCoordenacao } = useAuth();
  const [turmas, setTurmas] = useState([]);
  const [crismandos, setCrismandos] = useState([]);
  const [turmaId, setTurmaId] = useState('');
  const [modo, setModo] = useState('digital');
  const [mobileSunday, setMobileSunday] = useState('');

  const [initialDates] = useState(() => { const start = new Date(); const end = new Date(start); end.setDate(end.getDate() + 90); return { start: localDateKey(start), end: localDateKey(end) }; });
  const [dataInicio, setDataInicio] = useState(initialDates.start);
  const [dataFim, setDataFim] = useState(initialDates.end);

  // presencas: { 'YYYY-MM-DD': { crismandoId: 'P'|'F' } }
  const [presencas, setPresencas] = useState({});
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [loadError, setLoadError] = useState('');
  const pendingChanges = useRef(new Map());

  useEffect(() => {
    if (!isCoordenacao) {
      let active = true;
      accessApi('/me/overview', null, true, 'GET').then(data => {
        if (active) { setTurmas(data.turmas); setCrismandos(data.crismandos); }
      }).catch(() => { if (active) setLoadError('Não foi possível carregar suas turmas.'); });
      return () => { active = false; };
    }
    const unsubT = onSnapshot(collection(db, 'turmas'), snap => {
      const all = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(t => t.ativo !== false);
      setTurmas(isCoordenacao ? all : all.filter(t =>
        t.catequistaIds?.includes(user?.uid) || t.catequistaId === user?.uid
      ));
    });
    return () => { unsubT(); };
  }, [isCoordenacao, user?.uid]);

  useEffect(() => {
    if (!isCoordenacao) return;
    const memberIds = turmas.find(t => t.id === turmaId)?.crismandoIds || [];
    if (!turmaId || memberIds.length === 0) return;
    let active = true;
    const groups = [];
    for (let offset = 0; offset < memberIds.length; offset += 30) groups.push(memberIds.slice(offset, offset + 30));
    Promise.all(groups.map(ids => getDocs(query(collection(db, 'crismandos'), where(documentId(), 'in', ids))))).then(results => {
      if (active) setCrismandos(results.flatMap(result => result.docs.map(item => ({ id: item.id, ...item.data() }))).filter(member => member.ativo !== false));
    }).catch(() => { if (active) setLoadError('Não foi possível carregar os crismandos da turma.'); });
    return () => { active = false; };
  }, [isCoordenacao, turmaId, turmas]);

  // Consulta somente o intervalo visível da turma.
  useEffect(() => {
    if (!turmaId) return;
    let active = true;
    const startedAt = performance.now();
    setCarregando(true);
    setLoadError('');
    getDocs(query(collection(db, 'chamadas'), where('turmaId', '==', turmaId), where('data', '>=', dataInicio), where('data', '<=', dataFim))).then(snap => {
      if (!active) return;
      const map = {};
      snap.docs.forEach(d => {
        const { data, crismandoId, status } = d.data();
        if (!map[data]) map[data] = {};
        map[data][crismandoId] = status;
      });
      setPresencas(previous => {
        const next = { ...previous, ...map };
        for (const [key, change] of pendingChanges.current) {
          if (key.startsWith(`${turmaId}_`)) next[change.data] = { ...(next[change.data] || {}), [change.crismandoId]: previous[change.data]?.[change.crismandoId] || '' };
        }
        return next;
      });
      setCarregando(false);
      performance.measure('crisma:chamada:carregar', { start: startedAt, end: performance.now() });
    }).catch(() => { if (active) { setCarregando(false); setLoadError('Não foi possível carregar a chamada. Selecione a turma novamente.'); } });
    return () => { active = false; };
  }, [turmaId, dataInicio, dataFim]);

  const selectTurma = nextId => {
    pendingChanges.current.clear();
    setPresencas({});
    if (isCoordenacao) setCrismandos([]);
    setLoadError('');
    setCarregando(Boolean(nextId));
    setTurmaId(nextId);
  };

  const turmaAtual = turmas.find(t => t.id === turmaId);
  const membros = crismandos
    .filter(c => turmaAtual?.crismandoIds?.includes(c.id))
    .sort((a, b) => a.nome.localeCompare(b.nome));
  const pending = recordAlertCounts(membros);

  // domingos computados do período — sem causar re-fetch
  const domingos = getDomingos(dataInicio, dataFim);
  const activeSunday = domingos.includes(mobileSunday) ? mobileSunday : domingos[0];

  const marcarStatus = (data, crismandoId, proximo) => {
    if ((presencas[data]?.[crismandoId] || '') === proximo) return;
    pendingChanges.current.set(`${turmaId}_${data}_${crismandoId}`, { data, crismandoId });
    setSalvo(false);
    setPresencas(p => ({
      ...p,
      [data]: { ...(p[data] || {}), [crismandoId]: proximo }
    }));
  };
  const marcar = (data, crismandoId, statusAtual) => {
    // Ciclo da tabela ampla: vazio → P → F → vazio.
    marcarStatus(data, crismandoId, statusAtual === 'P' ? 'F' : statusAtual === 'F' ? '' : 'P');
  };

  const salvarTudo = async () => {
    if (!turmaId) return;
    const startedAt = performance.now();
    setSalvando(true);
    setSaveError('');
    try {
      const changes = [...pendingChanges.current.entries()];
      const memberById = new Map(membros.map(member => [member.id, member]));
      for (let offset = 0; offset < changes.length; offset += 450) {
        const chunk = changes.slice(offset, offset + 450);
        const batch = writeBatch(db);
        for (const [docId, { data, crismandoId }] of chunk) {
          const reference = doc(db, 'chamadas', docId);
          const status = presencas[data]?.[crismandoId] || '';
          if (status === 'P' || status === 'F') {
            batch.set(reference, {
              turmaId, data, crismandoId, crismandoNome: memberById.get(crismandoId)?.nome || '',
              status, turmaAula: turmaAtual?.nome || '', registradoEm: new Date().toISOString(),
            });
          } else {
            batch.delete(reference);
          }
        }
        await batch.commit();
        for (const [docId] of chunk) pendingChanges.current.delete(docId);
      }
      setSalvo(true);
      performance.measure('crisma:chamada:salvar', { start: startedAt, end: performance.now() });
      setTimeout(() => setSalvo(false), 3000);
    } catch {
      setSaveError('Não foi possível salvar toda a chamada. Tente novamente; as alterações pendentes continuam nesta tela.');
    } finally { setSalvando(false); }
  };

  const statsAluno = (crismandoId) => {
    let p = 0, f = 0;
    domingos.forEach(d => {
      const s = presencas[d]?.[crismandoId];
      if (s === 'P') p++; else if (s === 'F') f++;
    });
    return { p, f };
  };

  // Impressão: abre janela nova com HTML puro
  const handleImprimir = () => {
    if (!turmaId || membros.length === 0) return alert('Selecione uma turma com alunos.');
    const html = gerarHTMLImpressao({ turma: turmaAtual, membros, domingos, presencas, dataInicio, dataFim });
    const win = window.open('', '_blank', 'width=1100,height=800');
    win.document.write(html);
    win.document.close();
    win.onload = () => { win.focus(); win.print(); };
  };

  // Exportar chamada para XLS
  const exportarChamadaXLS = async () => {
    if (!turmaId || membros.length === 0) return alert('Selecione uma turma com alunos.');
    const XLSX = await import('xlsx');
    const cabecalho = ['Nº', 'Nome', 'Pendências', ...domingos.map(fmtData), 'Total P', 'Total F', '% Presença'];
    const linhas = membros.map((m, i) => {
      const { p, f } = statsAluno(m.id);
      const total = p + f;
      const pct = total > 0 ? Math.round((p / total) * 100) + '%' : '—';
      return [i + 1, m.nome, recordAlerts(m).map(item => item.label).join('; '), ...domingos.map(d => presencas[d]?.[m.id] || ''), p, f, pct];
    });
    const ws = XLSX.utils.aoa_to_sheet([cabecalho, ...linhas]);
    ws['!cols'] = [{ wch: 4 }, { wch: 30 }, { wch: 65 }, ...domingos.map(() => ({ wch: 6 })), { wch: 8 }, { wch: 8 }, { wch: 10 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Chamada');
    XLSX.writeFile(wb, `chamada_${turmaAtual?.nome || 'turma'}_${dataInicio}_${dataFim}.xlsx`);
  };

  return (
    <div className="p-6 max-w-full mx-auto space-y-5">
      {/* CONTROLES */}
      <h1 className="text-2xl font-bold text-navy-700 flex items-center gap-2">
        <ClipboardList size={22} /> Chamada
      </h1>

      <div className="card space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Turma</label>
            <select value={turmaId} onChange={e => selectTurma(e.target.value)} className="input-field">
              <option value="">Selecionar turma...</option>
              {turmas.map(t => <option key={t.id} value={t.id}>{t.nome} — {t.sala}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Início do período</label>
            <DateField value={dataInicio} onChange={e => setDataInicio(e.target.value)} label="Início do período"/>
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Fim do período</label>
            <DateField value={dataFim} onChange={e => setDataFim(e.target.value)} label="Fim do período"/>
          </div>
          <div className="flex items-end">
            <p className="text-xs text-gray-500 pb-2">
              {domingos.length} domingo{domingos.length !== 1 ? 's' : ''} · {membros.length} alunos
            </p>
          </div>
        </div>

        <div className="flex gap-2">
          <button onClick={() => setModo('digital')}
            className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${modo === 'digital' ? 'bg-navy-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
            📊 Tabela Digital
          </button>
          <button onClick={() => setModo('impressao')}
            className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${modo === 'impressao' ? 'bg-navy-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
            🖨️ Impressão / Exportar
          </button>
        </div>
      </div>

      {!turmaId && (
        <div className="card text-center py-10">
          <ClipboardList size={32} className="text-gray-300 mx-auto mb-2" />
          <p className="text-gray-400">Selecione uma turma para ver a tabela de chamada.</p>
        </div>
      )}
      {loadError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{loadError}</p>}
      {turmaId && membros.length > 0 && (pending.withoutFicha > 0 || pending.withMissingDocuments > 0 || pending.withoutLgpd > 0) && <section aria-label="Pendências da turma" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><p className="font-semibold">Pendências para lembrar na chamada</p><div className="mt-1 flex flex-wrap gap-x-4 gap-y-1"><span>📁 {pending.withoutFicha} sem link da ficha</span><span>⚠️ {pending.withMissingDocuments} com documentos pendentes</span><span>✍️ {pending.withoutLgpd} com termo LGPD pendente</span></div><p className="mt-1 text-xs">Confira os avisos ao lado de cada nome. A presença pode ser registrada normalmente.</p></section>}

      {/* MODO DIGITAL */}
      {turmaId && modo === 'digital' && (
        <div className="space-y-3">
          {carregando ? (
            <div className="card text-center py-8 text-gray-400">Carregando presenças...</div>
          ) : membros.length === 0 ? (
            <div className="card text-center py-8 text-gray-400">Esta turma não tem crismandos vinculados.</div>
          ) : (
            <>
              <div className="space-y-3 md:hidden">
                {domingos.length > 0 ? <>
                  <label className="block text-sm font-semibold text-navy-800">Domingo da chamada
                    <select value={activeSunday} onChange={event => setMobileSunday(event.target.value)} className="input-field mt-1 min-h-11">
                      {domingos.map(day => <option key={day} value={day}>{new Date(`${day}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}</option>)}
                    </select>
                  </label>
                  <p className="text-xs text-gray-600">Selecione Presente, Falta ou limpe a marcação. Depois toque em Salvar chamada.</p>
                  <div className="space-y-2">{membros.map(m => {
                    const status = presencas[activeSunday]?.[m.id] || '';
                    const tel = m.telefone?.replace(/\D/g, '');
                    return <div key={m.id} className="rounded-xl border border-navy-100 bg-white p-3 shadow-sm">
                      <div className="flex min-w-0 items-start gap-2">
                        <p className="min-w-0 flex-1 text-sm font-semibold leading-snug text-navy-800">{m.nome}</p>
                        <RecordAlerts crismando={m}/>
                        {tel && <a href={whatsappUrl(tel, m.nome)} target="_blank" rel="noopener noreferrer" aria-label={`Abrir WhatsApp para ${m.nome}`} className="touch-target shrink-0 text-green-600"><MessageCircle size={18}/></a>}
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-2" role="group" aria-label={`Presença de ${m.nome}`}>
                        <button type="button" disabled={salvando || carregando} onClick={() => marcarStatus(activeSunday, m.id, 'P')} aria-pressed={status === 'P'} className={`min-h-11 rounded-lg border text-sm font-semibold ${status === 'P' ? 'border-green-600 bg-green-600 text-white' : 'border-green-200 bg-green-50 text-green-800'}`}>Presente</button>
                        <button type="button" disabled={salvando || carregando} onClick={() => marcarStatus(activeSunday, m.id, 'F')} aria-pressed={status === 'F'} className={`min-h-11 rounded-lg border text-sm font-semibold ${status === 'F' ? 'border-red-600 bg-red-600 text-white' : 'border-red-200 bg-red-50 text-red-800'}`}>Falta</button>
                        <button type="button" disabled={salvando || carregando} onClick={() => marcarStatus(activeSunday, m.id, '')} aria-label={`Limpar presença de ${m.nome}`} className="min-h-11 rounded-lg border border-gray-200 bg-gray-50 text-sm font-medium text-gray-700">Limpar</button>
                      </div>
                    </div>;
                  })}</div>
                </> : <p className="card text-sm text-gray-600">Escolha um período que contenha ao menos um domingo.</p>}
              </div>
              <div className="hidden rounded-xl border border-gray-200 overflow-hidden md:block">
                <div className="overflow-x-auto">
                  <table className="text-sm border-collapse" style={{ minWidth: 'max-content', width: '100%' }}>
                    <thead>
                      <tr>
                        <th className="bg-navy-700 text-white px-4 py-3 text-left font-semibold border-r border-navy-600 sticky left-0 z-20" style={{ minWidth: 270 }}>
                          Crismando
                        </th>
                        {domingos.map(d => (
                          <th key={d} className="bg-navy-600 text-white px-2 py-3 text-center font-medium border-r border-navy-500 text-xs" style={{ minWidth: 52 }}>
                            {fmtData(d)}
                          </th>
                        ))}
                        <th className="bg-navy-800 text-white px-3 py-3 text-center font-semibold text-xs" style={{ minWidth: 44 }}>P</th>
                        <th className="bg-navy-800 text-white px-3 py-3 text-center font-semibold text-xs" style={{ minWidth: 44 }}>F</th>
                      </tr>
                    </thead>
                    <tbody>
                      {membros.map((m, i) => {
                        const { p, f } = statsAluno(m.id);
                        const tel = m.telefone?.replace(/\D/g, '');
                        return (
                          <tr key={m.id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                            <td className="sticky left-0 z-10 px-3 py-2 border-r border-gray-200 font-medium text-navy-800 bg-inherit" style={{ minWidth: 270, maxWidth: 310 }}>
                              <div className="flex items-center gap-2">
                                <span className="min-w-0 break-words">{m.nome}</span>
                                {tel && (
                                  <a href={whatsappUrl(tel, m.nome)} target="_blank" rel="noopener noreferrer"
                                    className="text-green-500 hover:text-green-600 shrink-0" title="WhatsApp">
                                    <MessageCircle size={13} />
                                  </a>
                                )}
                              </div>
                              <div className="mt-1 font-normal"><RecordAlerts crismando={m}/></div>
                            </td>
                            {domingos.map(d => {
                              const status = presencas[d]?.[m.id] || '';
                              return (
                                <td key={d} className="border-r border-gray-100 text-center p-1">
                                  <button
                                    onClick={() => marcar(d, m.id, status)}
                                    disabled={salvando || carregando}
                                    className={`w-9 h-7 rounded text-xs font-bold transition-colors ${
                                      status === 'P' ? 'bg-green-500 text-white' :
                                      status === 'F' ? 'bg-red-400 text-white' :
                                      'bg-gray-100 text-gray-400 hover:bg-gray-200'
                                    }`}
                                  >
                                    {status || '·'}
                                  </button>
                                </td>
                              );
                            })}
                            <td className="text-center px-2 font-bold text-green-600 bg-green-50">{p || '—'}</td>
                            <td className="text-center px-2 font-bold text-red-500 bg-red-50">{f || '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex items-center justify-between flex-wrap gap-2">
                <p className="hidden text-xs text-gray-400 md:block">Clique nas células: · → P → F → ·</p>
                <div className="flex items-center gap-2">
                  {salvo && <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">✓ Salvo!</span>}
                  <button onClick={salvarTudo} disabled={salvando} className="btn-primary">
                    <Save size={15} /> {salvando ? 'Salvando...' : 'Salvar chamada'}
                  </button>
                </div>
              </div>
              {saveError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{saveError}</p>}
            </>
          )}
        </div>
      )}

      {/* MODO IMPRESSÃO / EXPORTAR */}
      {turmaId && modo === 'impressao' && (
        <div className="card space-y-4">
          <h2 className="font-semibold text-navy-700">Impressão e Exportação</h2>
          <p className="text-sm text-gray-500">
            A impressão abre uma janela separada com o documento formatado — sem sidebar, sem interface.
            Configure o período acima antes de imprimir.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Imprimir lista */}
            <button onClick={handleImprimir}
              className="flex items-center gap-3 p-4 border-2 border-navy-200 hover:border-navy-400 rounded-xl transition-colors text-left group">
              <div className="w-10 h-10 bg-navy-100 group-hover:bg-navy-200 rounded-lg flex items-center justify-center shrink-0 transition-colors">
                <Printer size={20} className="text-navy-600" />
              </div>
              <div>
                <p className="font-semibold text-navy-700 text-sm">Imprimir Lista de Presença</p>
                <p className="text-xs text-gray-500">
                  {membros.length} alunos · {domingos.length} domingos ·{' '}
                  {Math.ceil(membros.length / LINHAS_POR_PAGINA)} folha{Math.ceil(membros.length / LINHAS_POR_PAGINA) !== 1 ? 's' : ''}
                </p>
              </div>
            </button>

            {/* Exportar XLS chamada */}
            <button onClick={exportarChamadaXLS}
              className="flex items-center gap-3 p-4 border-2 border-green-200 hover:border-green-400 rounded-xl transition-colors text-left group">
              <div className="w-10 h-10 bg-green-100 group-hover:bg-green-200 rounded-lg flex items-center justify-center shrink-0 transition-colors">
                <Download size={20} className="text-green-600" />
              </div>
              <div>
                <p className="font-semibold text-green-700 text-sm">Exportar Chamada (.xlsx)</p>
                <p className="text-xs text-gray-500">Com totais de P, F e % de presença por aluno</p>
              </div>
            </button>
          </div>

          {membros.length === 0 && (
            <p className="text-sm text-amber-600 bg-amber-50 rounded-lg px-3 py-2">
              ⚠ Esta turma não tem crismandos vinculados. Vincule alunos em Turmas antes de imprimir.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
