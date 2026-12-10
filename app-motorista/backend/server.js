'use strict';
// Servidor do protótipo "Relato de defeito" (etapa G1 do TO-BE).
// Sem dependências externas: usa apenas módulos do Node (>= 22.5), incluindo o SQLite embutido.
// A análise do relato pela IA usa a API do OpenRouter ou um webhook do n8n (opcional: sem eles, o resto funciona).

const http = require('node:http');
const net = require('node:net');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { criarTranscricao } = require('./transcricao');
const { criarAnalise } = require('./analise');
const { criarAutosky } = require('./autosky');
const { obterCertificado, ipsLocais } = require('./certificado');
const seguranca = require('./seguranca');

const RAIZ = path.join(__dirname, '..'); // pasta app-motorista: config, data, marca e certificado ficam nela
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(RAIZ, 'data'));
const MEDIA_DIR = path.join(DATA_DIR, 'midia');
const PUBLIC_DIR = path.join(RAIZ, 'frontend');
const CONFIG_DIR = path.join(RAIZ, 'config');
const MARCA_DIR = path.join(RAIZ, 'marca'); // logotipo da empresa, fora do Git
const PAINEL_PIN = process.env.PAINEL_PIN || '';
const MAX_BODY = 25 * 1024 * 1024; // áudio de até 2 min + foto reduzida, em base64
// Limites contra abuso: tentativas erradas de PIN e relatos novos por endereço, por janela de 15 minutos.
// O de relatos é folgado porque os celulares da garagem podem sair pelo mesmo IP do Wi-Fi.
const JANELA_LIMITE = 15 * 60 * 1000;
const limitePin = seguranca.criarLimitador({ limite: Number(process.env.LIMITE_PIN || 5), janela: JANELA_LIMITE });
const limiteRelatos = seguranca.criarLimitador({ limite: Number(process.env.LIMITE_RELATOS || 120), janela: JANELA_LIMITE });

// ---------- Configuração ----------
function lerJson(nome) {
  return JSON.parse(fs.readFileSync(path.join(CONFIG_DIR, nome), 'utf8'));
}
const categorias = lerJson('categorias.json');
const defeitosSimples = new Set(lerJson('defeitos-simples.json'));
// Frota: config/frota.json (gerado por importar-frota.js, fora do Git); sem ele, config/veiculos.json.
// Aceita só prefixos ("134") ou objetos { prefixo, tipo }.
const veiculos = (fs.existsSync(path.join(CONFIG_DIR, 'frota.json')) ? lerJson('frota.json') : lerJson('veiculos.json'))
  .map((v) => (typeof v === 'string' ? { prefixo: v, tipo: '' } : { prefixo: String(v.prefixo), tipo: v.tipo || '' }));
const categoriaIds = new Set(categorias.map((c) => c.id));

// ---------- Banco ----------
fs.mkdirSync(MEDIA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'relatos.db'));
db.exec(`
  CREATE TABLE IF NOT EXISTS relatos (
    id TEXT PRIMARY KEY,
    matricula TEXT NOT NULL,
    motorista TEXT,
    veiculo TEXT NOT NULL,
    km INTEGER,
    local TEXT,
    categoria TEXT NOT NULL,
    pode_seguir INTEGER,
    descricao TEXT,
    audio TEXT,
    foto TEXT,
    sugestao_simples INTEGER NOT NULL DEFAULT 0,
    completo INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'novo',
    numero_os TEXT,
    observacao TEXT,
    criado_em TEXT NOT NULL,
    recebido_em TEXT NOT NULL,
    os_aberta_em TEXT,
    atualizado_em TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_relatos_matricula ON relatos (matricula);
  CREATE INDEX IF NOT EXISTS idx_relatos_recebido ON relatos (recebido_em);
`);
// Colunas da transcrição (acrescentadas em bancos criados antes dela).
const colunas = new Set(db.prepare('PRAGMA table_info(relatos)').all().map((c) => c.name));
if (!colunas.has('transcricao')) db.exec('ALTER TABLE relatos ADD COLUMN transcricao TEXT');
if (!colunas.has('transcricao_status')) db.exec('ALTER TABLE relatos ADD COLUMN transcricao_status TEXT');
// Análise pela IA: resultado (JSON), situação (pendente | perguntas | completa | erro) e tentativas.
if (!colunas.has('analise')) db.exec('ALTER TABLE relatos ADD COLUMN analise TEXT');
if (!colunas.has('analise_status')) db.exec('ALTER TABLE relatos ADD COLUMN analise_status TEXT');
if (!colunas.has('analise_em')) db.exec('ALTER TABLE relatos ADD COLUMN analise_em TEXT');
if (!colunas.has('analise_erro')) db.exec('ALTER TABLE relatos ADD COLUMN analise_erro TEXT');
if (!colunas.has('analise_tentativas')) db.exec('ALTER TABLE relatos ADD COLUMN analise_tentativas INTEGER NOT NULL DEFAULT 0');
// Campos que a IA preencheu a partir do áudio ou do texto do motorista (JSON: veiculo, categoria, pode_seguir).
if (!colunas.has('preenchido_ia')) db.exec('ALTER TABLE relatos ADD COLUMN preenchido_ia TEXT');
// Hash da chave do aparelho que enviou o relato. Relatos antigos (sem chave) seguem só pela matrícula.
if (!colunas.has('chave_hash')) db.exec('ALTER TABLE relatos ADD COLUMN chave_hash TEXT');
// Rodadas de perguntas da IA ao motorista e as respostas dele (texto e/ou áudio).
db.exec(`
  CREATE TABLE IF NOT EXISTS rodadas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    relato_id TEXT NOT NULL,
    numero INTEGER NOT NULL,
    perguntas TEXT NOT NULL,
    criado_em TEXT NOT NULL,
    respostas TEXT,
    audio TEXT,
    transcricao TEXT,
    transcricao_status TEXT,
    respondido_em TEXT,
    UNIQUE (relato_id, numero)
  );
  CREATE TABLE IF NOT EXISTS respostas_audio (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rodada_id INTEGER NOT NULL,
    indice INTEGER NOT NULL,
    audio TEXT NOT NULL,
    transcricao TEXT,
    transcricao_status TEXT,
    UNIQUE (rodada_id, indice)
  );
`);

