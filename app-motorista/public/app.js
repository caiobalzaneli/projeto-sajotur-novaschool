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
function tipoAudio() {
  for (const t of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']) {
    if (MediaRecorder.isTypeSupported?.(t)) return t;
  }
  return '';
}

// Um gravador para cada lugar do app (relato e respostas às perguntas da oficina).
function criarGravador({ botao, tempo, aviso, previa, apagar, rotulo, rotuloDeNovo, semAudio, aoMudar = () => {} }) {
  let gravador = null;
  let blob = null;
  let cronometro = null;

  function avisar(texto) {
    aviso.hidden = !texto;
    aviso.textContent = texto || '';
  }

  function estado(ativo) {
    botao.classList.toggle('ativo', ativo);
    botao.textContent = ativo ? '⏹️ Parar gravação' : blob ? rotuloDeNovo : rotulo;
    tempo.hidden = !ativo;
    if (ativo) tempo.textContent = '0:00';
  }

  function mostrar(novo) {
    blob = novo && novo.size ? novo : null;
    const player = $('audio', previa);
    if (player.src) URL.revokeObjectURL(player.src);
    player.removeAttribute('src');
    if (blob) player.src = URL.createObjectURL(blob);
    previa.hidden = !blob;
    estado(false);
    aoMudar(blob);
  }

  async function alternar() {
    if (gravador?.state === 'recording') {
      gravador.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const tipo = tipoAudio();
      const pedacos = [];
      const g = new MediaRecorder(stream, tipo ? { mimeType: tipo } : undefined);
      gravador = g;
      g.ondataavailable = (e) => { if (e.data.size) pedacos.push(e.data); };
      g.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        clearInterval(cronometro);
        mostrar(new Blob(pedacos, { type: (g.mimeType || tipo || 'audio/webm').split(';')[0] }));
      };
      g.start();
      const inicio = Date.now();
      cronometro = setInterval(() => {
        const seg = Math.floor((Date.now() - inicio) / 1000);
        tempo.textContent = `${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, '0')}`;
        if (seg >= MAX_SEGUNDOS_AUDIO && g.state === 'recording') g.stop();
      }, 250);
      avisar('');
      estado(true);
    } catch {
      avisar(`Não foi possível usar o microfone. Libere a permissão no navegador ou ${semAudio}.`);
    }
  }

  if (!window.isSecureContext) {
    botao.disabled = true;
    avisar(`A gravação de áudio precisa de conexão segura (https). Por enquanto, ${semAudio}.`);
  } else if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    botao.disabled = true;
    avisar(`Este celular não permite gravar áudio pelo navegador. ${semAudio[0].toUpperCase()}${semAudio.slice(1)}.`);
  }
  botao.addEventListener('click', alternar);
  apagar.addEventListener('click', () => mostrar(null));

  return {
    get audio() { return blob; },
    gravando: () => gravador?.state === 'recording',
    parar: () => { if (gravador?.state === 'recording') gravador.stop(); },
    limpar: () => mostrar(null),
  };
}

let gravadorRelato = null;

function prepararGravadores() {
  gravadorRelato = criarGravador({
    botao: $('#btn-gravar'), tempo: $('#tempo-gravacao'), aviso: $('#aviso-audio'),
    previa: $('#previa-audio'), apagar: $('#btn-apagar-audio'),
    rotulo: '🎙️ Gravar áudio', rotuloDeNovo: '🎙️ Gravar de novo', semAudio: 'escreva o relato',
  });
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
  if (gravadorRelato.gravando()) return mostrarErro('Pare a gravação antes de enviar.');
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
  if (!gravadorRelato.audio && !descricao) return mostrarErro('Grave um áudio ou escreva o que aconteceu.');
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
    audio: gravadorRelato.audio,
    foto: fotoBlob,
    erro: null,
  };
  await fila.guardar(item);
  localStorage.setItem('ultimoVeiculo', veiculo);

  f.reset();
  f.veiculo.value = veiculo;
  gravadorRelato.limpar();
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
  if (chegou) acompanharConferencia({ id: item.id, veiculo, categoria });
}

