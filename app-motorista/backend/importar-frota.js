'use strict';
// Importa a "Relação de Veículos Cadastrados" exportada do Auto.Sky (CSV) para config/frota.json.
// Guarda só o prefixo e o tipo de cada veículo (sem placa, chassi ou Renavam).
// O arquivo gerado fica fora do Git. Uso:  node importar-frota.js caminho\do\frota.CSV

const fs = require('node:fs');
const path = require('node:path');

function lerCsv(texto) {
  const linhas = [];
  let linha = [];
  let campo = '';
  let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (aspas) {
      if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (ch === '"') aspas = false;
      else campo += ch;
    } else if (ch === '"') aspas = true;
    else if (ch === ',' || ch === ';') { linha.push(campo); campo = ''; }
    else if (ch === '\n') { linha.push(campo); linhas.push(linha); linha = []; campo = ''; }
    else if (ch !== '\r') campo += ch;
  }
  if (campo || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}

function decodificar(bytes) {
  const utf8 = bytes.toString('utf8');
  return utf8.includes('�') ? bytes.toString('latin1') : utf8; // o Auto.Sky exporta em Latin-1
}

// Cada veículo é uma linha com: prefixo (primeira célula preenchida), placa, UF e tipo, nessa ordem.
// As colunas mudam um pouco de página para página, então a leitura segue essa ordem e não posições fixas.
function extrairVeiculos(linhas) {
  const PLACA = /^[A-Z]{3}\d[A-Z0-9]\d{2}$/;
  const veiculos = new Map();
  for (const bruta of linhas) {
    const c = bruta.map((x) => x.trim());
    const preenchidas = c.filter(Boolean);
    if (preenchidas.length < 4 || !/^\d{1,5}$/.test(preenchidas[0])) continue;
    const iPlaca = c.findIndex((x) => PLACA.test(x));
    if (iPlaca < 0) continue;
    const iUf = c.findIndex((x, i) => i > iPlaca && /^[A-Z]{2}$/.test(x));
    if (iUf < 0) continue;
    const tipo = c.slice(iUf + 1).find(Boolean) || '';
    veiculos.set(preenchidas[0], { prefixo: preenchidas[0], tipo });
  }
  return [...veiculos.values()].sort((a, b) => a.prefixo.padStart(5, '0').localeCompare(b.prefixo.padStart(5, '0')));
}

if (require.main === module) {
  const origem = process.argv[2];
  if (!origem) {
    console.log('Uso: node importar-frota.js caminho\\do\\frota.CSV');
    process.exit(1);
  }
  const veiculos = extrairVeiculos(lerCsv(decodificar(fs.readFileSync(origem))));
  if (!veiculos.length) {
    console.log('Nenhum veículo encontrado. Confira se o arquivo é a "Relação de Veículos Cadastrados" do Auto.Sky.');
    process.exit(1);
  }
  const destino = process.env.FROTA_DESTINO || path.join(__dirname, '..', 'config', 'frota.json'); // FROTA_DESTINO: usado nos testes
  fs.writeFileSync(destino, JSON.stringify(veiculos, null, 1) + '\n');
  const porTipo = {};
  for (const v of veiculos) porTipo[v.tipo || '(sem tipo)'] = (porTipo[v.tipo || '(sem tipo)'] || 0) + 1;
  console.log(`${veiculos.length} veículos salvos em config/frota.json:`);
  for (const [t, n] of Object.entries(porTipo).sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(4)}  ${t}`);
  console.log('Reinicie o servidor para usar a nova lista.');
}

module.exports = { lerCsv, extrairVeiculos, decodificar };
