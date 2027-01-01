// Correções da Portaria. Carregar DEPOIS do script principal.

// Datas no fuso local (toISOString usa UTC: após 21h virava o dia seguinte)
function dataLocal(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function obterTurnoAtual(data = new Date()) {
  const h = data.getHours();
  if (h >= 6 && h < 14) return { chave: `${dataLocal(data)}_M`, nome: 'Manhã (06:00 às 14:00)' };
  if (h >= 14 && h < 22) return { chave: `${dataLocal(data)}_T`, nome: 'Tarde (14:00 às 22:00)' };
  const d = new Date(data);
  if (h < 6) d.setDate(d.getDate() - 1);
  return { chave: `${dataLocal(d)}_N`, nome: 'Noite (22:00 às 06:00)' };
}

// Proteção contra HTML/script digitado em nomes, aptos e observações
const esc = v => typeof v === 'string'
  ? v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') : v;
const limpar = o => Array.isArray(o) ? o.map(limpar)
  : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, limpar(v)]))
  : esc(o);

const renderEntregas = renderizarEntregas, renderRelatorio = renderizarRelatorio,
      renderMoradores = renderizarMoradores, renderPorteiros = renderizarPorteiros;
function comEntregasSeguras(fn) {
  const real = entregas; entregas = limpar(real);
  try { fn(); } finally { entregas = real; }
}
renderizarEntregas = () => comEntregasSeguras(renderEntregas);
renderizarRelatorio = () => comEntregasSeguras(renderRelatorio);
renderizarMoradores = () => {
  const real = apartamentos; apartamentos = limpar(real);
  try { renderMoradores(); } finally { apartamentos = real; }
};
renderizarPorteiros = () => {
  const real = porteiros; porteiros = limpar(real);
  try { renderPorteiros(); } finally { porteiros = real; }
};

function selecionarUnidade(item) {
  selecaoAtual = item;
  document.getElementById('resultadosBusca').innerHTML = '';
  document.getElementById('buscaUnidade').value = '';
  document.getElementById('textoSelecionado').innerHTML = `<strong>Apto ${esc(item.apto)}</strong><br/>${esc(item.nome)}${item.obs ? `<br/><span style="color:#856404;font-weight:bold;">⚠️ Obs: ${esc(item.obs)}</span>` : ''}`;
  document.getElementById('boxSelecionado').style.display = 'flex';
  atualizarEstadoPendente();
}

// "102" não deve trazer 1102 quando o 102 existe
const buscaOriginal = buscarCorrespondencias;
buscarCorrespondencias = termo => {
  const lista = buscaOriginal(termo);
  const nums = String(termo).match(/\d+/g);
  if (!nums) return lista;
  const exatos = lista.filter(i => (i.apto.match(/\d+/g) || []).some(n => nums.includes(n)));
  return exatos.length ? exatos : lista;
};

function encontrarEntregaPendente(item) {
  return entregas.find(e => e.status === 'pendente' && String(e.aptoId) === String(item.aptoId) &&
    normalizarTexto(e.nome) === normalizarTexto(item.nome)) || null;
}

// Pendentes nunca somem da lista, mesmo com centenas de entregas depois delas
async function carregarEntregas() {
  const consulta = () => db.from('entregas')
    .select('*, fotos_entrega (id, url_publica, ordem)')
    .order('criado_em', { ascending: false });
  const [pend, rec] = await Promise.all([consulta().eq('status', 'pendente'), consulta().limit(500)]);
  const error = pend.error || rec.error;
  if (error) return mostrarAviso('Erro ao carregar entregas: ' + error.message);
  const todas = new Map([...rec.data, ...pend.data].map(e => [e.id, e]));
  entregas = [...todas.values()]
    .sort((a, b) => new Date(b.criado_em) - new Date(a.criado_em))
    .map(e => ({
      id: e.id, aptoId: e.apartamento_id, apto: e.apto, nome: e.nome,
      dataIso: e.data_iso, dataHora: e.data_hora, recebidoPor: e.recebido_por,
      turnoRecebimento: e.turno_recebimento || '', status: e.status,
      dataRetirada: e.data_retirada || '', entreguePor: e.entregue_por || '',
      turnoEntrega: e.turno_entrega || '',
      fotos: (e.fotos_entrega || []).sort((a, b) => a.ordem - b.ordem).map(f => f.url_publica)
    }));
  atualizarContador();
  renderizarEntregas();
  renderizarRelatorio();
  if (selecaoAtual) atualizarEstadoPendente();
}

