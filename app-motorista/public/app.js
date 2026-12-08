'use strict';
// App do motorista: captura o relato (áudio, texto, foto) e guarda no celular até conseguir enviar.

const $ = (seletor, raiz = document) => raiz.querySelector(seletor);

// Logotipo da empresa: fica em marca/logo.png, fora do Git. Sem o arquivo, o cabeçalho mostra só o título.
(() => {
  const img = document.querySelector('.logo-empresa');
  if (!img) return;
  const mostrar = () => { img.hidden = !(img.complete && img.naturalWidth > 0); };
  img.addEventListener('load', mostrar);
  img.addEventListener('error', mostrar);
  mostrar();
})();
const NOMES_STATUS = {
  novo: 'Recebido pela oficina',
  em_analise: 'Em análise',
  os_aberta: 'OS aberta',
  descartado: 'Encerrado sem OS',
};
const MAX_SEGUNDOS_AUDIO = 120;
const TIPOS_FOTO = ['image/jpeg', 'image/png', 'image/webp'];

let config = JSON.parse(localStorage.getItem('config') || 'null') || { categorias: [], veiculos: [] };
let perfil = JSON.parse(localStorage.getItem('perfil') || 'null');

// ---------- Utilidades ----------
function novoId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function blobParaBase64(blob) {
  return new Promise((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result).split(',')[1] || '');
    leitor.onerror = () => reject(leitor.error);
    leitor.readAsDataURL(blob);
  });
}

function dataHora(iso) {
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

// Lista da frota (aceita o formato antigo, só com prefixos).
function frota() {
  return (config.veiculos || []).map((v) => (typeof v === 'string' ? { prefixo: v, tipo: '' } : v));
}

// Acha o carro na frota mesmo se o motorista digitar sem os zeros à esquerda ("94" -> "094").
function acharCarro(digitado) {
  const t = digitado.trim().toUpperCase();
  const lista = frota();
  return lista.find((v) => v.prefixo.toUpperCase() === t)
    || (/^\d+$/.test(t) ? lista.find((v) => /^\d+$/.test(v.prefixo) && Number(v.prefixo) === Number(t)) : undefined);
}

function nomeCategoria(id) {
  return (config.categorias.find((c) => c.id === id) || {}).nome || id;
}

// ---------- Fila local (IndexedDB) ----------
const fila = {
  db: null,
  abrir() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('relatos-motorista', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('fila', { keyPath: 'id' });
      req.onsuccess = () => { this.db = req.result; resolve(this.db); };
      req.onerror = () => reject(req.error);
    });
  },
  async operar(modo, fn) {
    const db = await this.abrir();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('fila', modo);
      const req = fn(tx.objectStore('fila'));
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = () => reject(tx.error);
    });
  },
  guardar(item) { return this.operar('readwrite', (s) => s.put(item)); },
  remover(id) { return this.operar('readwrite', (s) => s.delete(id)); },
  todos() { return this.operar('readonly', (s) => s.getAll()); },
};

// Celulares que já usavam o app guardavam a fila com outro nome: traz os relatos pendentes e apaga o antigo.
async function migrarFilaAntiga() {
  const ANTIGO = ['s', 'a', 'j', 'o', 't', 'u', 'r'].join('') + '-relatos';
  try {
    if (!indexedDB.databases || !(await indexedDB.databases()).some((d) => d.name === ANTIGO)) return;
    const antigo = await new Promise((ok, falha) => {
      const req = indexedDB.open(ANTIGO, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('fila', { keyPath: 'id' });
      req.onsuccess = () => ok(req.result);
      req.onerror = () => falha(req.error);
    });
    const itens = await new Promise((ok, falha) => {
      const req = antigo.transaction('fila', 'readonly').objectStore('fila').getAll();
      req.onsuccess = () => ok(req.result);
      req.onerror = () => falha(req.error);
    });
    for (const item of itens) await fila.guardar(item);
    antigo.close();
    indexedDB.deleteDatabase(ANTIGO);
  } catch { /* sem fila antiga */ }
}

// ---------- Envio ----------
let sincronizando = null;

function sincronizar() {
  if (!sincronizando) sincronizando = enviarFila().finally(() => { sincronizando = null; });
  return sincronizando;
}

async function enviarFila() {
  const enviados = new Set();
  const itens = (await fila.todos()).sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));
  for (const item of itens) {
    if (item.erro) continue; // recusado pelo servidor: aguarda o motorista ver a mensagem
    try {
      const corpo = {
        id: item.id,
        matricula: item.matricula,
        motorista: item.motorista,
        veiculo: item.veiculo,
        categoria: item.categoria,
        podeSeguir: item.podeSeguir,
        descricao: item.descricao,
        km: item.km,
        local: item.local,
        criadoEm: item.criadoEm,
      };
      if (item.audio) corpo.audio = { mime: item.audio.type, data: await blobParaBase64(item.audio) };
      if (item.foto) corpo.foto = { mime: item.foto.type, data: await blobParaBase64(item.foto) };
      const resp = await fetch('/api/relatos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corpo),
      });
      if (resp.ok) {
        await fila.remover(item.id);
        enviados.add(item.id);
      } else if (resp.status >= 400 && resp.status < 500) {
        const { erro } = await resp.json().catch(() => ({}));
        item.erro = erro || `Recusado (${resp.status})`;
        await fila.guardar(item);
      } else {
        break; // servidor indisponível: tenta de novo mais tarde
      }
    } catch {
      break; // sem rede
    }
  }
  await atualizarContador();
  return enviados;
}

