'use strict';
// Peças de segurança do servidor: sessões do painel, limite de tentativas, chave do aparelho e origem.
// Ficam aqui, sem rede e com relógio injetável, para serem testadas direto.

const crypto = require('node:crypto');

/** Sessões do painel por token aleatório. Vencidas saem do mapa; acima do teto, sai a mais antiga. */
function criarSessoes({ duracao, agora = Date.now, maximo = 1000 }) {
  const mapa = new Map(); // token -> expira em (ms), em ordem de criação

  function limparVencidas() {
    const t = agora();
    for (const [token, expira] of mapa) if (expira <= t) mapa.delete(token);
  }

  return {
    criar() {
      limparVencidas();
      while (mapa.size >= maximo) mapa.delete(mapa.keys().next().value);
      const token = crypto.randomBytes(32).toString('hex');
      mapa.set(token, agora() + duracao);
      return token;
    },
    valida(token) {
      if (!token) return false;
      const expira = mapa.get(token);
      if (!expira) return false;
      if (expira <= agora()) {
        mapa.delete(token);
        return false;
      }
      return true;
    },
    encerrar(token) { mapa.delete(token); },
    tamanho() { return mapa.size; },
  };
}

/** Conta eventos por chave (ex.: IP) numa janela fixa. Ao passar do limite, bloqueia até a janela acabar. */
function criarLimitador({ limite, janela, agora = Date.now }) {
  const contas = new Map(); // chave -> { n, fim }

  function atual(chave) {
    const c = contas.get(chave);
    if (c && c.fim <= agora()) {
      contas.delete(chave);
      return null;
    }
    return c || null;
  }

  return {
    registrar(chave) {
      const t = agora();
      for (const [k, c] of contas) if (c.fim <= t) contas.delete(k);
      const c = contas.get(chave) || { n: 0, fim: t + janela };
      c.n += 1;
      contas.set(chave, c);
    },
    bloqueado(chave) {
      const c = atual(chave);
      return Boolean(c && c.n >= limite);
    },
    esperaSegundos(chave) {
      const c = atual(chave);
      return c ? Math.max(1, Math.ceil((c.fim - agora()) / 1000)) : 0;
    },
    limpar(chave) { contas.delete(chave); },
    tamanho() { return contas.size; },
  };
}

// Chave do aparelho do motorista: 32 bytes aleatórios em hexadecimal, gerados no celular.
// O servidor guarda só o hash; quem não tem a chave não vê nem altera o relato, mesmo sabendo a matrícula.
const FORMATO_CHAVE = /^[0-9a-f]{32,128}$/i;

function hashChave(chave) {
  if (typeof chave !== 'string' || !FORMATO_CHAVE.test(chave)) return null;
  return crypto.createHash('sha256').update(chave.toLowerCase()).digest('hex');
}

function chaveConfere(chave, hashGuardado) {
  const h = hashChave(chave);
  if (!h || typeof hashGuardado !== 'string' || hashGuardado.length !== h.length) return false;
  return crypto.timingSafeEqual(Buffer.from(h), Buffer.from(hashGuardado));
}

/** Escrita só do próprio app: sem cabeçalho Origin (pedidos do mesmo site em GET, ferramentas) ou com o mesmo host. */
function origemConfere(req) {
  const origem = req.headers.origin;
  if (origem === undefined) return true;
  try {
    return new URL(origem).host === String(req.headers.host || '');
  } catch {
    return false;
  }
}

function decodificar(texto) {
  try {
    return decodeURIComponent(texto);
  } catch {
    return null;
  }
}

module.exports = { criarSessoes, criarLimitador, hashChave, chaveConfere, origemConfere, decodificar };
