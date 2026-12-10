'use strict';
// Banco de dados do app, em dois sabores com a mesma interface assíncrona:
// - SQLite embutido no Node (padrão): o computador da garagem não precisa instalar nada;
// - MySQL (ou MariaDB): quando há MYSQL_URL ou MYSQL_HOST/MYSQL_DATABASE, por exemplo no deploy da Hostinger.
// Uso: db.prepare(sql).get(...) / .all(...) / .run(...), sempre com await. O SQL é o mesmo nos dois;
// a coluna `local` vai entre crases porque é palavra reservada no MySQL.

const path = require('node:path');

// Esquema: [nome, tipo no SQLite, tipo no MySQL]. Datas ficam como texto ISO nos dois.
const CURTO = 'VARCHAR(255)';
const DATA = 'VARCHAR(40)';
const TABELAS = {
  relatos: [
    ['id', 'TEXT PRIMARY KEY', 'VARCHAR(36) NOT NULL PRIMARY KEY'],
    ['matricula', 'TEXT NOT NULL', `${CURTO} NOT NULL`],
    ['motorista', 'TEXT', CURTO],
    ['veiculo', 'TEXT NOT NULL', `${CURTO} NOT NULL`],
    ['km', 'INTEGER', 'INT'],
    ['local', 'TEXT', CURTO],
    ['categoria', 'TEXT NOT NULL', `${CURTO} NOT NULL`],
    ['pode_seguir', 'INTEGER', 'INT'],
    ['descricao', 'TEXT', 'TEXT'],
    ['audio', 'TEXT', CURTO],
    ['foto', 'TEXT', CURTO],
    ['sugestao_simples', 'INTEGER NOT NULL DEFAULT 0', 'INT NOT NULL DEFAULT 0'],
    ['completo', 'INTEGER NOT NULL DEFAULT 0', 'INT NOT NULL DEFAULT 0'],
    ['status', "TEXT NOT NULL DEFAULT 'novo'", "VARCHAR(20) NOT NULL DEFAULT 'novo'"],
    ['numero_os', 'TEXT', CURTO],
    ['observacao', 'TEXT', 'TEXT'],
    ['criado_em', 'TEXT NOT NULL', `${DATA} NOT NULL`],
    ['recebido_em', 'TEXT NOT NULL', `${DATA} NOT NULL`],
    ['os_aberta_em', 'TEXT', DATA],
    ['atualizado_em', 'TEXT NOT NULL', `${DATA} NOT NULL`],
    // Transcrição do áudio.
    ['transcricao', 'TEXT', 'TEXT'],
    ['transcricao_status', 'TEXT', 'VARCHAR(20)'],
    // Análise pela IA: resultado (JSON), situação (pendente | perguntas | completa | erro) e tentativas.
    ['analise', 'TEXT', 'MEDIUMTEXT'],
    ['analise_status', 'TEXT', 'VARCHAR(20)'],
    ['analise_em', 'TEXT', DATA],
    ['analise_erro', 'TEXT', 'TEXT'],
    ['analise_tentativas', 'INTEGER NOT NULL DEFAULT 0', 'INT NOT NULL DEFAULT 0'],
    // Campos que a IA preencheu a partir do relato (JSON: veiculo, categoria, pode_seguir).
    ['preenchido_ia', 'TEXT', 'TEXT'],
    // Hash da chave do celular que enviou o relato (relatos antigos não têm).
    ['chave_hash', 'TEXT', 'VARCHAR(64)'],
    // Lançamento da OS no Auto.Sky pelo robô.
    ['os_lancamento', 'TEXT', 'MEDIUMTEXT'],
    ['os_lancamento_status', 'TEXT', 'VARCHAR(20)'],
    ['os_lancamento_erro', 'TEXT', 'TEXT'],
    ['os_lancamento_prints', 'TEXT', 'TEXT'],
    ['os_lancamento_numero', 'TEXT', CURTO],
    ['os_aprovado_em', 'TEXT', DATA],
    ['os_lancado_em', 'TEXT', DATA],
  ],
  // Rodadas de perguntas da IA ao motorista e as respostas dele (texto e/ou áudio).
  rodadas: [
    ['id', 'INTEGER PRIMARY KEY AUTOINCREMENT', 'INT NOT NULL AUTO_INCREMENT PRIMARY KEY'],
    ['relato_id', 'TEXT NOT NULL', 'VARCHAR(36) NOT NULL'],
    ['numero', 'INTEGER NOT NULL', 'INT NOT NULL'],
    ['perguntas', 'TEXT NOT NULL', 'TEXT NOT NULL'],
    ['criado_em', 'TEXT NOT NULL', `${DATA} NOT NULL`],
    ['respostas', 'TEXT', 'TEXT'],
    ['audio', 'TEXT', CURTO],
    ['transcricao', 'TEXT', 'TEXT'],
    ['transcricao_status', 'TEXT', 'VARCHAR(20)'],
    ['respondido_em', 'TEXT', DATA],
  ],
  respostas_audio: [
    ['id', 'INTEGER PRIMARY KEY AUTOINCREMENT', 'INT NOT NULL AUTO_INCREMENT PRIMARY KEY'],
    ['rodada_id', 'INTEGER NOT NULL', 'INT NOT NULL'],
    ['indice', 'INTEGER NOT NULL', 'INT NOT NULL'],
    ['audio', 'TEXT NOT NULL', `${CURTO} NOT NULL`],
    ['transcricao', 'TEXT', 'TEXT'],
    ['transcricao_status', 'TEXT', 'VARCHAR(20)'],
  ],
};
const UNICOS = { rodadas: ['relato_id', 'numero'], respostas_audio: ['rodada_id', 'indice'] };
const INDICES = { relatos: { idx_relatos_matricula: 'matricula', idx_relatos_recebido: 'recebido_em' } };