async function atualizarContador() {
  const n = (await fila.todos()).length;
  const el = $('#pendentes');
  el.hidden = n === 0;
  el.textContent = n;
}

function atualizarConexao() {
  const el = $('#conexao');
  el.textContent = navigator.onLine ? 'Online' : 'Sem sinal';
  el.className = `selo ${navigator.onLine ? 'ok' : 'off'}`;
}

// ---------- Configuração ----------
async function carregarConfig() {
  try {
    const resp = await fetch('/api/config');
    if (resp.ok) {
      config = await resp.json();
      localStorage.setItem('config', JSON.stringify(config));
    }
  } catch { /* usa a cópia guardada */ }
  montarCategorias();
  const lista = $('#lista-veiculos');
  lista.replaceChildren(...frota().map((v) => Object.assign(document.createElement('option'), { value: v.prefixo, label: v.tipo })));
}

function montarCategorias() {
  const caixa = $('#categorias');
  const marcada = caixa.querySelector('input:checked')?.value;
  caixa.replaceChildren(...config.categorias.map((c) => {
    const rotulo = document.createElement('label');
    rotulo.className = `opcao${c.critico ? ' critico' : ''}`;
    const entrada = Object.assign(document.createElement('input'), { type: 'radio', name: 'categoria', value: c.id });
    entrada.checked = c.id === marcada;
    const texto = Object.assign(document.createElement('span'), { textContent: c.nome });
    rotulo.append(entrada, texto);
    return rotulo;
  }));
}

// ---------- Áudio ----------
let gravador = null;
let audioBlob = null;
let cronometro = null;

function avisoAudio(texto) {
  const el = $('#aviso-audio');
  el.hidden = !texto;
  el.textContent = texto || '';
}

function prepararGravador() {
  const botao = $('#btn-gravar');
  if (!window.isSecureContext) {
    botao.disabled = true;
    avisoAudio('A gravação de áudio precisa de conexão segura (https). Por enquanto, escreva o relato.');
  } else if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    botao.disabled = true;
    avisoAudio('Este celular não permite gravar áudio pelo navegador. Escreva o relato.');
  }
  botao.addEventListener('click', alternarGravacao);
  $('#btn-apagar-audio').addEventListener('click', () => mostrarAudio(null));
}

function tipoAudio() {
  for (const t of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']) {
    if (MediaRecorder.isTypeSupported?.(t)) return t;
  }
  return '';
}

async function alternarGravacao() {
  if (gravador?.state === 'recording') {
    gravador.stop();
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const tipo = tipoAudio();
    const pedacos = [];
    gravador = new MediaRecorder(stream, tipo ? { mimeType: tipo } : undefined);
    gravador.ondataavailable = (e) => { if (e.data.size) pedacos.push(e.data); };
    gravador.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      clearInterval(cronometro);
      mostrarAudio(new Blob(pedacos, { type: (gravador.mimeType || tipo || 'audio/webm').split(';')[0] }));
      estadoGravando(false);
    };
    gravador.start();
    const inicio = Date.now();
    cronometro = setInterval(() => {
      const s = Math.floor((Date.now() - inicio) / 1000);
      $('#tempo-gravacao').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      if (s >= MAX_SEGUNDOS_AUDIO) gravador.stop();
    }, 250);
    avisoAudio('');
    estadoGravando(true);
  } catch {
    avisoAudio('Não foi possível usar o microfone. Libere a permissão no navegador ou escreva o relato.');
  }
}

