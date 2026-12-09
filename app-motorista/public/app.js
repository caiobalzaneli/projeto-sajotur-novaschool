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

// Relato enviado só com o áudio pode ainda estar sem carro ou sem tipo de defeito.
function tituloRelato(l) {
  return `Carro ${l.veiculo || 'a confirmar'} · ${l.categoria ? nomeCategoria(l.categoria) : 'defeito a confirmar'}`;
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

// Se já há um envio em andamento (o automático, a cada 30 s), espera ele acabar e envia de novo:
// assim um relato que entrou na fila no meio do caminho não fica de fora.
function sincronizar() {
  if (sincronizando) return sincronizando.then(() => sincronizar());
  sincronizando = enviarFila().finally(() => { sincronizando = null; });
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
  const lista = $('#lista-veiculos');
  lista.replaceChildren(...frota().map((v) => Object.assign(document.createElement('option'), { value: v.prefixo, label: v.tipo })));
}

// ---------- Foto ----------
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

// ---------- Leitura das mensagens em voz alta ----------
// Usa a voz do próprio celular (síntese de voz do navegador): sem custo, sem programa extra,
// e o texto não sai do aparelho. Sem voz em português, os botões de ouvir não aparecem.
const voz = {
  suportada: 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window,
  escolhida: null,
  falando: false,
  aoMudar: () => {},
  carregar() {
    if (!this.suportada) return;
    const vozes = speechSynthesis.getVoices();
    this.escolhida = vozes.find((v) => /^pt[-_]BR/i.test(v.lang) && v.localService)
      || vozes.find((v) => /^pt[-_]BR/i.test(v.lang))
      || vozes.find((v) => /^pt/i.test(v.lang))
      || null;
    // Alguns celulares só listam as vozes depois de um tempo; se a lista vier vazia, tenta assim mesmo em pt-BR.
    this.semVozPortugues = vozes.length > 0 && !this.escolhida;
  },
  disponivel() {
    return this.suportada && !this.semVozPortugues;
  },
  falar(textos) {
    if (!this.disponivel()) return;
    this.parar();
    const lista = (Array.isArray(textos) ? textos : [textos]).filter(Boolean);
    lista.forEach((texto, i) => {
      const fala = new SpeechSynthesisUtterance(texto);
      fala.lang = this.escolhida?.lang || 'pt-BR';
      try { if (this.escolhida) fala.voice = this.escolhida; } catch { /* usa a voz padrão do idioma */ }
      fala.rate = 0.95;
      if (i === 0) fala.onstart = () => this.mudar(true);
      if (i === lista.length - 1) {
        fala.onend = () => this.mudar(false);
        fala.onerror = () => this.mudar(false);
      }
      speechSynthesis.speak(fala);
    });
  },
  parar() {
    if (this.suportada && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel();
    this.mudar(false);
  },
  mudar(falando) {
    if (this.falando === falando) return;
    this.falando = falando;
    this.aoMudar(falando);
  },
};

// Contador vermelho em "Meus relatos" quando a oficina fez perguntas.
async function atualizarPerguntasPendentes(lista) {
  if (!perfil) return;
  try {
    const relatos = lista || await (await fetch(`/api/relatos?matricula=${encodeURIComponent(perfil.matricula)}`)).json();
    const n = relatos.filter((r) => r.perguntasPendentes).length;
    const el = $('#com-perguntas');
    el.hidden = n === 0;
    el.textContent = n;
  } catch { /* sem rede */ }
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
    atualizarPerguntasPendentes(remotos);
  }
  const linhas = [
    ...locais.map((i) => ({
      veiculo: i.veiculo, categoria: i.categoria, criado_em: i.criadoEm,
      status: i.erro ? `Não enviado: ${i.erro}` : 'Aguardando sinal para enviar', classe: i.erro ? 'erro' : 'pendente', id: i.id, erro: i.erro,
    })),
    ...remotos.map((r) => ({
      ...r,
      status: r.perguntasPendentes ? 'A oficina fez perguntas sobre este relato' : NOMES_STATUS[r.status] + (r.numero_os ? ` · OS ${r.numero_os}` : ''),
      classe: r.perguntasPendentes ? `${r.status} com-perguntas` : r.status,
    })),
  ];
  lista.replaceChildren(...linhas.map((l) => {
    const li = document.createElement('li');
    li.className = `item ${l.classe}`;
    const titulo = document.createElement('strong');
    titulo.textContent = tituloRelato(l);
    const quando = Object.assign(document.createElement('small'), { textContent: dataHora(l.criado_em) });
    const status = Object.assign(document.createElement('span'), { className: 'status', textContent: l.status });
    li.append(titulo, quando, status);
    if (l.erro) {
      const apagar = Object.assign(document.createElement('button'), { className: 'link', textContent: 'Descartar e refazer o relato' });
      apagar.addEventListener('click', async () => { await fila.remover(l.id); await atualizarContador(); mostrarMeus(); });
      li.append(apagar);
    }
    if (l.perguntasPendentes) {
      const responder = Object.assign(document.createElement('button'), { className: 'botao principal responder', textContent: 'Responder perguntas' });
      responder.addEventListener('click', () => responderPeloChat(l));
      li.append(responder);
    }
    return li;
  }));
  $('#meus-vazio').hidden = linhas.length > 0;
}

// ---------- Gravação de áudio (botão do microfone da conversa) ----------
function tipoAudio() {
  for (const t of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']) {
    if (MediaRecorder.isTypeSupported?.(t)) return t;
  }
  return '';
}

const audioPossivel = () => window.isSecureContext && Boolean(navigator.mediaDevices?.getUserMedia) && Boolean(window.MediaRecorder);

const microfone = {
  rec: null,
  cronometro: null,
  descartar: false,
  aoTerminar: null, // recebe o áudio gravado (Blob) ou null
  gravando() { return this.rec?.state === 'recording'; },
  async iniciar(aoTerminar) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const tipo = tipoAudio();
    const pedacos = [];
    const rec = new MediaRecorder(stream, tipo ? { mimeType: tipo } : undefined);
    this.rec = rec;
    this.descartar = false;
    this.aoTerminar = aoTerminar;
    rec.ondataavailable = (e) => { if (e.data.size) pedacos.push(e.data); };
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      clearInterval(this.cronometro);
      const blob = new Blob(pedacos, { type: (rec.mimeType || tipo || 'audio/webm').split(';')[0] });
      const fim = this.aoTerminar;
      this.rec = null;
      this.aoTerminar = null;
      fim?.(this.descartar || !blob.size ? null : blob);
    };
    rec.start();
    const inicio = Date.now();
    $('#tempo-gravacao').textContent = '0:00';
    this.cronometro = setInterval(() => {
      const seg = Math.floor((Date.now() - inicio) / 1000);
      $('#tempo-gravacao').textContent = `${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, '0')}`;
      if (seg >= MAX_SEGUNDOS_AUDIO && rec.state === 'recording') rec.stop();
    }, 250);
  },
  parar(descartar = false) {
    if (!this.gravando()) return;
    this.descartar = descartar;
    this.rec.stop();
  },
};

