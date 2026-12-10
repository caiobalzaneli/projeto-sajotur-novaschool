'use strict';
// Quando TESTE_MYSQL_URL existe (ex.: mysql://usuario:senha@127.0.0.1:3306), o servidor dos testes usa o MySQL:
// cada arquivo de teste ganha um banco novo, apagado no fim. Sem a variável, os testes usam o SQLite.
const crypto = require('node:crypto');

const base = process.env.TESTE_MYSQL_URL;
let nomeBanco = null;

if (base) {
  nomeBanco = `relato_teste_${crypto.randomBytes(6).toString('hex')}`;
  process.env.MYSQL_URL = `${base.replace(/\/+$/, '')}/${nomeBanco}`;
  process.env.MYSQL_CRIAR_BANCO = '1';
  // Apaga só quando o processo do teste vai terminar: depois do servidor e do navegador fecharem.
  process.once('beforeExit', async () => {
    const mysql = require('mysql2/promise');
    const conexao = await mysql.createConnection(base);
    await conexao.query(`DROP DATABASE IF EXISTS \`${nomeBanco}\``);
    await conexao.end();
  });
}

module.exports = { usaMysql: Boolean(base), nomeBanco };
