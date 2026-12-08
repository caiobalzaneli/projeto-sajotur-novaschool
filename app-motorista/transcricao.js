'use strict';
// Fila de transcrição: manda cada áudio novo para o transcrever.py (Whisper local), um por vez.
// Se o Python ou o faster-whisper não estiverem instalados, o servidor segue funcionando sem transcrição.

const { spawn } = require('node:child_process');
const path = require('node:path');
const readline = require('node:readline');

function criarTranscricao({ db, mediaDir, recalcularCompleto }) {
  const desligada = (process.env.TRANSCRICAO || '').toLowerCase() === 'off';
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const script = process.env.TRANSCRITOR_SCRIPT || path.join(__dirname, 'transcrever.py');

  const fila = [];
  let processo = null;
  let pronto = false;
  let ocupado = null; // id em transcrição
  let situacao = desligada ? 'desligada' : 'iniciando';

  const marcar = db.prepare('UPDATE relatos SET transcricao_status = ?, transcricao = ? WHERE id = ?');
  const buscar = db.prepare('SELECT id, audio FROM relatos WHERE id = ?');

  function log(msg) {
    console.log(`[transcrição] ${msg}`);
  }

  function proximo() {
    if (!pronto || ocupado || !fila.length) return;
    const id = fila.shift();
    const r = buscar.get(id);
    if (!r || !r.audio) return proximo();
    ocupado = id;
    processo.stdin.write(JSON.stringify({ id, arquivo: path.join(mediaDir, r.audio) }) + '\n');
  }

  function iniciar() {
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
      situacao = 'indisponivel';
      log(`não foi possível iniciar o Python (${python}): ${e.message}. Os áudios ficam guardados e serão transcritos quando a transcrição for instalada.`);
    });
    processo.on('exit', (codigo) => {
      if (situacao === 'indisponivel') return;
      situacao = 'indisponivel';
      pronto = false;
      if (ocupado) fila.unshift(ocupado); // tenta de novo no próximo início
      ocupado = null;
      log(`o processo de transcrição parou (código ${codigo}). ${erros.join('').trim().split('\n').slice(-3).join(' ')}`);
    });
    processo.stdin.on('error', () => {}); // processo encerrado no meio de uma escrita

    readline.createInterface({ input: processo.stdout }).on('line', (linha) => {
      let msg;
      try { msg = JSON.parse(linha); } catch { return; }
      if (msg.falha) {
        situacao = 'indisponivel';
        return log(`indisponível: ${msg.falha}`);
      }
      if (msg.pronto) {
        pronto = true;
        situacao = 'ativa';
        log(`ativa (modelo ${msg.modelo}). ${fila.length} áudio(s) na fila.`);
        return proximo();
      }
      if (msg.id && msg.id === ocupado) {
        if (msg.erro) {
          marcar.run('erro', null, msg.id);
          log(`erro no relato ${msg.id}: ${msg.erro}`);
        } else {
          marcar.run('ok', msg.texto || '', msg.id);
          recalcularCompleto(msg.id);
        }
        ocupado = null;
        proximo();
      }
    });

    // Áudios que chegaram enquanto a transcrição estava desligada ou indisponível,
    // e os que deram erro antes (por exemplo, por uma versão incompatível já corrigida): tenta de novo.
    for (const { id } of db.prepare(
      "SELECT id FROM relatos WHERE audio IS NOT NULL AND (transcricao_status IS NULL OR transcricao_status IN ('pendente', 'erro')) ORDER BY recebido_em"
    ).all()) {
      marcar.run('pendente', null, id);
      fila.push(id);
    }
  }

  return {
    iniciar,
    enfileirar(id) {
      marcar.run('pendente', null, id);
      fila.push(id);
      proximo();
    },
    situacao: () => situacao,
    parar() {
      if (processo && processo.exitCode === null) {
        situacao = 'indisponivel';
        processo.kill();
      }
    },
  };
}

module.exports = { criarTranscricao };