// ---------- Perguntas da oficina ----------
// Depois do envio, a IA confere o relato e pode fazer perguntas (qual roda, qual poltrona...).
let conferencia = 0; // muda a cada nova espera, para cancelar a anterior
let perguntasAbertas = null; // { relato, numero, perguntas }

async function buscarPerguntas(id) {
  const resp = await fetch(`/api/relatos/${id}/perguntas?matricula=${encodeURIComponent(perfil.matricula)}`);
  if (!resp.ok) throw new Error(`Erro ${resp.status}`);
  return resp.json();
}

async function acompanharConferencia(relato, textoEspera) {
  const minha = ++conferencia;
  const caixa = $('#conferindo');
  const resultado = $('#resultado-conferencia');
  $('span:last-child', caixa).textContent = textoEspera || 'Conferindo se o relato está completo para a oficina…';
  caixa.hidden = false;
  resultado.hidden = true;
  const fim = Date.now() + 3 * 60 * 1000; // a transcrição do áudio pode levar até 1 a 2 minutos
  let ultima = null;
  while (Date.now() < fim && minha === conferencia) {
    try {
      ultima = await buscarPerguntas(relato.id);
      if (ultima.situacao !== 'analisando') break;
    } catch { /* sem rede agora: tenta de novo */ }
    await new Promise((ok) => setTimeout(ok, 3000));
  }
  if (minha !== conferencia) return; // o motorista saiu da tela
  caixa.hidden = true;
  if (ultima?.situacao === 'perguntas') return abrirPerguntas(relato, ultima);
  const textos = {
    completa: 'Relato completo. A oficina tem o que precisa. Obrigado!',
    analisando: 'Se a oficina precisar de mais detalhes, as perguntas vão aparecer em "Meus relatos".',
  };
  resultado.textContent = textos[ultima?.situacao] || '';
  resultado.hidden = !resultado.textContent;
  atualizarPerguntasPendentes();
}

// ---------- Leitura das perguntas em voz alta ----------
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

function textosParaLer(perguntas, relato) {
  return [
    `A oficina precisa de mais detalhes sobre o carro ${relato.veiculo}.`,
    ...perguntas.map((p, i) => `Pergunta ${i + 1}. ${p}`),
    'Responda todas as perguntas. Em cada uma, toque em Responder falando, ou escreva. Se não souber, toque em Não sei.',
  ];
}

function prepararVoz() {
  if (!voz.suportada) return;
  voz.carregar();
  speechSynthesis.addEventListener?.('voiceschanged', () => voz.carregar());
  const lerSozinho = $('#ler-sozinho');
  lerSozinho.checked = localStorage.getItem('lerPerguntas') !== 'nao';
  lerSozinho.addEventListener('change', () => localStorage.setItem('lerPerguntas', lerSozinho.checked ? 'sim' : 'nao'));
  const botao = $('#btn-ouvir');
  voz.aoMudar = (falando) => {
    botao.textContent = falando ? '⏹️ Parar a leitura' : '🔊 Ouvir as perguntas';
    botao.classList.toggle('falando', falando);
  };
  botao.addEventListener('click', () => {
    if (voz.falando) return voz.parar();
    if (perguntasAbertas) voz.falar(textosParaLer(perguntasAbertas.perguntas, perguntasAbertas.relato));
  });
}

let gravadoresPerguntas = [];