// Falha na foto não gera entrega duplicada nem impede o aviso
async function salvarEAvisar() {
  if (!selecaoAtual) return alert('Selecione o apartamento/morador antes de salvar.');
  const sel = selecaoAtual, fotos = [...fotosAtuais];
  const btn = document.getElementById('btnSalvarEntrega');
  btn.disabled = true;
  btn.textContent = '⏳ Salvando na nuvem...';
  try {
    const sessao = obterSessao(), agora = new Date();
    const dataHora = agora.toLocaleDateString('pt-BR') + ' às ' +
      agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const { data, error } = await db.from('entregas').insert({
      apartamento_id: sel.aptoId, apto: sel.apto, nome: sel.nome,
      data_iso: dataLocal(agora), data_hora: dataHora,
      recebido_por: sessao ? sessao.nome : 'Não identificado',
      turno_recebimento: sessao?.turnoEscolhido || '', status: 'pendente'
    }).select('id').single();
    if (error) throw error;
    try { await uploadFotosParaEntrega(data.id, fotos); }
    catch (e) { alert('Entrega salva, mas a foto falhou. Use "+ Foto" em Pendentes. ' + e.message); }

    let tel = (sel.zap || '').replace(/\D/g, '');
    if (tel.length <= 11) tel = '55' + tel;
    const msg = `Olá, ${sel.nome}! Chegou uma encomenda para o Apto ${sel.apto} na portaria (${dataHora}).`;
    fotosAtuais = [];
    renderizarGaleriaFotosAtuais();
    limparSelecao();
    await carregarEntregas();
    window.location.href = `https://wa.me/${tel}?text=${encodeURIComponent(msg)}`;
  } catch (err) {
    alert('Erro ao salvar: ' + (err.message || err));
  } finally {
    btn.disabled = false;
    atualizarEstadoPendente();
  }
}

// Confirma a baixa e não sobrescreve uma baixa feita em outro aparelho
async function marcarEntregue(id) {
  const e = entregas.find(x => String(x.id) === String(id));
  if (!confirm(`Entregar a encomenda do Apto ${e?.apto} (${e?.nome})?`)) return;
  const sessao = obterSessao(), agora = new Date();
  const { error } = await db.from('entregas').update({
    status: 'entregue',
    data_retirada: agora.toLocaleDateString('pt-BR') + ' ' +
      agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
    entregue_por: sessao ? sessao.nome : 'Não identificado',
    turno_entrega: sessao?.turnoEscolhido || ''
  }).eq('id', id).eq('status', 'pendente');
  if (error) return alert('Erro ao dar baixa: ' + error.message);
  await carregarEntregas();
}

// Valida o WhatsApp no cadastro
const zapValido = v => [10, 11].includes(v.replace(/\D/g, '').length) || /^55\d{10,11}$/.test(v.replace(/\D/g, ''));
const addMorador = adicionarMorador, addRapido = adicionarMoradorRapido;
adicionarMorador = () => {
  const v = document.getElementById('cadZap').value;
  return v && !zapValido(v) ? alert('WhatsApp inválido. Informe DDD + número.') : addMorador();
};
adicionarMoradorRapido = id => {
  const v = document.getElementById(`rapido_zap_${id}`).value;
  return v && !zapValido(v) ? alert('WhatsApp inválido. Informe DDD + número.') : addRapido(id);
};

// CSV: impede que um texto vire fórmula no Excel
const csvOriginal = exportarCSV;
exportarCSV = () => {
  const real = entregas;
  entregas = real.map(e => Object.fromEntries(Object.entries(e).map(([k, v]) =>
    [k, typeof v === 'string' && /^\s*[=+\-@\t\r]/.test(v) ? "'" + v : v])));
  try { csvOriginal(); } finally { entregas = real; }
};

// Usabilidade: zoom liberado, Enter no login, sincronização entre aparelhos
document.querySelector('meta[name=viewport]').content = 'width=device-width, initial-scale=1';
document.getElementById('loginSenha').addEventListener('keydown', e => { if (e.key === 'Enter') fazerLogin(); });
// So sincroniza com sessao ativa: nada e carregado antes do login.
const sincronizarSeLogado = () => { if (!document.hidden && obterSessao()) carregarEntregas(); };
setInterval(sincronizarSeLogado, 60000);
document.addEventListener('visibilitychange', sincronizarSeLogado);