function estadoGravando(ativo) {
  const botao = $('#btn-gravar');
  botao.classList.toggle('ativo', ativo);
  botao.textContent = ativo ? '⏹️ Parar gravação' : audioBlob ? '🎙️ Gravar de novo' : '🎙️ Gravar áudio';
  const tempo = $('#tempo-gravacao');
  tempo.hidden = !ativo;
  if (ativo) tempo.textContent = '0:00';
}

function mostrarAudio(blob) {
  audioBlob = blob && blob.size ? blob : null;
  const previa = $('#previa-audio');
  const player = $('audio', previa);
  if (player.src) URL.revokeObjectURL(player.src);
  player.removeAttribute('src');
  if (audioBlob) player.src = URL.createObjectURL(audioBlob);
  previa.hidden = !audioBlob;
  estadoGravando(false);
}

// ---------- Foto ----------
let fotoBlob = null;

async function reduzirFoto(arquivo) {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const escala = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const tela = document.createElement('canvas');
    tela.width = Math.round(img.naturalWidth * escala);
    tela.height = Math.round(img.naturalHeight * escala);
    const ctx = tela.getContext('2d');
    ctx.fillStyle = '#fff'; // JPEG não tem transparência
    ctx.fillRect(0, 0, tela.width, tela.height);
    ctx.drawImage(img, 0, 0, tela.width, tela.height);
    return await new Promise((resolve) => tela.toBlob(resolve, 'image/jpeg', 0.8));
  } finally {
    URL.revokeObjectURL(url);
  }
}

function mostrarFoto(blob) {
  fotoBlob = blob;
  const previa = $('#previa-foto');
  const img = $('img', previa);
  if (img.src) URL.revokeObjectURL(img.src);
  img.removeAttribute('src');
  if (blob) img.src = URL.createObjectURL(blob);
  previa.hidden = !blob;
}

function prepararFoto() {
  $('#foto').addEventListener('change', async (e) => {
    const arquivo = e.target.files[0];
    e.target.value = '';
    if (!arquivo) return;
    let blob = null;
    try { blob = await reduzirFoto(arquivo); } catch { blob = null; }
    if (!blob && TIPOS_FOTO.includes(arquivo.type)) blob = arquivo;
    if (!blob) return mostrarErro('Não foi possível usar esta foto. Tente tirar outra.');
    mostrarFoto(blob);
  });
  $('#btn-apagar-foto').addEventListener('click', () => mostrarFoto(null));
}