function abrirPerguntas(relato, dados) {
  perguntasAbertas = { relato, numero: dados.rodada.numero, perguntas: dados.rodada.perguntas };
  const porAudio = Boolean(dados.respostaPorAudio);
  gravadoresPerguntas.forEach((g) => g.limpar());
  gravadoresPerguntas = [];
  $('#perguntas-relato').textContent = `Carro ${relato.veiculo} · ${nomeCategoria(relato.categoria)}.`;
  $('#como-responder').textContent = porAudio
    ? 'Responda todas as perguntas: em cada uma, grave a resposta falando ou escreva. Se não souber, toque em "Não sei".'
    : 'Responda todas as perguntas por escrito. Se não souber, toque em "Não sei".';
  $('#lista-perguntas').replaceChildren(...dados.rodada.perguntas.map((texto, i) => {
    const caixa = Object.assign(document.createElement('div'), { className: 'pergunta-item' });
    const rotulo = document.createElement('label');
    const linha = Object.assign(document.createElement('div'), { className: 'linha-pergunta' });
    const pergunta = Object.assign(document.createElement('span'), { className: 'texto-pergunta', textContent: `${i + 1}. ${texto}` });
    linha.append(pergunta);
    if (voz.disponivel()) {
      const ouvir = Object.assign(document.createElement('button'), { type: 'button', className: 'ouvir-uma', textContent: '🔊', title: 'Ouvir esta pergunta' });
      ouvir.setAttribute('aria-label', `Ouvir a pergunta ${i + 1}`);
      ouvir.addEventListener('click', (ev) => { ev.preventDefault(); voz.falar(`Pergunta ${i + 1}. ${texto}`); });
      linha.append(ouvir);
    }
    rotulo.append(linha);
    caixa.append(rotulo);

    // Resposta falada desta pergunta
    if (porAudio) {
      const gravador = Object.assign(document.createElement('div'), { className: 'gravador' });
      const botao = Object.assign(document.createElement('button'), { type: 'button', className: 'botao gravar', textContent: '🎙️ Responder falando' });
      const tempo = Object.assign(document.createElement('span'), { className: 'tempo', hidden: true, textContent: '0:00' });
      gravador.append(botao, tempo);
      const aviso = Object.assign(document.createElement('p'), { className: 'dica', hidden: true });
      const previa = Object.assign(document.createElement('div'), { className: 'previa-audio', hidden: true });
      const player = Object.assign(document.createElement('audio'), { controls: true });
      const apagar = Object.assign(document.createElement('button'), { type: 'button', className: 'link', textContent: 'Apagar áudio' });
      previa.append(player, apagar);
      caixa.append(gravador, aviso, previa);
      botao.addEventListener('click', () => { voz.parar(); pararOutrasGravacoes(i); }, true);
      gravadoresPerguntas[i] = criarGravador({
        botao, tempo, aviso, previa, apagar,
        rotulo: '🎙️ Responder falando', rotuloDeNovo: '🎙️ Gravar de novo', semAudio: 'escreva a resposta',
        aoMudar: () => marcarRespondida(i),
      });
    }

    const campo = Object.assign(document.createElement('textarea'), {
      name: `resposta${i}`, rows: 2, maxLength: 500, placeholder: porAudio ? 'Ou escreva aqui' : 'Escreva aqui',
    });
    campo.setAttribute('aria-label', `Resposta da pergunta ${i + 1}`);
    campo.addEventListener('input', () => marcarRespondida(i));
    const acoes = Object.assign(document.createElement('div'), { className: 'acoes-resposta' });
    const naoSei = Object.assign(document.createElement('button'), { type: 'button', className: 'link nao-sei', textContent: 'Não sei' });
    naoSei.addEventListener('click', () => { campo.value = 'Não sei'; marcarRespondida(i); });
    const ok = Object.assign(document.createElement('span'), { className: 'respondida', hidden: true, textContent: '✓ Respondida' });
    acoes.append(naoSei, ok);
    caixa.append(campo, acoes);
    return caixa;
  }));
  $('#caixa-ouvir').hidden = !voz.disponivel();
  erroPerguntas('');
  mostrarTela('tela-perguntas');
  if (voz.disponivel() && $('#ler-sozinho').checked) voz.falar(textosParaLer(perguntasAbertas.perguntas, relato));
}

function respostaDaPergunta(i) {
  const campo = $('#form-perguntas')[`resposta${i}`];
  return { texto: campo ? campo.value.trim() : '', audio: gravadoresPerguntas[i]?.audio || null };
}

function marcarRespondida(i) {
  const caixa = $('#lista-perguntas').children[i];
  if (!caixa) return;
  const r = respostaDaPergunta(i);
  const respondida = Boolean(r.texto || r.audio);
  $('.respondida', caixa).hidden = !respondida;
  if (respondida) caixa.classList.remove('sem-resposta');
}

