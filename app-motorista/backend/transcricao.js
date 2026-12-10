'use strict';
// Fila de transcrição: manda cada áudio novo para o transcrever.py (Whisper local), um por vez.
// Transcreve o áudio do relato e o áudio das respostas do motorista às perguntas da oficina.
// Se o Python ou o faster-whisper não estiverem instalados, o servidor segue funcionando sem transcrição.

const { spawn } = require('node:child_process');
const path = require('node:path');
const readline = require('node:readline');

// Cada tipo de áudio fica numa tabela: o relato em "relatos", a resposta de cada pergunta em "respostas_audio"
// e, em relatos antigos, um áudio único para a rodada inteira em "rodadas".
const TABELAS = { relato: 'relatos', resposta: 'rodadas', resposta_pergunta: 'respostas_audio' };

function criarTranscricao({ db, mediaDir, aoTranscrever = () => {}, aoMudarSituacao = () => {} }) {
  const desligada = (process.env.TRANSCRICAO || '').toLowerCase() === 'off';
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const script = process.env.TRANSCRITOR_SCRIPT || path.join(__dirname, 'transcrever.py');

  const fila = []; // chaves "relato:<id>" ou "resposta:<id>"
  let processo = null;
  let pronto = false;
  let ocupado = null; // chave em transcrição
  let situacao = desligada ? 'desligada' : 'iniciando';

  const sql = Object.fromEntries(Object.entries(TABELAS).map(([tipo, tabela]) => [tipo, {
    marcar: db.prepare(`UPDATE ${tabela} SET transcricao_status = ?, transcricao = ? WHERE id = ?`),
    buscar: db.prepare(`SELECT id, audio FROM ${tabela} WHERE id = ?`),
  }]));

  function separar(chave) {
    const i = chave.indexOf(':');
    const tipo = chave.slice(0, i);
    const bruto = chave.slice(i + 1);
    return { tipo, id: tipo === 'relato' ? bruto : Number(bruto) };
  }

  function log(msg) {
    console.log(`[transcrição] ${msg}`);
  }

  function mudar(nova) {
    if (situacao === nova) return;
    situacao = nova;
    aoMudarSituacao(nova);
  }

  // Manda o próximo áudio da fila. A chave é reservada antes de consultar o banco, para não mandar dois de uma vez.
  async function proximo() {
    if (!pronto || ocupado || !fila.length) return;
    const chave = fila.shift();
    ocupado = chave;
    const { tipo, id } = separar(chave);
    const r = sql[tipo] ? await sql[tipo].buscar.get(id) : null;
    if (!r || !r.audio) {
      ocupado = null;
      return proximo();
    }
    processo.stdin.write(JSON.stringify({ id: chave, arquivo: path.join(mediaDir, r.audio) }) + '\n');
  }

  const seguir = () => proximo().catch((e) => log(`erro ao buscar o próximo áudio: ${e.message}`));

  async function iniciar() {
    if (desligada) return log('desligada (TRANSCRICAO=off). Os áudios ficam guardados sem texto.');
    processo = spawn(python, [script], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1' },
      windowsHide: true,
    });
    const erros = [];
    processo.stderr.on('data', (d) => {
      erros.push(String(d));
      if (erros.length > 20) erros.shift();
    });
    processo.on('error', (e) => {
      mudar('indisponivel');
      log(`não foi possível iniciar o Python (${python}): ${e.message}. Os áudios ficam guardados e serão transcritos quando a transcrição for instalada.`);
    });
    processo.on('exit', (codigo) => {
      if (situacao === 'indisponivel') return;
      pronto = false;
      if (ocupado) fila.unshift(ocupado); // tenta de novo no próximo início
      ocupado = null;
      mudar('indisponivel');
      log(`o processo de transcrição parou (código ${codigo}). ${erros.join('').trim().split('\n').slice(-3).join(' ')}`);
    });
    processo.stdin.on('error', () => {}); // processo encerrado no meio de uma escrita

    readline.createInterface({ input: processo.stdout }).on('line', (linha) => {
      tratarLinha(linha).catch((e) => log(`erro ao gravar a transcrição: ${e.message}`));
    });

    // Áudios que chegaram enquanto a transcrição estava desligada ou indisponível,
    // e os que deram erro antes (por exemplo, por uma versão incompatível já corrigida): tenta de novo.
    for (const [tipo, tabela] of Object.entries(TABELAS)) {
      const pendentes = await db.prepare(
        `SELECT id FROM ${tabela} WHERE audio IS NOT NULL AND (transcricao_status IS NULL OR transcricao_status IN ('pendente', 'erro'))`
      ).all();
      for (const { id } of pendentes) {
        await sql[tipo].marcar.run('pendente', null, id);
        fila.push(`${tipo}:${id}`);
      }
    }
    seguir();
  }

  async function tratarLinha(linha) {
    let msg;
    try { msg = JSON.parse(linha); } catch { return; }
    if (msg.falha) {
      log(`indisponível: ${msg.falha}`);
      return mudar('indisponivel');
    }
    if (msg.pronto) {
      pronto = true;
      log(`ativa (modelo ${msg.modelo}). ${fila.length} áudio(s) na fila.`);
      mudar('ativa');
      return seguir();
    }
    if (msg.id && msg.id === ocupado) {
      const { tipo, id } = separar(msg.id);
      if (msg.erro) {
        await sql[tipo].marcar.run('erro', null, id);
        log(`erro no áudio ${msg.id}: ${msg.erro}`);
      } else {
        await sql[tipo].marcar.run('ok', msg.texto || '', id);
      }
      ocupado = null;
      try {
        await aoTranscrever(tipo, id, msg.erro ? { erro: msg.erro } : { texto: msg.texto || '' });
      } catch (e) {
        log(`erro ao tratar a transcrição de ${msg.id}: ${e.message}`);
      }
      seguir();
    }
  }

  return {
    iniciar,
    async enfileirar(id, tipo = 'relato') {
      await sql[tipo].marcar.run('pendente', null, id);
      fila.push(`${tipo}:${id}`);
      seguir();
    },
    situacao: () => situacao,
    // Ainda vale esperar pelo texto do áudio? (ativa ou carregando o modelo)
    vaiTranscrever: () => situacao === 'ativa' || situacao === 'iniciando',
    parar() {
      if (processo && processo.exitCode === null) {
        situacao = 'indisponivel';
        processo.kill();
      }
    },
  };
}

module.exports = { criarTranscricao };
