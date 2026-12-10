'use strict';
// Adaptador do banco: o mesmo código fala com o SQLite (computador da garagem) e com o MySQL (deploy).
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { usaMysql } = require('./banco-teste');
const { criarBanco, configDoAmbiente } = require('../../backend/banco');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'banco-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const tipos = [['sqlite', { arquivo: path.join(dir, 'relatos.db') }]];
if (usaMysql) tipos.push(['mysql', configDoAmbiente(process.env, dir)]);

for (const [tipo, config] of tipos) {
  test(`${tipo}: cria o esquema, grava, lê e devolve o id e as linhas alteradas`, async () => {
    const db = criarBanco();
    assert.throws(() => db.prepare('SELECT 1').get(), /ainda não foi aberto/);
    await db.abrir(config);
    assert.equal(db.tipo, tipo);
    await db.abrir(config); // abrir de novo não recria nem duplica

    const agora = new Date().toISOString();
    const inserir = db.prepare(`INSERT INTO relatos (id, matricula, veiculo, categoria, \`local\`, descricao, criado_em, recebido_em, atualizado_em)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    await inserir.run('a1', '10', '134', 'pneu', 'Garagem', 'Pneu 🚌 com acento: ção', agora, agora, agora);
    await inserir.run('a2', '10', '', '', undefined, null, agora, agora, agora);

    const r = await db.prepare('SELECT * FROM relatos WHERE id = ?').get('a1');
    assert.equal(r.local, 'Garagem');
    assert.equal(r.descricao, 'Pneu 🚌 com acento: ção');
    assert.equal(r.status, 'novo');
    assert.equal(r.analise_tentativas, 0);
    assert.equal(r.chave_hash, null);
    assert.equal(r.os_lancamento_status, null);
    assert.equal(await db.prepare('SELECT * FROM relatos WHERE id = ?').get('nada'), undefined);
    assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM relatos WHERE matricula = ?').get('10')).n, 2);
    assert.deepEqual((await db.prepare('SELECT id FROM relatos ORDER BY id').all()).map((x) => x.id), ['a1', 'a2']);

    const mudou = await db.prepare('UPDATE relatos SET status = ? WHERE matricula = ?').run('em_analise', '10');
    assert.equal(mudou.changes, 2);
    const rodada = await db.prepare('INSERT INTO rodadas (relato_id, numero, perguntas, criado_em) VALUES (?, ?, ?, ?)').run('a1', 1, '[]', agora);
    assert.equal(rodada.lastInsertRowid, 1);
    await assert.rejects(db.prepare('INSERT INTO rodadas (relato_id, numero, perguntas, criado_em) VALUES (?, ?, ?, ?)').run('a1', 1, '[]', agora));
    const audio = await db.prepare('INSERT INTO respostas_audio (rodada_id, indice, audio) VALUES (?, ?, ?)').run(rodada.lastInsertRowid, 0, 'x.webm');
    assert.equal(audio.lastInsertRowid, 1);
    await db.fechar();
    await db.fechar(); // fechar duas vezes não dá erro
  });
}

test('sqlite: banco antigo, sem as colunas novas, ganha as colunas ao abrir', async () => {
  const { DatabaseSync } = require('node:sqlite');
  const arquivo = path.join(dir, 'antigo.db');
  const antigo = new DatabaseSync(arquivo);
  antigo.exec(`CREATE TABLE relatos (id TEXT PRIMARY KEY, matricula TEXT NOT NULL, veiculo TEXT NOT NULL, categoria TEXT NOT NULL,
    criado_em TEXT NOT NULL, recebido_em TEXT NOT NULL, atualizado_em TEXT NOT NULL)`);
  antigo.prepare("INSERT INTO relatos VALUES ('v1', '1', '2', 'pneu', 'x', 'x', 'x')").run();
  antigo.close();
  const db = criarBanco();
  await db.abrir({ arquivo });
  const r = await db.prepare('SELECT * FROM relatos WHERE id = ?').get('v1');
  assert.equal(r.chave_hash, null);
  assert.equal(r.analise_tentativas, 0);
  assert.equal(r.os_lancamento_status, null);
  await db.fechar();
});

test('configuração pelo ambiente: MySQL por URL ou por variáveis separadas; sem elas, SQLite em DATA_DIR', () => {
  assert.deepEqual(configDoAmbiente({}, '/dados'), { arquivo: path.join('/dados', 'relatos.db') });
  assert.deepEqual(configDoAmbiente({ MYSQL_URL: 'mysql://u:s@h:3307/b' }, '/dados'), { mysql: { uri: 'mysql://u:s@h:3307/b' }, criarBanco: false });
  assert.deepEqual(configDoAmbiente({ MYSQL_HOST: 'h', MYSQL_USER: 'u', MYSQL_PASSWORD: 's', MYSQL_DATABASE: 'b', MYSQL_CRIAR_BANCO: '1' }, '/d'), {
    mysql: { host: 'h', port: 3306, user: 'u', password: 's', database: 'b' }, criarBanco: true,
  });
  assert.equal(configDoAmbiente({ MYSQL_HOST: 'h', MYSQL_DATABASE: 'b', MYSQL_PORT: '3310' }, '/d').mysql.port, 3310);
  assert.throws(() => configDoAmbiente({ MYSQL_HOST: 'h' }, '/d'), /MYSQL_DATABASE/);
});