// Só um microfone por vez: começar a gravar uma pergunta encerra a gravação de outra.
function pararOutrasGravacoes(atual) {
  gravadoresPerguntas.forEach((g, i) => { if (i !== atual && g?.gravando()) g.parar(); });
}

function erroPerguntas(texto) {
  const el = $('#erro-perguntas');
  el.hidden = !texto;
  el.textContent = texto || '';
}

async function enviarRespostas(e) {
  e.preventDefault();
  if (!perguntasAbertas) return;
  if (gravadoresPerguntas.some((g) => g?.gravando())) return erroPerguntas('Pare a gravação antes de enviar.');
  voz.parar();
  const respostas = perguntasAbertas.perguntas.map((_, i) => respostaDaPergunta(i));
  const faltando = respostas.map((r, i) => (r.texto || r.audio ? null : i)).filter((i) => i !== null);
  for (const caixa of $('#lista-perguntas').children) caixa.classList.remove('sem-resposta');
  if (faltando.length) {
    for (const i of faltando) $('#lista-perguntas').children[i].classList.add('sem-resposta');
    $('#lista-perguntas').children[faltando[0]].scrollIntoView({ behavior: 'smooth', block: 'center' });
    const nums = faltando.map((i) => i + 1).join(', ');
    voz.falar(`Falta responder a pergunta ${nums}.`);
    return erroPerguntas(`Falta responder a pergunta ${nums}. Grave, escreva ou toque em "Não sei".`);
  }
  const botao = $('button[type=submit]', e.target);
  botao.disabled = true;
  try {
    const corpo = {
      matricula: perfil.matricula,
      numero: perguntasAbertas.numero,
      respostas: await Promise.all(respostas.map(async (r) => ({
        texto: r.texto,
        audio: r.audio ? { mime: r.audio.type, data: await blobParaBase64(r.audio) } : null,
      }))),
    };
    const resp = await fetch(`/api/relatos/${perguntasAbertas.relato.id}/respostas`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo),
    });
    const dados = await resp.json().catch(() => ({}));
    if (!resp.ok) return erroPerguntas(dados.erro || `Não foi possível enviar (erro ${resp.status}).`);
    const relato = perguntasAbertas.relato;
    perguntasAbertas = null;
    $('#titulo-enviado').textContent = 'Respostas enviadas';
    $('#texto-enviado').textContent = 'Obrigado! As respostas foram para a oficina junto com o relato.';
    mostrarTela('tela-enviado');
    acompanharConferencia(relato, 'Conferindo as respostas…');
  } catch {
    erroPerguntas('Sem sinal agora. Tente de novo quando tiver internet; as respostas ficam na tela.');
  } finally {
    botao.disabled = false;
  }
}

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
    titulo.textContent = `Carro ${l.veiculo} · ${nomeCategoria(l.categoria)}`;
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
      responder.addEventListener('click', async () => {
        try {
          const dados = await buscarPerguntas(l.id);
          if (dados.situacao === 'perguntas') abrirPerguntas({ id: l.id, veiculo: l.veiculo, categoria: l.categoria }, dados);
          else mostrarMeus();
        } catch {
          alert('Sem sinal agora. Tente de novo quando tiver internet.');
        }
      });
      li.append(responder);
    }
    return li;
  }));
  $('#meus-vazio').hidden = linhas.length > 0;
}

// ---------- Navegação ----------
function mostrarTela(id) {
  if (id !== 'tela-perguntas') voz.parar();
  if (id !== 'tela-enviado') conferencia++; // para de esperar a conferência do relato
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
  setInterval(() => {
    if (!navigator.onLine) return;
    sincronizar();
    atualizarPerguntasPendentes();
  }, 30000);

  prepararGravadores();
  prepararVoz();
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
  $('#form-perguntas').addEventListener('submit', enviarRespostas);
  $('#btn-responder-depois').addEventListener('click', () => mostrarTela('tela-meus'));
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
  atualizarPerguntasPendentes();

  // Com certificado autoassinado o navegador recusa o modo offline; o resto do app funciona.
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(() => {});
}

iniciar();