const STATUS = ['novo', 'em_analise', 'os_aberta', 'descartado'];

// ---------- Utilidades HTTP ----------
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.webm': 'audio/webm',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.aac': 'audio/aac',
  '.wav': 'audio/wav',
};
const AUDIO_EXT = { 'audio/webm': '.webm', 'audio/ogg': '.ogg', 'audio/mp4': '.m4a', 'audio/mpeg': '.mp3', 'audio/aac': '.aac', 'audio/wav': '.wav' };
const IMAGEM_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

function cabecalhosSeguranca(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; style-src 'self'; script-src 'self'; connect-src 'self'"
  );
}

function enviarJson(res, status, corpo) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(corpo));
}

function erro(res, status, mensagem) {
  enviarJson(res, status, { erro: mensagem });
}

function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    let tamanho = 0;
    const partes = [];
    req.on('data', (parte) => {
      tamanho += parte.length;
      if (tamanho > MAX_BODY) {
        reject(Object.assign(new Error('Relato grande demais'), { status: 413 }));
        req.destroy();
        return;
      }
      partes.push(parte);
    });
    req.on('end', () => {
      try {
        resolve(partes.length ? JSON.parse(Buffer.concat(partes).toString('utf8')) : {});
      } catch {
        reject(Object.assign(new Error('JSON inválido'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function lerCookies(req) {
  const saida = {};
  for (const par of (req.headers.cookie || '').split(';')) {
    const i = par.indexOf('=');
    if (i > 0) {
      const valor = par.slice(i + 1).trim();
      saida[par.slice(0, i).trim()] = seguranca.decodificar(valor) ?? valor;
    }
  }
  return saida;
}

// ---------- Painel: sessão por PIN ----------
const DURACAO_SESSAO = 12 * 60 * 60 * 1000;
const sessoes = seguranca.criarSessoes({ duracao: DURACAO_SESSAO });

function pinConfere(pin) {
  if (!PAINEL_PIN || typeof pin !== 'string') return false;
  const a = crypto.createHash('sha256').update(pin).digest();
  const b = crypto.createHash('sha256').update(PAINEL_PIN).digest();
  return crypto.timingSafeEqual(a, b);
}

function sessaoValida(req) {
  return sessoes.valida(lerCookies(req).painel);
}

// Cookie do painel: com Secure quando a conexão é https (no http local o navegador recusaria).
function cookiePainel(req, valor, maxAge) {
  const seguro = req.socket.encrypted ? '; Secure' : '';
  return `painel=${valor}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${seguro}`;
}

const falha = (status, mensagem, extra = {}) => Object.assign(new Error(mensagem), { status, ...extra });

// ---------- Regras do relato ----------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function texto(valor, max) {
  if (valor === undefined || valor === null) return null;
  const t = String(valor).trim();
  return t ? t.slice(0, max) : null;
}

function salvarMidia(id, tipo, midia, extensoes) {
  if (!midia || !midia.data) return null;
  const mime = String(midia.mime || '').split(';')[0].trim().toLowerCase();
  const ext = extensoes[mime];
  if (!ext) throw Object.assign(new Error(`Formato de ${tipo} não aceito: ${mime || 'desconhecido'}`), { status: 400 });
  const bytes = Buffer.from(String(midia.data), 'base64');
  if (!bytes.length) return null;
  const nome = `${id}-${tipo}${ext}`;
  fs.writeFileSync(path.join(MEDIA_DIR, nome), bytes);
  return nome;
}

// Sugestão para o gateway D3 ("defeito simples?"): regra determinística.
// A lista oficial de defeitos simples ainda será definida (questão 16); o chefe de oficina confirma.
function sugereSimples(categoria, podeSeguir) {
  return defeitosSimples.has(categoria) && podeSeguir === 1 ? 1 : 0;
}

// Indicador "% de OS completas" (candidata C): hipótese de completude a validar com a oficina.
// Um áudio conta como relato, a menos que a transcrição mostre que ele está vazio (só ruído ou silêncio).
function estaCompleto(r) {
  const audioUtil = r.audio && !(r.transcricao_status === 'ok' && !r.transcricao);
  return r.veiculo && r.categoria && (r.descricao || audioUtil) && r.pode_seguir !== null ? 1 : 0;
}

function recalcularCompleto(id) {
  const r = db.prepare('SELECT * FROM relatos WHERE id = ?').get(id);
  if (r) db.prepare('UPDATE relatos SET completo = ? WHERE id = ?').run(estaCompleto(r), id);
}

let analise = null;
const transcricao = criarTranscricao({
  db,
  mediaDir: MEDIA_DIR,
  // Áudio transcrito: atualiza a completude e segue para a análise da IA.
  aoTranscrever(tipo, id) {
    if (tipo === 'relato') {
      recalcularCompleto(id);
      analise.retomar(id);
    } else {
      const rodada = tipo === 'resposta_pergunta'
        ? db.prepare('SELECT r.relato_id FROM respostas_audio a JOIN rodadas r ON r.id = a.rodada_id WHERE a.id = ?').get(id)
        : db.prepare('SELECT relato_id FROM rodadas WHERE id = ?').get(id);
      if (rodada) analise.retomar(rodada.relato_id);
    }
  },
  // Transcrição parou: a análise não espera mais pelo texto dos áudios.
  aoMudarSituacao(nova) {
    if (nova === 'indisponivel' || nova === 'desligada') analise.revisar();
  },
});
// Acha o carro na frota mesmo sem os zeros à esquerda ("94" -> "094"). Sem lista da frota, aceita o que veio.
function acharVeiculo(dito) {
  const t = String(dito || '').trim().toUpperCase().replace(/^CARRO\s*/, '');
  if (!t) return null;
  if (!veiculos.length) return t.slice(0, 20);
  const v = veiculos.find((x) => x.prefixo.toUpperCase() === t)
    || (/^\d+$/.test(t) ? veiculos.find((x) => /^\d+$/.test(x.prefixo) && Number(x.prefixo) === Number(t)) : undefined);
  return v ? v.prefixo : null;
}

// Atualiza carro, tipo de defeito e "pode rodar" e recalcula o que depende deles.
// `origem` = 'ia' (tirado do relato pela IA) ou 'motorista' (o motorista escolheu ou corrigiu no app).
function definirDados(id, novos, origem) {
  const r = db.prepare('SELECT * FROM relatos WHERE id = ?').get(id);
  if (!r) return null;
  let ia = [];
  try { ia = JSON.parse(r.preenchido_ia || '[]'); } catch { ia = []; }
  const campos = {};
  if (novos.veiculo) campos.veiculo = novos.veiculo;
  if (novos.categoria && categoriaIds.has(novos.categoria)) campos.categoria = novos.categoria;
  if (novos.pode_seguir === 0 || novos.pode_seguir === 1) campos.pode_seguir = novos.pode_seguir;
  if (!Object.keys(campos).length) return r;
  for (const k of Object.keys(campos)) {
    ia = ia.filter((x) => x !== k);
    if (origem === 'ia') ia.push(k);
  }
  const atual = { ...r, ...campos };
  db.prepare(`UPDATE relatos SET veiculo = ?, categoria = ?, pode_seguir = ?, preenchido_ia = ?, sugestao_simples = ?,
    completo = ?, atualizado_em = ? WHERE id = ?`).run(atual.veiculo, atual.categoria, atual.pode_seguir,
    ia.length ? JSON.stringify(ia) : null, sugereSimples(atual.categoria, atual.pode_seguir), estaCompleto(atual),
    new Date().toISOString(), id);
  return db.prepare('SELECT * FROM relatos WHERE id = ?').get(id);
}

analise = criarAnalise({
  db, categorias, veiculos, transcricao,
  // A IA leu o relato: preenche só o que o motorista ainda não informou.
  aoAnalisar(id, resultado) {
    const r = db.prepare('SELECT veiculo, categoria, pode_seguir FROM relatos WHERE id = ?').get(id);
    if (!r) return;
    const d = resultado.dados_relato || {};
    definirDados(id, {
      veiculo: r.veiculo ? null : acharVeiculo(d.carro),
      categoria: r.categoria ? null : resultado.categoria_sugerida,
      pode_seguir: r.pode_seguir !== null ? null : d.pode_seguir === 'sim' ? 1 : d.pode_seguir === 'nao' ? 0 : null,
    }, 'ia');
  },
});
// Lançamento da OS no Auto.Sky pelo robô, depois da aprovação no painel (config/autosky.json, fora do Git).
const autosky = criarAutosky({
  db,
  categorias,
  mediaDir: MEDIA_DIR,
  arquivoConfig: path.resolve(CONFIG_DIR, process.env.AUTOSKY_CONFIG || 'autosky.json'),
  perfilDir: path.resolve(process.env.AUTOSKY_PERFIL || path.join(RAIZ, 'autosky-perfil')),
});

function receberRelato(corpo, { chave, ip }) {
  const id = String(corpo.id || '');
  if (!UUID.test(id)) throw Object.assign(new Error('Identificador do relato inválido'), { status: 400 });

  const existente = db.prepare('SELECT id, status, sugestao_simples FROM relatos WHERE id = ?').get(id);
  if (existente) return { ...existente, repetido: true }; // reenvio após falta de sinal

  const chaveHash = seguranca.hashChave(chave);
  if (!chaveHash) throw falha(400, 'Atualize o app: falta a chave deste celular');
  if (limiteRelatos.bloqueado(ip)) {
    throw falha(429, 'Muitos relatos seguidos. Espere alguns minutos.', { retryAfter: limiteRelatos.esperaSegundos(ip) });
  }

  const matricula = texto(corpo.matricula, 20);
  const veiculo = texto(corpo.veiculo, 20) || '';
  const categoria = texto(corpo.categoria, 40) || '';
  if (!matricula) throw Object.assign(new Error('Informe a matrícula'), { status: 400 });
  // Carro, tipo de defeito e "pode rodar" podem faltar: o motorista conta tudo no áudio, a IA preenche
  // o que ele disse, e o app pergunta o que faltar (POST /api/relatos/:id/dados).
  if (categoria && !categoriaIds.has(categoria)) throw Object.assign(new Error('Tipo de defeito inválido'), { status: 400 });

  let km = null;
  if (corpo.km !== undefined && corpo.km !== null && corpo.km !== '') {
    km = Number(corpo.km);
    if (!Number.isInteger(km) || km < 0 || km > 9999999) throw Object.assign(new Error('Km inválido'), { status: 400 });
  }
  const podeSeguir = corpo.podeSeguir === true ? 1 : corpo.podeSeguir === false ? 0 : null;

  const agora = new Date().toISOString();
  const criado = new Date(corpo.criadoEm);
  const criadoEm = Number.isNaN(criado.getTime()) || criado.getTime() > Date.now() + 5 * 60 * 1000 ? agora : criado.toISOString();

  const audio = salvarMidia(id, 'audio', corpo.audio, AUDIO_EXT);
  const foto = salvarMidia(id, 'foto', corpo.foto, IMAGEM_EXT);

  const r = {
    id,
    matricula,
    motorista: texto(corpo.motorista, 80),
    veiculo: veiculo.toUpperCase(),
    km,
    local: texto(corpo.local, 120),
    categoria,
    pode_seguir: podeSeguir,
    descricao: texto(corpo.descricao, 2000),
    audio,
    foto,
  };
  r.sugestao_simples = sugereSimples(categoria, podeSeguir);
  r.completo = estaCompleto(r);

  db.prepare(
    `INSERT INTO relatos (id, matricula, motorista, veiculo, km, local, categoria, pode_seguir, descricao, audio, foto,
      sugestao_simples, completo, status, criado_em, recebido_em, atualizado_em, chave_hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'novo', ?, ?, ?, ?)`
  ).run(r.id, r.matricula, r.motorista, r.veiculo, r.km, r.local, r.categoria, r.pode_seguir, r.descricao, r.audio, r.foto,
    r.sugestao_simples, r.completo, criadoEm, agora, agora, chaveHash);
  limiteRelatos.registrar(ip);
  if (audio) transcricao.enfileirar(id);
  analise.pedir(id); // espera a transcrição do áudio, se houver

  return { id, status: 'novo', sugestao_simples: r.sugestao_simples, repetido: false };
}

// ---------- Perguntas da IA ao motorista ----------
// O relato só abre para o celular que o enviou (chave do aparelho) e com a matrícula certa.
function relatoDoMotorista(id, matricula, chave) {
  const r = db.prepare('SELECT * FROM relatos WHERE id = ?').get(id);
  const dono = r && matricula && r.matricula === matricula && (!r.chave_hash || seguranca.chaveConfere(chave, r.chave_hash));
  if (!dono) throw falha(404, 'Relato não encontrado');
  return r;
}

function rodadaAberta(relatoId) {
  return db.prepare('SELECT * FROM rodadas WHERE relato_id = ? AND respondido_em IS NULL ORDER BY numero DESC LIMIT 1').get(relatoId);
}

// O que o app do motorista mostra depois de enviar o relato.
function situacaoPerguntas(r) {
  const aberta = r.analise_status === 'perguntas' ? rodadaAberta(r.id) : null;
  let situacao = 'sem_analise';
  if (aberta) situacao = 'perguntas';
  else if (r.analise_status === 'completa') situacao = 'completa';
  else if (r.analise_status === 'pendente' && analise.situacao() === 'ativa') situacao = 'analisando';
  let ia = [];
  try { ia = JSON.parse(r.preenchido_ia || '[]'); } catch { ia = []; }
  let resultado = null;
  try { resultado = r.analise ? JSON.parse(r.analise) : null; } catch { resultado = null; }
  return {
    situacao,
    // Orientação da IA ao motorista: pode seguir viagem ou não. `final` = depois das respostas dele.
    orientacao: resultado?.veredito_pode_seguir ? {
      podeSeguir: resultado.veredito_pode_seguir === 'sim',
      mensagem: resultado.mensagem_motorista || '',
      final: r.analise_status === 'completa',
    } : null,
    rodada: aberta ? { numero: aberta.numero, perguntas: JSON.parse(aberta.perguntas).map((p) => p.pergunta) } : null,
    respostaPorAudio: transcricao.vaiTranscrever(),
    // O que já se sabe do relato (o que a IA tirou do áudio vem em preenchidoIA), para o app perguntar o que falta.
    dados: {
      veiculo: r.veiculo || null,
      categoria: r.categoria || null,
      podeSeguir: r.pode_seguir === null ? null : r.pode_seguir === 1,
      preenchidoIA: ia,
    },
  };
}

function receberRespostas(r, corpo) {
  const numero = Number(corpo.numero);
  const rodada = db.prepare('SELECT * FROM rodadas WHERE relato_id = ? AND numero = ?').get(r.id, numero);
  if (!rodada) throw Object.assign(new Error('Pergunta não encontrada'), { status: 404 });
  if (rodada.respondido_em) return { repetido: true }; // reenvio
  const perguntas = JSON.parse(rodada.perguntas);
  const lista = Array.isArray(corpo.respostas) ? corpo.respostas : [];
  const porPergunta = lista.some((x) => x && typeof x === 'object');

  // Formato antigo (app ainda em cache no celular): textos e um áudio único para a rodada.
  if (!porPergunta) {
    const respostas = perguntas.map((_, i) => texto(lista[i], 500) || '');
    const audio = salvarMidia(r.id, `resposta${numero}`, corpo.audio, AUDIO_EXT);
    if (!audio && !respostas.some(Boolean)) throw Object.assign(new Error('Responda pelo menos uma pergunta ou grave um áudio'), { status: 400 });
    db.prepare('UPDATE rodadas SET respostas = ?, audio = ?, respondido_em = ? WHERE id = ?')
      .run(JSON.stringify(respostas), audio, new Date().toISOString(), rodada.id);
    db.prepare('UPDATE relatos SET atualizado_em = ? WHERE id = ?').run(new Date().toISOString(), r.id);
    if (audio) transcricao.enfileirar(rodada.id, 'resposta');
    analise.pedir(r.id);
    return { repetido: false };
  }

  // Formato atual: cada pergunta com a própria resposta, escrita ou falada. Todas precisam de resposta.
  const itens = perguntas.map((_, i) => ({
    texto: texto(lista[i]?.texto, 500) || '',
    temAudio: Boolean(lista[i]?.audio?.data),
  }));
  const faltando = itens.findIndex((x) => !x.texto && !x.temAudio);
  if (faltando >= 0) throw Object.assign(new Error(`Responda a pergunta ${faltando + 1}: escreva, toque em "Não sei" ou grave a resposta`), { status: 400 });
  const audios = itens.map((x, i) => (x.temAudio ? salvarMidia(r.id, `resposta${numero}-${i + 1}`, lista[i].audio, AUDIO_EXT) : null));
  db.prepare('UPDATE rodadas SET respostas = ?, respondido_em = ? WHERE id = ?')
    .run(JSON.stringify(itens.map((x) => x.texto)), new Date().toISOString(), rodada.id);
  const inserir = db.prepare('INSERT INTO respostas_audio (rodada_id, indice, audio) VALUES (?, ?, ?)');
  audios.forEach((audio, i) => {
    if (!audio) return;
    const { lastInsertRowid } = inserir.run(rodada.id, i, audio);
    transcricao.enfileirar(Number(lastInsertRowid), 'resposta_pergunta');
  });
  db.prepare('UPDATE relatos SET atualizado_em = ? WHERE id = ?').run(new Date().toISOString(), r.id);
  analise.pedir(r.id); // espera a transcrição do áudio da resposta, se houver
  return { repetido: false };
}

// Relato como o painel vê: com a análise da IA e as perguntas e respostas.
const audiosDaRodada = db.prepare('SELECT indice, audio, transcricao, transcricao_status FROM respostas_audio WHERE rodada_id = ? ORDER BY indice');
function relatoParaPainel(r) {
  const rodadas = db.prepare('SELECT * FROM rodadas WHERE relato_id = ? ORDER BY numero').all(r.id).map((x) => ({
    numero: x.numero,
    perguntas: JSON.parse(x.perguntas),
    respostas: x.respostas ? JSON.parse(x.respostas) : null,
    audios: audiosDaRodada.all(x.id),
    audio: x.audio,
    transcricao: x.transcricao,
    transcricao_status: x.transcricao_status,
    criado_em: x.criado_em,
    respondido_em: x.respondido_em,
  }));
  let resultado = null;
  try { resultado = r.analise ? JSON.parse(r.analise) : null; } catch { resultado = null; }
  let prints = [];
  try { prints = r.os_lancamento_prints ? JSON.parse(r.os_lancamento_prints) : []; } catch { prints = []; }
  let aprovado = null;
  try { aprovado = r.os_lancamento ? JSON.parse(r.os_lancamento) : null; } catch { aprovado = null; }
  const lancamento = {
    status: r.os_lancamento_status,
    erro: r.os_lancamento_erro,
    numero: r.os_lancamento_numero,
    prints,
    aprovado,
    aprovado_em: r.os_aprovado_em,
    lancado_em: r.os_lancado_em,
    rascunho: autosky.ligado && r.status !== 'os_aberta' && r.status !== 'descartado' ? autosky.rascunho(r) : null,
  };
  let preenchidoIA = [];
  try { preenchidoIA = JSON.parse(r.preenchido_ia || '[]'); } catch { preenchidoIA = []; }
  return { ...r, os_lancamento: undefined, os_lancamento_prints: undefined, preenchido_ia: preenchidoIA, analise: resultado, rodadas, lancamento };
}

function atualizarRelato(id, corpo) {
  const atual = db.prepare('SELECT * FROM relatos WHERE id = ?').get(id);
  if (!atual) throw Object.assign(new Error('Relato não encontrado'), { status: 404 });

  const status = corpo.status === undefined ? atual.status : String(corpo.status);
  if (!STATUS.includes(status)) throw Object.assign(new Error('Status inválido'), { status: 400 });
  const numeroOS = corpo.numeroOS === undefined ? atual.numero_os : texto(corpo.numeroOS, 30);
  const observacao = corpo.observacao === undefined ? atual.observacao : texto(corpo.observacao, 500);
  if (status === 'os_aberta' && !numeroOS) throw Object.assign(new Error('Informe o número da OS no Auto.Sky'), { status: 400 });

  const agora = new Date().toISOString();
  const osAbertaEm = status === 'os_aberta' ? atual.os_aberta_em || agora : atual.os_aberta_em;
  db.prepare('UPDATE relatos SET status = ?, numero_os = ?, observacao = ?, os_aberta_em = ?, atualizado_em = ? WHERE id = ?')
    .run(status, numeroOS, observacao, osAbertaEm, agora, id);
  return db.prepare('SELECT * FROM relatos WHERE id = ?').get(id);
}

function mediana(valores) {
  if (!valores.length) return null;
  const v = [...valores].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

function indicadores() {
  const linhas = db.prepare(
    'SELECT categoria, completo, status, sugestao_simples, criado_em, os_aberta_em, transcricao_status, analise, analise_status FROM relatos'
  ).all();
  const tempos = linhas
    .filter((l) => l.os_aberta_em)
    .map((l) => (new Date(l.os_aberta_em) - new Date(l.criado_em)) / 60000)
    .filter((m) => m >= 0);
  const porCategoria = {};
  for (const l of linhas) porCategoria[l.categoria] = (porCategoria[l.categoria] || 0) + 1;
  return {
    total: linhas.length,
    completos: linhas.filter((l) => l.completo).length,
    pendentes: linhas.filter((l) => l.status === 'novo' || l.status === 'em_analise').length,
    osAbertas: linhas.filter((l) => l.status === 'os_aberta').length,
    sugestaoSimples: linhas.filter((l) => l.sugestao_simples).length,
    medianaMinutosRelatoOS: mediana(tempos),
    porCategoria,
    transcricao: transcricao.situacao(),
    transcricoesPendentes: linhas.filter((l) => l.transcricao_status === 'pendente').length,
    analise: analise.situacao(),
    aguardandoMotorista: linhas.filter((l) => l.analise_status === 'perguntas').length,
    prontosParaOS: linhas.filter((l) => l.analise_status === 'completa').length,
    divergencias: linhas.filter((l) => l.analise && JSON.parse(l.analise).coerente === false).length,
    autosky: autosky.info(),
  };
}

function celulaCsv(valor) {
  if (valor === null || valor === undefined) return '';
  let t = String(valor);
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; // evita fórmulas ao abrir no Excel
  return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

function exportarCsv() {
  const nomes = Object.fromEntries(categorias.map((c) => [c.id, c.nome]));
  const linhas = db.prepare('SELECT * FROM relatos ORDER BY recebido_em').all();
  const cab = ['id', 'relato_em', 'recebido_em', 'matricula', 'motorista', 'carro', 'km', 'local', 'tipo_defeito', 'pode_seguir',
    'descricao', 'transcricao_audio', 'tem_audio', 'tem_foto', 'sugestao_defeito_simples', 'completo', 'status', 'numero_os', 'os_aberta_em', 'observacao',
    'ia_situacao', 'ia_coerente', 'ia_tipo_sugerido', 'ia_risco', 'ia_resumo_os', 'ia_pendencias', 'perguntas_e_respostas'];
  const rodadasDe = db.prepare('SELECT * FROM rodadas WHERE relato_id = ? ORDER BY numero');
  const corpo = linhas.map((r) => {
    let a = null;
    try { a = r.analise ? JSON.parse(r.analise) : null; } catch { a = null; }
    const conversa = rodadasDe.all(r.id).flatMap((x) => {
      const respostas = x.respostas ? JSON.parse(x.respostas) : [];
      const falas = Object.fromEntries(audiosDaRodada.all(x.id).map((a) => [a.indice, a.transcricao_status === 'ok' ? a.transcricao || '(sem fala)' : '(áudio sem transcrição)']));
      const itens = JSON.parse(x.perguntas).map((p, i) => {
        const partes = [respostas[i], falas[i] !== undefined ? `falou: ${falas[i]}` : null].filter(Boolean);
        return `P: ${p.pergunta} R: ${partes.join(' / ') || (x.respondido_em ? '—' : '(sem resposta)')}`;
      });
      if (x.transcricao) itens.push(`Áudio: ${x.transcricao}`);
      return itens;
    }).join(' | ');
    return [
    r.id, r.criado_em, r.recebido_em, r.matricula, r.motorista, r.veiculo, r.km, r.local, nomes[r.categoria] || r.categoria,
    r.pode_seguir === null ? '' : r.pode_seguir ? 'sim' : 'não', r.descricao, r.transcricao, r.audio ? 'sim' : 'não', r.foto ? 'sim' : 'não',
    r.sugestao_simples ? 'sim' : 'não', r.completo ? 'sim' : 'não', r.status, r.numero_os, r.os_aberta_em, r.observacao,
    r.analise_status, a ? (a.coerente ? 'sim' : 'não') : '', a?.categoria_sugerida ? nomes[a.categoria_sugerida] || a.categoria_sugerida : '',
    a?.risco, a?.resumo_os, a?.pendencias?.join(' | '), conversa,
  ].map(celulaCsv).join(';');
  });
  return '﻿' + [cab.join(';'), ...corpo].join('\r\n') + '\r\n';
}

// ---------- Arquivos estáticos ----------
function servirArquivo(res, base, relativo, cache) {
  const alvo = path.normalize(path.join(base, relativo));
  if (!alvo.startsWith(base + path.sep)) return erro(res, 404, 'Não encontrado');
  fs.stat(alvo, (e, st) => {
    if (e || !st.isFile()) return erro(res, 404, 'Não encontrado');
    res.writeHead(200, {
      'Content-Type': TIPOS[path.extname(alvo).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': cache,
    });
    fs.createReadStream(alvo).pipe(res);
  });
}

// ---------- Rotas ----------
function decodificarRota(texto) {
  const t = seguranca.decodificar(texto);
  if (t === null) throw falha(400, 'Endereço inválido');
  return t;
}

const chaveDoPedido = (req) => req.headers['x-chave-motorista'];
const ipDoPedido = (req) => req.socket.remoteAddress || '';

// Escritas na API: só do próprio site (Origin) e só com corpo JSON. Um formulário de outro site
// não consegue mandar JSON sem passar pela checagem do navegador (CORS).
function conferirEscrita(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return;
  if (!seguranca.origemConfere(req)) throw falha(403, 'Pedido de outro site recusado');
  const temCorpo = Number(req.headers['content-length'] || 0) > 0 || req.headers['transfer-encoding'] !== undefined;
  const json = /^application\/json\b/i.test(String(req.headers['content-type'] || ''));
  if (temCorpo && !json) throw falha(415, 'Envie o corpo em JSON');
}

async function rotear(req, res) {
  cabecalhosSeguranca(res);
  const url = new URL(req.url, 'http://localhost');
  const rota = url.pathname;
  const metodo = req.method;
  if (rota.startsWith('/api/')) conferirEscrita(req);

  if (rota === '/api/config' && metodo === 'GET') {
    return enviarJson(res, 200, { categorias, veiculos, defeitosSimples: [...defeitosSimples] });
  }

  if (rota === '/api/relatos' && metodo === 'POST') {
    const resultado = receberRelato(await lerCorpo(req), { chave: chaveDoPedido(req), ip: ipDoPedido(req) });
    return enviarJson(res, resultado.repetido ? 200 : 201, resultado);
  }

  // O motorista consulta só o andamento dos próprios relatos (sem áudio, foto ou texto).
  if (rota === '/api/relatos' && metodo === 'GET') {
    const matricula = texto(url.searchParams.get('matricula'), 20);
    if (!matricula) return erro(res, 400, 'Informe a matrícula');
    // Só os relatos deste celular (mais os antigos, de antes da chave do aparelho).
    const lista = db.prepare(
      `SELECT id, veiculo, categoria, status, numero_os, criado_em, analise_status FROM relatos
       WHERE matricula = ? AND (chave_hash IS NULL OR chave_hash = ?) ORDER BY criado_em DESC LIMIT 20`
    ).all(matricula, seguranca.hashChave(chaveDoPedido(req)) || '');
    return enviarJson(res, 200, lista.map(({ analise_status, ...r }) => ({
      ...r,
      perguntasPendentes: analise_status === 'perguntas' && Boolean(rodadaAberta(r.id)),
    })));
  }

  // Perguntas da IA para o motorista completar o relato.
  const mp = rota.match(/^\/api\/relatos\/([0-9a-f-]{36})\/(perguntas|respostas|dados)$/i);
  if (mp) {
    // O motorista confirma, corrige ou completa carro, tipo de defeito e "pode rodar".
    if (mp[2] === 'dados' && metodo === 'POST') {
      const corpo = await lerCorpo(req);
      const r = relatoDoMotorista(mp[1], texto(corpo.matricula, 20), chaveDoPedido(req));
      const veiculo = (texto(corpo.veiculo, 20) || '').toUpperCase();
      const categoria = texto(corpo.categoria, 40);
      if (categoria && !categoriaIds.has(categoria)) return erro(res, 400, 'Tipo de defeito inválido');
      const podeSeguir = corpo.podeSeguir === true ? 1 : corpo.podeSeguir === false ? 0 : null;
      const atual = definirDados(r.id, { veiculo, categoria, pode_seguir: podeSeguir }, 'motorista');
      return enviarJson(res, 200, situacaoPerguntas(atual));
    }
    if (mp[2] === 'perguntas' && metodo === 'GET') {
      const r = relatoDoMotorista(mp[1], texto(url.searchParams.get('matricula'), 20), chaveDoPedido(req));
      return enviarJson(res, 200, situacaoPerguntas(r));
    }
    if (mp[2] === 'respostas' && metodo === 'POST') {
      const corpo = await lerCorpo(req);
      const r = relatoDoMotorista(mp[1], texto(corpo.matricula, 20), chaveDoPedido(req));
      const resultado = receberRespostas(r, corpo);
      return enviarJson(res, resultado.repetido ? 200 : 201, { ...resultado, ...situacaoPerguntas(db.prepare('SELECT * FROM relatos WHERE id = ?').get(r.id)) });
    }
  }

  if (rota === '/api/painel/login' && metodo === 'POST') {
    if (!PAINEL_PIN) return erro(res, 503, 'Painel desativado: defina a variável PAINEL_PIN ao iniciar o servidor');
    const ip = ipDoPedido(req);
    if (limitePin.bloqueado(ip)) {
      throw falha(429, 'Muitas tentativas com PIN errado. Espere alguns minutos.', { retryAfter: limitePin.esperaSegundos(ip) });
    }
    const { pin } = await lerCorpo(req);
    if (!pinConfere(pin)) {
      limitePin.registrar(ip);
      return erro(res, 401, 'PIN incorreto');
    }
    limitePin.limpar(ip);
    res.setHeader('Set-Cookie', cookiePainel(req, sessoes.criar(), DURACAO_SESSAO / 1000));
    return enviarJson(res, 200, { ok: true });
  }

  if (rota === '/api/painel/logout' && metodo === 'POST') {
    sessoes.encerrar(lerCookies(req).painel);
    res.setHeader('Set-Cookie', cookiePainel(req, '', 0));
    return enviarJson(res, 200, { ok: true });
  }

  if (rota.startsWith('/api/painel/') || rota.startsWith('/midia/')) {
    if (!sessaoValida(req)) return erro(res, 401, 'Entre com o PIN do painel');

    if (rota === '/api/painel/relatos' && metodo === 'GET') {
      const status = url.searchParams.get('status');
      const lista = status && STATUS.includes(status)
        ? db.prepare('SELECT * FROM relatos WHERE status = ? ORDER BY recebido_em DESC LIMIT 500').all(status)
        : db.prepare('SELECT * FROM relatos ORDER BY recebido_em DESC LIMIT 500').all();
      return enviarJson(res, 200, lista.map(relatoParaPainel));
    }

    const m = rota.match(/^\/api\/painel\/relatos\/([0-9a-f-]{36})$/i);
    if (m && metodo === 'PATCH') {
      return enviarJson(res, 200, atualizarRelato(m[1], await lerCorpo(req)));
    }

    // Pede a análise da IA de novo (por exemplo, depois de colocar a chave da API).
    const ma = rota.match(/^\/api\/painel\/relatos\/([0-9a-f-]{36})\/analisar$/i);
    if (ma && metodo === 'POST') {
      if (!db.prepare('SELECT id FROM relatos WHERE id = ?').get(ma[1])) return erro(res, 404, 'Relato não encontrado');
      if (analise.situacao() === 'desligada') return erro(res, 503, 'Análise pela IA desligada: coloque a chave do OpenRouter no iniciar.bat');
      db.prepare('UPDATE relatos SET analise_tentativas = 0 WHERE id = ?').run(ma[1]);
      analise.pedir(ma[1]);
      return enviarJson(res, 202, { ok: true });
    }

    // Lançamento no Auto.Sky: aprovar (põe na fila do robô), confirmar o nº depois da conferência, cancelar.
    const mo = rota.match(/^\/api\/painel\/relatos\/([0-9a-f-]{36})\/autosky(?:\/(confirmar|cancelar))?$/i);
    if (mo && metodo === 'POST') {
      const corpo = await lerCorpo(req);
      if (!mo[2]) return enviarJson(res, 202, autosky.aprovar(mo[1], corpo));
      if (mo[2] === 'confirmar') return enviarJson(res, 200, autosky.confirmar(mo[1], corpo.numero));
      return enviarJson(res, 200, autosky.cancelar(mo[1]));
    }
    if (rota === '/api/painel/autosky/abrir' && metodo === 'POST') return enviarJson(res, 200, await autosky.abrirJanela());

    if (rota === '/api/painel/indicadores' && metodo === 'GET') return enviarJson(res, 200, indicadores());

    if (rota === '/api/painel/relatos.csv' && metodo === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="relatos-${new Date().toISOString().slice(0, 10)}.csv"`,
        'Cache-Control': 'no-store',
      });
      return res.end(exportarCsv());
    }

    if (rota.startsWith('/midia/') && metodo === 'GET') {
      return servirArquivo(res, MEDIA_DIR, decodificarRota(rota.slice('/midia/'.length)), 'private, no-store');
    }

    return erro(res, 404, 'Não encontrado');
  }

  if (metodo !== 'GET' && metodo !== 'HEAD') return erro(res, 405, 'Método não permitido');
  if (rota === '/') return servirArquivo(res, PUBLIC_DIR, 'index.html', 'no-cache');
  if (rota === '/painel') return servirArquivo(res, PUBLIC_DIR, 'painel.html', 'no-cache');
  if (rota.startsWith('/marca/')) return servirArquivo(res, MARCA_DIR, decodificarRota(rota.slice('/marca/'.length)), 'no-cache');
  return servirArquivo(res, PUBLIC_DIR, decodificarRota(rota.slice(1)), 'no-cache');
}

let httpsAtivo = false; // ligado quando o certificado carrega

// Celular que abriu o endereço http é levado para o https, na mesma porta (o computador local continua em http).
function redirecionarParaHttps(req, res) {
  if (!httpsAtivo || req.socket.encrypted || req.method !== 'GET') return false;
  const host = String(req.headers.host || '');
  const semPorta = host.replace(/:\d+$/, '');
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(semPorta) || semPorta.startsWith('127.')) return false;
  res.writeHead(302, { Location: `https://${host}${req.url}` });
  res.end();
  return true;
}

function tratar(req, res) {
  if (redirecionarParaHttps(req, res)) return;
  rotear(req, res).catch((e) => {
    if (!e.status) console.error(e);
    if (res.headersSent) return;
    if (e.retryAfter) res.setHeader('Retry-After', String(e.retryAfter));
    erro(res, e.status || 500, e.status ? e.message : 'Erro interno');
  });
}

// Uma porta só para http e https: o servidor olha o primeiro byte da conexão
// (0x16 = início de uma conexão segura) e entrega ao servidor certo.
// Assim tanto http://IP:3000 quanto https://IP:3000 funcionam.
function carregarCertificado() {
  const { TLS_CERT, TLS_KEY } = process.env;
  if (TLS_CERT && TLS_KEY) {
    return { cert: fs.readFileSync(TLS_CERT), key: fs.readFileSync(TLS_KEY), ips: ipsLocais(), proprio: true, novo: false };
  }
  return { ...obterCertificado(path.join(RAIZ, 'certificado')), proprio: false };
}

function iniciar(porta = PORT) {
  const servidorHttp = http.createServer(tratar);
  let servidorHttps = null;
  let certificado = null;
  if ((process.env.HTTPS || '').toLowerCase() !== 'off') {
    try {
      certificado = carregarCertificado();
      servidorHttps = https.createServer({ cert: certificado.cert, key: certificado.key }, tratar);
      httpsAtivo = true;
    } catch (e) {
      console.log(`Aviso: não foi possível ligar o https (${e.message}). Os celulares ficam sem áudio.`);
    }
  }

  const servidor = net.createServer((socket) => {
    socket.on('error', () => {});
    socket.once('data', (inicio) => {
      socket.pause();
      socket.unshift(inicio);
      const destino = inicio[0] === 0x16 && servidorHttps ? servidorHttps : servidorHttp;
      destino.emit('connection', socket);
      process.nextTick(() => socket.resume());
    });
  });
  servidor.certificado = certificado;
  transcricao.iniciar();
  analise.iniciar();
  autosky.iniciar();
  servidor.on('close', () => {
    transcricao.parar();
    analise.parar();
    autosky.parar();
  });
  return new Promise((resolve, reject) => {
    servidor.once('error', reject);
    servidor.listen(porta, () => resolve(servidor));
  });
}

// Sobe sozinho também quando outro arquivo carrega este (a Hostinger faz assim).
// Os testes carregam o módulo com DISABLE_AUTOSTART=1 e ligam o servidor pela função iniciar().
if (process.env.DISABLE_AUTOSTART !== '1') {
  iniciar().then((s) => {
    const porta = s.address().port;
    console.log(`Painel da oficina (neste computador): http://localhost:${porta}/painel`);
    if (!PAINEL_PIN) console.log('Aviso: PAINEL_PIN não definido; o painel fica desativado.');
    const c = s.certificado;
    if (!c) return;
    console.log('');
    console.log('Celulares no Wi-Fi da garagem (https, com áudio):');
    for (const ip of c.ips) console.log(`    https://${ip}:${porta}`);
    if (!c.ips.length) console.log('    (nenhuma rede encontrada: conecte o computador ao Wi-Fi ou à rede da garagem)');
    if (!c.proprio) {
      console.log(c.novo ? 'Certificado novo gerado para estes endereços.' : 'Usando o certificado já gerado.');
      console.log('No celular, na primeira vez, aceite o alerta de segurança: Avançado > Continuar.');
    }
  }).catch((e) => {
    console.log(e.code === 'EADDRINUSE'
      ? `[ERRO] A porta ${PORT} já está em uso. Feche a outra janela do servidor e tente de novo.`
      : `[ERRO] ${e.message}`);
    process.exitCode = 1;
  });
}

module.exports = { iniciar };