// ---------- Conversa ----------
// O relato é uma conversa com a "Oficina": ela pergunta, o motorista responde por botão, texto ou áudio.
// O motorista conta tudo num áudio (carro, defeito, se pode rodar); a IA preenche, ele confirma e responde
// de 3 a 5 perguntas sobre o defeito. Sem IA ou sem sinal, o app pergunta carro, defeito e "pode rodar" com botões.
const horaAgora = () => new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

const chat = {
  get el() { return $('#conversa'); },
  rolar() { requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' })); },
  limpar() { this.el.replaceChildren(); },

  sistema(texto) {
    const p = Object.assign(document.createElement('p'), { className: 'msg-sistema', textContent: texto });
    this.el.append(p);
    this.rolar();
  },

  // Mensagem da oficina (à esquerda). `ler` = ler em voz alta se a leitura automática estiver ligada.
  bot(texto, { ler = true, classe = '' } = {}) {
    this.digitando(false);
    const balao = Object.assign(document.createElement('div'), { className: `balao dela ${classe}`.trim() });
    const corpo = Object.assign(document.createElement('div'), { className: 'texto', textContent: texto });
    balao.append(corpo);
    const rodape = Object.assign(document.createElement('div'), { className: 'rodape-balao' });
    if (voz.disponivel()) {
      const ouvir = Object.assign(document.createElement('button'), { type: 'button', className: 'ouvir', textContent: '🔊' });
      ouvir.setAttribute('aria-label', 'Ouvir esta mensagem');
      ouvir.addEventListener('click', () => voz.falar(texto));
      rodape.append(ouvir);
    }
    rodape.append(Object.assign(document.createElement('span'), { className: 'hora', textContent: horaAgora() }));
    balao.append(rodape);
    this.el.append(balao);
    if (ler && leituraAutomatica()) voz.falar(texto);
    this.rolar();
    return balao;
  },

  // Mensagem do motorista (à direita): texto, áudio ou foto.
  eu({ texto, audio, foto }) {
    const balao = Object.assign(document.createElement('div'), { className: 'balao minha' });
    if (foto) {
      const img = Object.assign(document.createElement('img'), { alt: 'Foto do defeito', src: URL.createObjectURL(foto) });
      balao.append(img);
    }
    if (audio) {
      const player = Object.assign(document.createElement('audio'), { controls: true, src: URL.createObjectURL(audio) });
      balao.append(player);
    }
    if (texto) balao.append(Object.assign(document.createElement('div'), { className: 'texto', textContent: texto }));
    const rodape = Object.assign(document.createElement('div'), { className: 'rodape-balao' });
    rodape.append(
      Object.assign(document.createElement('span'), { className: 'hora', textContent: horaAgora() }),
      Object.assign(document.createElement('span'), { className: 'tique' }),
    );
    balao.append(rodape);
    this.el.append(balao);
    this.rolar();
    return balao;
  },

  // Botões de resposta rápida, logo abaixo da última mensagem. Somem quando um é tocado.
  opcoes(lista, { grade = false } = {}) {
    this.tirarOpcoes();
    const caixa = Object.assign(document.createElement('div'), { className: `opcoes-rapidas${grade ? ' grade' : ''}` });
    for (const o of lista) {
      const b = Object.assign(document.createElement('button'), { type: 'button', className: `rapida ${o.classe || ''}`.trim(), textContent: o.rotulo });
      b.addEventListener('click', () => { this.tirarOpcoes(); o.acao(); });
      caixa.append(b);
    }
    this.el.append(caixa);
    this.rolar();
  },
  tirarOpcoes() { this.el.querySelectorAll('.opcoes-rapidas').forEach((c) => c.remove()); },

  digitando(ligado) {
    this.el.querySelector('.balao.escrevendo')?.remove();
    $('#status-contato').textContent = ligado ? 'digitando…' : 'relato de defeito';
    if (!ligado) return;
    const balao = Object.assign(document.createElement('div'), { className: 'balao dela escrevendo' });
    balao.setAttribute('aria-label', 'A oficina está digitando');
    for (let i = 0; i < 3; i++) balao.append(document.createElement('span'));
    this.el.append(balao);
    this.rolar();
  },

  // Marca as mensagens do motorista: ✓ guardado no celular, ✓✓ recebido pela oficina.
  marcarEnvio(recebido) {
    this.el.querySelectorAll('.balao.minha .tique:empty, .balao.minha .tique.guardado').forEach((t) => {
      t.textContent = recebido ? '✓✓' : '✓';
      t.className = `tique ${recebido ? 'recebido' : 'guardado'}`;
      t.title = recebido ? 'Recebido pela oficina' : 'Guardado no celular, aguardando sinal';
    });
  },
};

function leituraAutomatica() { return localStorage.getItem('lerPerguntas') !== 'nao'; }

// ---------- Caixa de mensagem ----------
// Cada etapa diz o que aceita: texto, áudio, foto. O botão redondo vira 🎙️ (gravar) ou ➤ (enviar).
let etapa = { texto: false, audio: false, foto: false, aoTexto: null, aoAudio: null, aoFoto: null };

function configurarCaixa(nova) {
  etapa = { texto: false, audio: false, foto: false, placeholder: '', teclado: 'text', aoTexto: null, aoAudio: null, aoFoto: null, ...nova };
  etapa.audio = etapa.audio && audioPossivel();
  const msg = $('#msg');
  const escrever = etapa.texto;
  msg.disabled = !escrever;
  msg.value = '';
  msg.placeholder = escrever ? (etapa.placeholder || 'Mensagem') : 'Toque numa opção acima';
  msg.inputMode = etapa.teclado;
  if (etapa.lista) msg.setAttribute('list', 'lista-veiculos'); else msg.removeAttribute('list');
  $('#foto').disabled = !etapa.foto;
  $('.camera').classList.toggle('desligado', !etapa.foto);
  atualizarBotaoEnviar();
}

function atualizarBotaoEnviar() {
  const b = $('#btn-enviar');
  const temTexto = $('#msg').value.trim().length > 0;
  const gravando = microfone.gravando();
  const modoMic = !gravando && !temTexto && etapa.audio;
  b.textContent = modoMic ? '🎙️' : '➤';
  b.setAttribute('aria-label', modoMic ? 'Gravar áudio' : 'Enviar');
  b.disabled = !gravando && !temTexto && !etapa.audio;
  b.classList.toggle('gravando', gravando);
  $('#msg').hidden = gravando;
  $('#gravando').hidden = !gravando;
  $('#btn-descartar').hidden = !gravando;
  $('.camera').hidden = gravando;
}

async function enviarDaCaixa(e) {
  e.preventDefault();
  if (microfone.gravando()) return microfone.parar(false); // ➤ durante a gravação: para e envia
  const texto = $('#msg').value.trim();
  if (texto && etapa.texto) {
    $('#msg').value = '';
    atualizarBotaoEnviar();
    return etapa.aoTexto?.(texto);
  }
  if (!texto && etapa.audio) {
    voz.parar(); // a leitura em voz alta não pode entrar na gravação
    try {
      await microfone.iniciar((blob) => {
        atualizarBotaoEnviar();
        if (blob) etapa.aoAudio?.(blob);
      });
      atualizarBotaoEnviar();
    } catch {
      chat.sistema('Não foi possível usar o microfone. Libere a permissão no navegador ou escreva a mensagem.');
    }
  }
}

function prepararCaixa() {
  $('#compositor').addEventListener('submit', enviarDaCaixa);
  $('#msg').addEventListener('input', atualizarBotaoEnviar);
  $('#btn-descartar').addEventListener('click', () => { microfone.parar(true); });
  $('#foto').addEventListener('change', async (e) => {
    const arquivo = e.target.files[0];
    e.target.value = '';
    if (!arquivo || !etapa.foto) return;
    let blob = null;
    try { blob = await reduzirFoto(arquivo); } catch { blob = null; }
    if (!blob && TIPOS_FOTO.includes(arquivo.type)) blob = arquivo;
    if (!blob) return chat.sistema('Não foi possível usar esta foto. Tente tirar outra.');
    etapa.aoFoto?.(blob);
  });
}

// ---------- Fluxo do relato ----------
let conversa = null; // { dados, situacao: 'relatando' | 'enviado' | 'perguntas' }
let conferencia = 0; // muda a cada nova espera, para cancelar a anterior

function primeiroNome() { return (perfil?.motorista || '').split(/\s+/)[0] || ''; }

function novaConversa() {
  conferencia++;
  voz.parar();
  conversa = { dados: { audio: null, foto: null, descricao: '', veiculo: null, categoria: null, podeSeguir: null }, situacao: 'relatando' };
  chat.limpar();
  chat.sistema('⚠️ Use só com o ônibus parado em local seguro.');
  perguntarRelato();
}

// O que ainda falta entre carro, tipo de defeito e "pode rodar".
function faltando(d) {
  return ['veiculo', 'categoria', 'podeSeguir'].filter((k) => d[k] === null || d[k] === undefined || d[k] === '');
}

// Perguntas com botão, só para o que o motorista não disse no áudio (ou para corrigir). Cada uma chama `depois`.
function perguntarCarro(depois) {
  chat.bot('Qual é o carro? Digite o prefixo.');
  const ultimo = localStorage.getItem('ultimoVeiculo');
  if (ultimo) chat.opcoes([{ rotulo: `Carro ${ultimo}`, acao: () => receberCarro(ultimo, depois) }]);
  configurarCaixa({ texto: true, placeholder: 'Prefixo do carro', lista: true, aoTexto: (t) => receberCarro(t, depois) });
}

function receberCarro(digitado, depois) {
  chat.tirarOpcoes();
  chat.eu({ texto: digitado });
  if (frota().length) {
    const carro = acharCarro(digitado);
    if (!carro) {
      chat.bot(`Não achei o carro ${digitado} na frota. Confira o número e digite de novo.`);
      chat.opcoes([{ rotulo: `Usar ${digitado} mesmo assim`, acao: () => definirCarro(digitado, depois) }]);
      return;
    }
    return definirCarro(carro.prefixo, depois);
  }
  definirCarro(digitado, depois);
}

function definirCarro(prefixo, depois) {
  conversa.dados.veiculo = prefixo.toUpperCase();
  localStorage.setItem('ultimoVeiculo', conversa.dados.veiculo);
  depois();
}

function perguntarDefeito(depois) {
  chat.bot('Qual é o defeito?');
  configurarCaixa({});
  chat.opcoes(config.categorias.map((c) => ({
    rotulo: c.nome,
    classe: c.critico ? 'critico' : '',
    acao: () => {
      chat.eu({ texto: c.nome });
      conversa.dados.categoria = c.id;
      depois();
    },
  })), { grade: true });
}

function perguntarSeRoda(depois) {
  chat.bot('O ônibus pode rodar com segurança?');
  configurarCaixa({});
  const responder = (pode) => {
    chat.eu({ texto: pode ? 'Sim, pode rodar' : 'Não, precisa parar' });
    conversa.dados.podeSeguir = pode;
    depois();
  };
  chat.opcoes([
    { rotulo: 'Sim, pode rodar', acao: () => responder(true) },
    { rotulo: 'Não, precisa parar', classe: 'critico', acao: () => responder(false) },
  ], { grade: true });
}

// Pergunta, um de cada vez, os campos da lista.
function completarDados(campos, depois) {
  const [campo, ...resto] = campos;
  if (!campo) return depois();
  const perguntar = { veiculo: perguntarCarro, categoria: perguntarDefeito, podeSeguir: perguntarSeRoda }[campo];
  perguntar(() => completarDados(resto, depois));
}

// O relato começa pelo áudio: o motorista conta tudo de uma vez, e a IA preenche carro, defeito e "pode rodar".
function perguntarRelato() {
  const d = conversa.dados;
  const nome = primeiroNome();
  const ola = `Olá${nome ? `, ${nome}` : ''}!`;
  chat.bot(audioPossivel()
    ? `${ola} Toque no 🎙️ e conte tudo num áudio: o número do carro, o que aconteceu e se o ônibus pode rodar. Se quiser, mande uma foto pelo 📷.`
    : `${ola} Escreva aqui embaixo o número do carro, o que aconteceu e se o ônibus pode rodar. Se quiser, mande uma foto pelo 📷.`);
  const pronto = () => {
    chat.bot('Recebi. Posso enviar para a oficina?', { ler: true });
    chat.opcoes([
      { rotulo: '✅ Enviar relato', classe: 'principal', acao: enviarRelatoDaConversa },
      { rotulo: 'Recomeçar', acao: () => { if (confirm('Apagar este relato e começar de novo?')) novaConversa(); } },
    ], { grade: true });
  };
  configurarCaixa({
    texto: true, audio: true, foto: true, placeholder: 'Escreva o que aconteceu',
    aoTexto: (t) => {
      chat.tirarOpcoes();
      chat.eu({ texto: t });
      d.descricao = d.descricao ? `${d.descricao}\n${t}` : t;
      pronto();
    },
    aoAudio: (blob) => {
      chat.tirarOpcoes();
      chat.eu({ audio: blob });
      if (d.audio) chat.sistema('Este áudio substitui o anterior.');
      d.audio = blob;
      pronto();
    },
    aoFoto: (blob) => {
      chat.tirarOpcoes();
      chat.eu({ foto: blob });
      if (d.foto) chat.sistema('Esta foto substitui a anterior.');
      d.foto = blob;
      if (d.audio || d.descricao) pronto();
      else chat.bot('Foto recebida. Agora conte o que aconteceu, por áudio ou por escrito.', { ler: false });
    },
  });
}

function avisarSePrecisaParar() {
  if (conversa?.dados.podeSeguir === false) {
    chat.bot('Como o ônibus precisa parar, avise também o tráfego pelo canal de sempre.', { classe: 'importante' });
  }
}

function concluirConversa() {
  if (conversa) conversa.situacao = 'concluida';
  configurarCaixa({});
  chat.opcoes([{ rotulo: 'Novo relato', acao: novaConversa }]);
}

async function enviarRelatoDaConversa() {
  const d = conversa.dados;
  if (!d.audio && !d.descricao) return chat.bot('Falta contar o que aconteceu, por áudio ou por escrito.');
  configurarCaixa({});
  const item = {
    id: novoId(),
    matricula: perfil.matricula,
    motorista: perfil.motorista,
    veiculo: d.veiculo || '',
    categoria: d.categoria || '',
    podeSeguir: d.podeSeguir,
    descricao: d.descricao,
    km: null,
    local: '',
    criadoEm: new Date().toISOString(),
    audio: d.audio,
    foto: d.foto,
    erro: null,
  };
  await fila.guardar(item);
  conversa.situacao = 'enviado';
  chat.eu({ texto: 'Enviar relato' });
  chat.marcarEnvio(false);

  const enviados = await sincronizar();
  const chegou = enviados.has(item.id);
  chat.marcarEnvio(chegou);
  if (chegou) {
    chat.bot(d.audio ? 'Recebido! Estou ouvindo o seu áudio para preencher o relato.' : 'Recebido! Estou lendo o seu relato.', { ler: false });
    return acompanharConferencia({ id: item.id, veiculo: d.veiculo, categoria: d.categoria }, { conferirDados: true });
  }

  const naFila = (await fila.todos()).find((i) => i.id === item.id);
  if (naFila?.erro) {
    // O servidor respondeu e recusou: não é falta de sinal.
    chat.bot(`A oficina não aceitou o relato: ${naFila.erro}. Ele ficou em Meus relatos.`);
    return concluirConversa();
  }

  // Não chegou agora: ninguém ouve o áudio por enquanto. O motorista marca o principal aqui mesmo, e vai tudo junto depois.
  chat.bot(navigator.onLine
    ? 'Não consegui falar com a oficina agora. O relato ficou guardado no celular e vai ser enviado sozinho em instantes.'
    : 'Sem sinal agora. O relato ficou guardado no celular e vai ser enviado sozinho quando tiver internet.');
  const campos = faltando(d);
  if (campos.length) chat.bot('Para a oficina já saber o principal, responda rapidinho:', { ler: false });
  completarDados(campos, async () => {
    const aindaNaFila = (await fila.todos()).find((i) => i.id === item.id);
    if (aindaNaFila) await fila.guardar({ ...aindaNaFila, veiculo: d.veiculo || '', categoria: d.categoria || '', podeSeguir: d.podeSeguir });
    else await enviarDados(item.id, { veiculo: d.veiculo, categoria: d.categoria, podeSeguir: d.podeSeguir });
    chat.bot('Pronto, ficou tudo guardado.');
    avisarSePrecisaParar();
    concluirConversa();
  });
}

// Manda ao servidor o carro, o defeito e o "pode rodar" que o motorista marcou ou corrigiu.
async function enviarDados(id, dados) {
  try {
    const resp = await fetch(`/api/relatos/${id}/dados`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matricula: perfil.matricula, ...dados }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

function juntarFrases(itens) {
  return itens.length > 1 ? `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}` : itens[0];
}

// Mostra o que a IA entendeu do áudio, pede confirmação e pergunta o que faltou.
function conferirDados(relato, info, depois) {
  const d = conversa.dados;
  const s = info?.dados || {};
  if (s.veiculo) d.veiculo = s.veiculo;
  if (s.categoria) d.categoria = s.categoria;
  if (s.podeSeguir === true || s.podeSeguir === false) d.podeSeguir = s.podeSeguir;
  const doServidor = { veiculo: s.veiculo || null, categoria: s.categoria || null, podeSeguir: s.podeSeguir ?? null };

  const fechar = (campos) => completarDados(campos, async () => {
    const mudou = Object.fromEntries(['veiculo', 'categoria', 'podeSeguir']
      .filter((k) => d[k] !== null && d[k] !== doServidor[k]).map((k) => [k, d[k]]));
    if (Object.keys(mudou).length && !(await enviarDados(relato.id, mudou))) {
      chat.sistema('Não foi possível mandar agora. A oficina vai ouvir o seu áudio.');
    }
    relato.veiculo = d.veiculo;
    relato.categoria = d.categoria;
    avisarSePrecisaParar();
    depois();
  });

  const entendi = [];
  if (d.veiculo) entendi.push(`carro ${d.veiculo}`);
  if (d.categoria) entendi.push(nomeCategoria(d.categoria).toLowerCase());
  if (d.podeSeguir !== null) entendi.push(d.podeSeguir ? 'o ônibus pode rodar' : 'o ônibus precisa parar');
  if (!entendi.length) {
    chat.bot('Para completar o relato, me diga:', { ler: false });
    return fechar(faltando(d));
  }
  chat.bot(`Entendi: ${juntarFrases(entendi)}. Está certo?`);
  configurarCaixa({});
  chat.opcoes([
    { rotulo: 'Sim, está certo', classe: 'principal', acao: () => { chat.eu({ texto: 'Sim, está certo' }); fechar(faltando(d)); } },
    { rotulo: 'Corrigir', acao: () => { chat.eu({ texto: 'Corrigir' }); fechar(['veiculo', 'categoria', 'podeSeguir']); } },
  ], { grade: true });
}

// ---------- Perguntas da oficina ----------
// Depois do envio, a IA confere o relato e faz de 3 a 5 perguntas sobre o defeito.
async function buscarPerguntas(id) {
  const resp = await fetch(`/api/relatos/${id}/perguntas?matricula=${encodeURIComponent(perfil.matricula)}`);
  if (!resp.ok) throw new Error(`Erro ${resp.status}`);
  return resp.json();
}

async function acompanharConferencia(relato, { conferirDados: conferir = false } = {}) {
  const minha = ++conferencia;
  chat.digitando(true);
  const fim = Date.now() + 3 * 60 * 1000; // a transcrição do áudio pode levar até 1 a 2 minutos
  let ultima = null;
  while (Date.now() < fim && minha === conferencia) {
    try {
      ultima = await buscarPerguntas(relato.id);
      if (ultima.situacao !== 'analisando') break;
    } catch { /* sem rede agora: tenta de novo */ }
    await new Promise((ok) => setTimeout(ok, 3000));
  }
  if (minha !== conferencia) return; // começou outra conversa
  chat.digitando(false);
  const seguir = () => {
    const o = ultima?.orientacao;
    if (ultima?.situacao === 'perguntas') {
      // Se já dá para ver que o ônibus não deve seguir, o motorista fica sabendo antes das perguntas.
      if (o && !o.podeSeguir) mostrarOrientacao(o);
      return fazerPerguntas(relato, ultima);
    }
    if (ultima?.situacao === 'completa' && o) mostrarOrientacao(o);
    chat.bot(ultima?.situacao === 'completa'
      ? 'Relato completo. Obrigado!'
      : 'Se a oficina precisar de mais algum detalhe, a pergunta vai aparecer em "Meus relatos".');
    concluirConversa();
    atualizarPerguntasPendentes();
  };
  if (conferir) return conferirDados(relato, ultima, seguir);
  seguir();
}

// A IA diz ao motorista se o ônibus pode seguir viagem ou não, em destaque. A oficina confirma depois.
function mostrarOrientacao(o) {
  // Tira o começo repetido da mensagem da IA ("Não siga viagem. Não siga viagem...").
  const resto = o.mensagem.replace(/^(pelo que você contou,\s*)?(não siga viagem|pode seguir viagem)[.!:,]?\s*/i, '');
  chat.bot(`${o.podeSeguir ? '✅ Pode seguir viagem.' : '🛑 Não siga viagem.'} ${resto}`.trim(),
    { classe: o.podeSeguir ? 'orientacao segue' : 'orientacao para' });
  chat.sistema('Orientação automática pelo que você contou. A oficina confirma.');
}

function fazerPerguntas(relato, dados) {
  const perguntas = dados.rodada.perguntas;
  const porAudio = Boolean(dados.respostaPorAudio);
  const respostas = [];
  conversa = conversa || { dados: {}, situacao: 'perguntas' };
  conversa.situacao = 'perguntas';
  const carro = relato.veiculo ? ` do carro ${relato.veiculo}` : '';
  chat.bot(perguntas.length > 1
    ? `A oficina tem ${perguntas.length} perguntas sobre o defeito${carro}. Responda por áudio ou por escrito.`
    : `A oficina tem uma pergunta sobre o defeito${carro}.`);

  const perguntar = (i) => {
    if (i >= perguntas.length) return enviarRespostasDaConversa(relato, dados.rodada.numero, respostas);
    chat.bot(perguntas.length > 1 ? `${i + 1}. ${perguntas[i]}` : perguntas[i], { classe: 'pergunta' });
    const responder = (r) => { respostas[i] = r; perguntar(i + 1); };
    chat.opcoes([{ rotulo: 'Não sei', acao: () => { chat.eu({ texto: 'Não sei' }); responder({ texto: 'Não sei', audio: null }); } }]);
    configurarCaixa({
      texto: true, audio: porAudio, placeholder: 'Sua resposta',
      aoTexto: (t) => { chat.tirarOpcoes(); chat.eu({ texto: t }); responder({ texto: t.slice(0, 500), audio: null }); },
      aoAudio: (blob) => { chat.tirarOpcoes(); chat.eu({ audio: blob }); responder({ texto: '', audio: blob }); },
    });
  };
  perguntar(0);
}

async function enviarRespostasDaConversa(relato, numero, respostas) {
  configurarCaixa({});
  try {
    const corpo = {
      matricula: perfil.matricula,
      numero,
      respostas: await Promise.all(respostas.map(async (r) => ({
        texto: r.texto,
        audio: r.audio ? { mime: r.audio.type, data: await blobParaBase64(r.audio) } : null,
      }))),
    };
    const resp = await fetch(`/api/relatos/${relato.id}/respostas`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo),
    });
    const dados = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(dados.erro || `erro ${resp.status}`);
    chat.marcarEnvio(true);
    chat.bot('Obrigado! As respostas foram para a oficina.');
    acompanharConferencia(relato);
  } catch (e) {
    chat.marcarEnvio(false);
    chat.bot(navigator.onLine ? `Não foi possível enviar as respostas (${e.message}).` : 'Sem sinal agora. Tente de novo quando tiver internet.');
    chat.opcoes([{ rotulo: 'Tentar de novo', acao: () => enviarRespostasDaConversa(relato, numero, respostas) }]);
  }
}

// Vindo de "Meus relatos": abre a conversa já nas perguntas daquele relato.
async function responderPeloChat(l) {
  if (conversa?.situacao === 'relatando' && conversa.dados.veiculo
    && !confirm('Você tem um relato em andamento. Deixar ele de lado para responder a oficina?')) return;
  let dados;
  try {
    dados = await buscarPerguntas(l.id);
  } catch {
    return alert('Sem sinal agora. Tente de novo quando tiver internet.');
  }
  if (dados.situacao !== 'perguntas') return mostrarMeus();
  conferencia++;
  conversa = { dados: {}, situacao: 'perguntas' };
  mostrarTela('tela-chat', { manterConversa: true });
  chat.limpar();
  chat.sistema(`${tituloRelato(l)} · ${dataHora(l.criado_em)}`);
  fazerPerguntas({ id: l.id, veiculo: l.veiculo, categoria: l.categoria }, dados);
}

function prepararVoz() {
  if (!voz.suportada) { $('#btn-voz').hidden = true; return; }
  voz.carregar();
  speechSynthesis.addEventListener?.('voiceschanged', () => { voz.carregar(); $('#btn-voz').hidden = !voz.disponivel(); });
  const botao = $('#btn-voz');
  const mostrar = () => {
    const ligado = leituraAutomatica();
    botao.setAttribute('aria-pressed', String(ligado));
    botao.textContent = ligado ? '🔊' : '🔇';
    botao.title = ligado ? 'Leitura em voz alta ligada' : 'Leitura em voz alta desligada';
  };
  botao.addEventListener('click', () => {
    localStorage.setItem('lerPerguntas', leituraAutomatica() ? 'nao' : 'sim');
    if (!leituraAutomatica()) voz.parar();
    mostrar();
  });
  mostrar();
}

// ---------- Navegação ----------
function mostrarTela(id, { manterConversa = false } = {}) {
  if (id !== 'tela-chat') { voz.parar(); microfone.parar(true); }
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== id;
  for (const b of document.querySelectorAll('#abas button[data-tela]')) b.classList.toggle('ativa', b.dataset.tela === id);
  $('#abas').hidden = id === 'tela-cadastro';
  $('#compositor').hidden = id !== 'tela-chat';
  document.body.classList.toggle('modo-chat', id === 'tela-chat');
  if (id === 'tela-meus') mostrarMeus();
  // Na aba "Novo relato": continua a conversa em andamento; se a anterior já terminou, começa outra.
  if (id === 'tela-chat' && !manterConversa && (!conversa || conversa.situacao === 'concluida')) novaConversa();
  else window.scrollTo(0, id === 'tela-chat' ? document.body.scrollHeight : 0);
}

function iniciar() {
  atualizarConexao();
  window.addEventListener('online', () => { atualizarConexao(); sincronizar(); });
  window.addEventListener('offline', atualizarConexao);
  setInterval(() => {
    if (!navigator.onLine) return;
    sincronizar();
    atualizarPerguntasPendentes();
  }, 30000);

  prepararVoz();
  prepararCaixa();
  carregarConfig();

  $('#form-cadastro').addEventListener('submit', (e) => {
    e.preventDefault();
    const d = new FormData(e.target);
    perfil = { matricula: String(d.get('matricula')).trim(), motorista: String(d.get('motorista') || '').trim(), consentimentoEm: new Date().toISOString() };
    localStorage.setItem('perfil', JSON.stringify(perfil));
    conversa = null;
    mostrarTela('tela-chat');
  });
  $('#abas').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tela) return mostrarTela(b.dataset.tela);
    if (b.dataset.acao === 'sair' && confirm('Trocar o motorista deste celular?')) {
      localStorage.removeItem('perfil');
      perfil = null;
      conversa = null;
      mostrarTela('tela-cadastro');
    }
  });

  mostrarTela(perfil ? 'tela-chat' : 'tela-cadastro');
  migrarFilaAntiga().then(() => { atualizarContador(); sincronizar(); });
  atualizarPerguntasPendentes();

  // Com certificado autoassinado o navegador recusa o modo offline; o resto do app funciona.
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(() => {});
}

iniciar();
