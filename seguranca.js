// Carregar DEPOIS de correcoes.js
const DOMINIO = '@portaria.example.com';

// Login: campo de texto no lugar da lista de porteiros
const campo = Object.assign(document.createElement('input'), { id: 'loginUsuario', placeholder: 'Seu usuário', autocapitalize: 'none' });
document.getElementById('loginUsuario').replaceWith(campo);
popularSelectPorteiros = () => {};
document.getElementById('loginTurno').value = turnoPadraoRelogio();

// Porteiros: senha e criação de conta agora ficam no painel do Supabase
document.head.insertAdjacentHTML('beforeend', '<style>.porteiro-acoes .btn-perigo{display:none}</style>');
for (const el of [document.getElementById('portSenha'), document.querySelector('label[for=portSenha]')]) el.style.display = 'none';
document.getElementById('tab-porteiros').style.display = 'none';

let meuId = null;
const renderEquipe = renderizarPorteiros;
renderizarPorteiros = () => {
  renderEquipe();
  const eu = porteiros.find(p => p.user_id === meuId);
  document.getElementById('tab-porteiros').style.display = eu?.admin ? '' : 'none';
};

async function salvarPorteiro() {
  const usuario = document.getElementById('porteiroEditUsuario').value;
  if (!usuario) return alert('Crie o usuário no Supabase (Authentication) e depois toque em "Editar" aqui.');
  const nome = document.getElementById('portNome').value.trim();
  if (!nome) return alert('Informe o nome.');
  const { error } = await db.from('porteiros')
    .update({ nome, turno: document.getElementById('portTurno').value }).eq('usuario', usuario);
  if (error) return alert('Erro ao atualizar: ' + error.message);
  limparFormPorteiro();
  await carregarPorteiros();
}

async function fazerLogin() {
  const usuario = normalizarUsuario(campo.value);
  const senha = document.getElementById('loginSenha');
  const erro = document.getElementById('erroLogin');
  const { data, error } = await db.auth.signInWithPassword({ email: usuario + DOMINIO, password: senha.value });
  if (error) return erro.textContent = 'Usuário ou senha incorretos.';
  const { data: p } = await db.from('porteiros').select('id, usuario, nome, turno, ativo, admin, user_id').eq('user_id', data.user.id).maybeSingle();
  if (!p || !p.ativo) {
    await db.auth.signOut();
    return erro.textContent = 'Usuário inativo. Fale com o administrador.';
  }
  meuId = data.user.id;
  const turno = obterTurnoAtual();
  localStorage.setItem('portaria_sessao', JSON.stringify({
    usuario: p.usuario, nome: p.nome, turnoChave: turno.chave, turnoNome: turno.nome,
    turnoEscolhido: document.getElementById('loginTurno').value
  }));
  senha.value = erro.textContent = '';
  await inicializarTudo();
}

async function fazerLogout() {
  localStorage.removeItem('portaria_sessao');
  await db.auth.signOut();
  location.reload(); // limpa da tela os dados já carregados
}

// Fim de turno encerra também o acesso ao banco
async function conferirAcesso() {
  const { data } = await db.auth.getSession();
  meuId = data.session?.user.id || null;
  if (!meuId) localStorage.removeItem('portaria_sessao');
  verificarTurnoESessao();
  if (meuId && !obterSessao()) fazerLogout();
  else {
    renderizarPorteiros();
    // Recarregou a pagina ja logado: busca os dados uma unica vez.
    if (meuId && obterSessao() && !window.__dadosCarregados) {
      window.__dadosCarregados = true;
      inicializarTudo();
    }
  }
}
conferirAcesso();
setInterval(conferirAcesso, 10000);

// Fotos em bucket privado: links temporários
const links = new Map(); // caminho -> { url, expiraEm }
const caminho = url => decodeURIComponent(url.split(`/${BUCKET_FOTOS}/`)[1] || '');
const linkValido = c => {
  const l = links.get(c);
  return l && l.expiraEm - Date.now() > 3600 * 1000 ? l.url : null; // renova faltando <1h
};
async function assinar(caminhos) {
  const unicos = [...new Set(caminhos)].filter(c => c && !linkValido(c));
  if (!unicos.length) return;
  const { data } = await db.storage.from(BUCKET_FOTOS).createSignedUrls(unicos, 12 * 3600);
  if (!data) return;
  data.forEach((d, i) => links.set(unicos[i], { url: d.signedUrl || '', expiraEm: Date.now() + 12 * 3600 * 1000 }));
  renderizarEntregas();
}
const renderComFotos = renderizarEntregas;
renderizarEntregas = () => {
  const real = entregas, faltam = [];
  entregas = real.map(e => ({ ...e, fotos: e.fotos.map(u => {
    const c = caminho(u);
    const url = linkValido(c);
    if (!url) faltam.push(c);
    return url;
  }).filter(Boolean) }));
  try { renderComFotos(); } finally { entregas = real; }
  if (faltam.length) assinar(faltam);
};// Miniaturas das fotos no relatório
const renderRelatorioSemFotos = renderizarRelatorio;
renderizarRelatorio = () => {
  renderRelatorioSemFotos();
  const linhas = document.querySelectorAll('#tabelaRelatorio tr');
  const faltam = [];
  obterEntregasFiltradasRelatorio().forEach((e, i) => {
    if (!e.fotos.length) return;
    const celula = linhas[i].cells[5];
    celula.textContent = '';
    e.fotos.forEach(url => {
      const c = caminho(url);
      if (!linkValido(c)) return faltam.push(c);
      const img = document.createElement('img');
      img.src = linkValido(c);
      img.style.cssText = 'width:48px;height:48px;object-fit:cover;border-radius:6px;margin:2px;cursor:pointer';
      img.onclick = () => abrirModalFoto(img.src);
      celula.appendChild(img);
    });
  });
  if (faltam.length) assinar(faltam).then(() => {
    if (faltam.every(c => linkValido(c))) renderizarRelatorio();
  });
};