const nomeColuna = (nome) => `\`${nome}\``;
const semIndefinidos = (params) => params.map((p) => (p === undefined ? null : p));

// Coluna nova num banco que já existe: sem PRIMARY KEY nem AUTOINCREMENT, que só cabem na criação.
const tipoAoAcrescentar = (tipo) => tipo.replace(/\s*(PRIMARY KEY|AUTOINCREMENT|AUTO_INCREMENT)/g, '');

/** Lê do ambiente qual banco usar. Com MYSQL_URL ou MYSQL_HOST, MySQL; senão, o SQLite em dataDir/relatos.db. */
function configDoAmbiente(env, dataDir) {
  const criarBanco = env.MYSQL_CRIAR_BANCO === '1'; // só nos testes: o usuário do deploy normalmente não cria bancos
  if (env.MYSQL_URL) return { mysql: { uri: env.MYSQL_URL }, criarBanco };
  if (env.MYSQL_HOST) {
    if (!env.MYSQL_DATABASE) throw new Error('Defina MYSQL_DATABASE junto com MYSQL_HOST');
    return {
      mysql: { host: env.MYSQL_HOST, port: Number(env.MYSQL_PORT || 3306), user: env.MYSQL_USER, password: env.MYSQL_PASSWORD, database: env.MYSQL_DATABASE },
      criarBanco,
    };
  }
  return { arquivo: path.join(dataDir, 'relatos.db') };
}

function abrirSqlite(arquivo) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(arquivo);
  for (const [tabela, colunas] of Object.entries(TABELAS)) {
    const unico = UNICOS[tabela] ? `, UNIQUE (${UNICOS[tabela].join(', ')})` : '';
    db.exec(`CREATE TABLE IF NOT EXISTS ${tabela} (${colunas.map(([n, t]) => `${nomeColuna(n)} ${t}`).join(', ')}${unico})`);
    // Bancos criados por versões antigas do app: acrescenta as colunas que faltam.
    const existentes = new Set(db.prepare(`PRAGMA table_info(${tabela})`).all().map((c) => c.name));
    for (const [n, t] of colunas) if (!existentes.has(n)) db.exec(`ALTER TABLE ${tabela} ADD COLUMN ${nomeColuna(n)} ${tipoAoAcrescentar(t)}`);
    for (const [indice, coluna] of Object.entries(INDICES[tabela] || {})) db.exec(`CREATE INDEX IF NOT EXISTS ${indice} ON ${tabela} (${coluna})`);
  }
  return {
    tipo: 'sqlite',
    async get(sql, params) { return db.prepare(sql).get(...params); },
    async all(sql, params) { return db.prepare(sql).all(...params); },
    async run(sql, params) {
      const r = db.prepare(sql).run(...params);
      return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
    },
    async fechar() { db.close(); },
  };
}