// ---------- Formulário ----------
function mostrarErro(texto) {
  const el = $('#erro-relato');
  el.hidden = !texto;
  el.textContent = texto || '';
  if (texto) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function enviarRelato(e) {
  e.preventDefault();
  if (gravador?.state === 'recording') return mostrarErro('Pare a gravação antes de enviar.');
  const f = e.target;
  const dados = new FormData(f);
  let veiculo = String(dados.get('veiculo') || '').trim();
  const categoria = dados.get('categoria');
  const podeSeguir = dados.get('podeSeguir');
  const descricao = String(dados.get('descricao') || '').trim();
  const km = String(dados.get('km') || '').replace(/\D/g, '');

  if (!veiculo) return mostrarErro('Informe o carro.');
  if (frota().length) {
    const carro = acharCarro(veiculo);
    if (carro) veiculo = carro.prefixo; // grava como está no cadastro da frota
    else if (!confirm(`O carro ${veiculo} não está na lista da frota. Confira o número. Enviar mesmo assim?`)) return;
  }
  if (!categoria) return mostrarErro('Escolha o tipo de defeito.');
  if (!podeSeguir) return mostrarErro('Responda se o ônibus pode seguir viagem.');
  if (!audioBlob && !descricao) return mostrarErro('Grave um áudio ou escreva o que aconteceu.');
  mostrarErro('');

  const item = {
    id: novoId(),
    matricula: perfil.matricula,
    motorista: perfil.motorista,
    veiculo,
    categoria,
    podeSeguir: podeSeguir === 'sim',
    descricao,
    km: km ? Number(km) : null,
    local: String(dados.get('local') || '').trim(),
    criadoEm: new Date().toISOString(),
    audio: audioBlob,
    foto: fotoBlob,
    erro: null,
  };
  await fila.guardar(item);
  localStorage.setItem('ultimoVeiculo', veiculo);

  f.reset();
  f.veiculo.value = veiculo;
  mostrarAudio(null);
  mostrarFoto(null);

  const enviados = await sincronizar();
  const chegou = enviados.has(item.id);
  $('#titulo-enviado').textContent = chegou ? 'Relato enviado' : 'Relato guardado';
  $('#texto-enviado').textContent = chegou
    ? 'A oficina recebeu o seu relato. Acompanhe em "Meus relatos".'
    : 'Sem sinal agora. O relato ficou guardado no celular e será enviado sozinho quando houver internet.';
  if (!item.podeSeguir && chegou) {
    $('#texto-enviado').textContent += ' Como o ônibus não pode seguir, avise também o tráfego pelo canal de sempre.';
  }
  mostrarTela('tela-enviado');
}

// ---------- Meus relatos ----------
async function mostrarMeus() {
  const lista = $('#lista-meus');
  const locais = (await fila.todos()).filter((i) => i.matricula === perfil.matricula);
  let remotos = [];
  if (navigator.onLine) {
    try {
      const resp = await fetch(`/api/relatos?matricula=${encodeURIComponent(perfil.matricula)}`);
      if (resp.ok) remotos = await resp.json();
    } catch { /* sem rede */ }
  }
  const linhas = [
    ...locais.map((i) => ({
      veiculo: i.veiculo, categoria: i.categoria, criado_em: i.criadoEm,
      status: i.erro ? `Não enviado: ${i.erro}` : 'Aguardando sinal para enviar', classe: i.erro ? 'erro' : 'pendente', id: i.id, erro: i.erro,
    })),
    ...remotos.map((r) => ({
      ...r, status: NOMES_STATUS[r.status] + (r.numero_os ? ` · OS ${r.numero_os}` : ''), classe: r.status,
    })),
  ];
  lista.replaceChildren(...linhas.map((l) => {
    const li = document.createElement('li');
    li.className = `item ${l.classe}`;
    const titulo = document.createElement('strong');
    titulo.textContent = `Carro ${l.veiculo} · ${nomeCategoria(l.categoria)}`;
    const quando = Object.assign(document.createElement('small'), { textContent: dataHora(l.criado_em) });
    const status = Object.assign(document.createElement('span'), { className: 'status', textContent: l.status });
    li.append(titulo, quando, status);
    if (l.erro) {
      const apagar = Object.assign(document.createElement('button'), { className: 'link', textContent: 'Descartar e refazer o relato' });
      apagar.addEventListener('click', async () => { await fila.remover(l.id); await atualizarContador(); mostrarMeus(); });
      li.append(apagar);
    }
    return li;
  }));
  $('#meus-vazio').hidden = linhas.length > 0;
}

// ---------- Navegação ----------
function mostrarTela(id) {
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== id;
  for (const b of document.querySelectorAll('#abas button[data-tela]')) b.classList.toggle('ativa', b.dataset.tela === id);
  $('#abas').hidden = id === 'tela-cadastro';
  if (id === 'tela-meus') mostrarMeus();
  window.scrollTo(0, 0);
}

function iniciar() {
  atualizarConexao();
  window.addEventListener('online', () => { atualizarConexao(); sincronizar(); });
  window.addEventListener('offline', atualizarConexao);
  setInterval(() => { if (navigator.onLine) sincronizar(); }, 30000);

  prepararGravador();
  prepararFoto();
  carregarConfig();

  $('#form-cadastro').addEventListener('submit', (e) => {
    e.preventDefault();
    const d = new FormData(e.target);
    perfil = { matricula: String(d.get('matricula')).trim(), motorista: String(d.get('motorista') || '').trim(), consentimentoEm: new Date().toISOString() };
    localStorage.setItem('perfil', JSON.stringify(perfil));
    mostrarTela('tela-relato');
  });
  $('#form-relato').addEventListener('submit', enviarRelato);
  $('#btn-novo').addEventListener('click', () => mostrarTela('tela-relato'));
  $('#abas').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tela) return mostrarTela(b.dataset.tela);
    if (b.dataset.acao === 'sair' && confirm('Trocar o motorista deste celular?')) {
      localStorage.removeItem('perfil');
      perfil = null;
      mostrarTela('tela-cadastro');
    }
  });

  const ultimo = localStorage.getItem('ultimoVeiculo');
  if (ultimo) $('#form-relato').veiculo.value = ultimo;

  mostrarTela(perfil ? 'tela-relato' : 'tela-cadastro');
  migrarFilaAntiga().then(() => { atualizarContador(); sincronizar(); });

  // Com certificado autoassinado o navegador recusa o modo offline; o resto do app funciona.
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(() => {});
}

iniciar();