async function abrirMysql({ mysql: opcoes, criarBanco }) {
  const mysql = require('mysql2/promise'); // só carrega quando o MySQL é usado
  const conexao = { ...opcoes, charset: 'utf8mb4', supportBigNumbers: true, bigNumberStrings: false, dateStrings: true };
  if (criarBanco) {
    const url = opcoes.uri ? new URL(opcoes.uri) : null;
    const nome = url ? decodeURIComponent(url.pathname.slice(1)) : opcoes.database;
    const semBanco = url ? (url.pathname = '/', { uri: url.toString() }) : { ...opcoes, database: undefined };
    const admin = await mysql.createConnection({ ...semBanco, charset: 'utf8mb4' });
    await admin.query(`CREATE DATABASE IF NOT EXISTS ${nomeColuna(nome)} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await admin.end();
  }
  const pool = mysql.createPool({ ...conexao, connectionLimit: 5, waitForConnections: true });
  for (const [tabela, colunas] of Object.entries(TABELAS)) {
    const unico = UNICOS[tabela] ? `, UNIQUE KEY uk_${tabela} (${UNICOS[tabela].join(', ')})` : '';
    const indices = Object.entries(INDICES[tabela] || {}).map(([i, c]) => `, KEY ${i} (${c})`).join('');
    await pool.query(`CREATE TABLE IF NOT EXISTS ${tabela} (${colunas.map(([n, , t]) => `${nomeColuna(n)} ${t}`).join(', ')}${unico}${indices})
      ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    // Versões futuras do app podem acrescentar colunas: cria as que faltam.
    const [existentes] = await pool.query(
      'SELECT COLUMN_NAME AS nome FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', [tabela]);
    const nomes = new Set(existentes.map((c) => c.nome));
    for (const [n, , t] of colunas) if (!nomes.has(n)) await pool.query(`ALTER TABLE ${tabela} ADD COLUMN ${nomeColuna(n)} ${tipoAoAcrescentar(t)}`);
  }
  return {
    tipo: 'mysql',
    async get(sql, params) { return (await pool.query(sql, params))[0][0]; },
    async all(sql, params) { return (await pool.query(sql, params))[0]; },
    async run(sql, params) {
      const [r] = await pool.query(sql, params);
      return { changes: r.affectedRows, lastInsertRowid: r.insertId };
    },
    async fechar() { await pool.end(); },
  };
}

/** Cria o banco (ainda fechado). Os módulos guardam o objeto e só consultam depois do abrir(), feito no iniciar() do servidor. */
function criarBanco() {
  let atual = null;
  const banco = {
    tipo: null,
    async abrir(config) {
      if (atual) await atual.fechar();
      atual = config.mysql ? await abrirMysql(config) : abrirSqlite(config.arquivo);
      banco.tipo = atual.tipo;
      return banco;
    },
    prepare(sql) {
      const conexao = () => {
        if (!atual) throw new Error('O banco ainda não foi aberto (chame iniciar() do servidor)');
        return atual;
      };
      return {
        get: (...params) => conexao().get(sql, semIndefinidos(params)),
        all: (...params) => conexao().all(sql, semIndefinidos(params)),
        run: (...params) => conexao().run(sql, semIndefinidos(params)),
      };
    },
    async fechar() {
      if (!atual) return;
      const c = atual;
      atual = null;
      await c.fechar();
    },
  };
  return banco;
}

module.exports = { criarBanco, configDoAmbiente, TABELAS };
