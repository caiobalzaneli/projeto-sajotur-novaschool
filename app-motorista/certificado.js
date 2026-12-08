'use strict';
// Gera um certificado autoassinado para o https na rede da garagem, sem programas externos.
// Os celulares mostram um alerta ("conexão não particular") que é preciso aceitar uma vez por aparelho;
// depois disso o navegador libera o microfone.
// O certificado é refeito quando os IPs do computador mudam ou quando está perto de vencer.

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// ---------- DER (ASN.1) mínimo ----------
function tamanho(n) {
  if (n < 0x80) return Buffer.from([n]);
  const bytes = [];
  for (let v = n; v > 0; v >>= 8) bytes.unshift(v & 0xff);
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}
const tlv = (tag, conteudo) => Buffer.concat([Buffer.from([tag]), tamanho(conteudo.length), conteudo]);
const seq = (...itens) => tlv(0x30, Buffer.concat(itens));
const conjunto = (...itens) => tlv(0x31, Buffer.concat(itens));
const explicito = (n, conteudo) => tlv(0xa0 + n, conteudo);
const nulo = () => Buffer.from([0x05, 0x00]);
const textoUtf8 = (t) => tlv(0x0c, Buffer.from(t, 'utf8'));
const octetos = (b) => tlv(0x04, b);
const bits = (b) => tlv(0x03, Buffer.concat([Buffer.from([0]), b]));
const booleano = (v) => tlv(0x01, Buffer.from([v ? 0xff : 0]));

function inteiro(buf) {
  let b = buf;
  while (b.length > 1 && b[0] === 0 && !(b[1] & 0x80)) b = b.subarray(1);
  if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]);
  return tlv(0x02, b);
}

function oid(texto) {
  const partes = texto.split('.').map(Number);
  const bytes = [40 * partes[0] + partes[1]];
  for (const p of partes.slice(2)) {
    const grupo = [p & 0x7f];
    for (let v = p >> 7; v > 0; v >>= 7) grupo.unshift((v & 0x7f) | 0x80);
    bytes.push(...grupo);
  }
  return tlv(0x06, Buffer.from(bytes));
}

function horaUtc(data) {
  const d = (n) => String(n).padStart(2, '0');
  const t = `${d(data.getUTCFullYear() % 100)}${d(data.getUTCMonth() + 1)}${d(data.getUTCDate())}` +
    `${d(data.getUTCHours())}${d(data.getUTCMinutes())}${d(data.getUTCSeconds())}Z`;
  return tlv(0x17, Buffer.from(t, 'ascii'));
}

const nome = (cn) => seq(conjunto(seq(oid('2.5.4.3'), textoUtf8(cn))));
const extensao = (id, critica, valor) => seq(oid(id), ...(critica ? [booleano(true)] : []), octetos(valor));

// ---------- Certificado ----------
function ipsLocais() {
  return Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address)
    .sort();
}

function gerar(ips, dias) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const algoritmo = seq(oid('1.2.840.113549.1.1.11'), nulo()); // sha256WithRSAEncryption
  const inicio = new Date(Date.now() - 24 * 3600 * 1000);
  const fim = new Date(Date.now() + dias * 24 * 3600 * 1000);

  const nomesAlternativos = seq(
    tlv(0x82, Buffer.from('localhost', 'ascii')), // dNSName
    tlv(0x87, Buffer.from([127, 0, 0, 1])), // iPAddress
    ...ips.map((ip) => tlv(0x87, Buffer.from(ip.split('.').map(Number))))
  );
  const extensoes = seq(
    extensao('2.5.29.19', true, seq()), // basicConstraints: não é autoridade certificadora
    extensao('2.5.29.15', true, tlv(0x03, Buffer.from([0x05, 0xa0]))), // keyUsage: assinatura e cifragem de chave
    extensao('2.5.29.37', false, seq(oid('1.3.6.1.5.5.7.3.1'))), // extKeyUsage: servidor https
    extensao('2.5.29.17', false, nomesAlternativos) // subjectAltName
  );

  const emissor = nome('Sajotur Relato de defeito (rede local)');
  const tbs = seq(
    explicito(0, inteiro(Buffer.from([2]))), // versão 3
    inteiro(crypto.randomBytes(16)),
    algoritmo,
    emissor,
    seq(horaUtc(inicio), horaUtc(fim)),
    emissor,
    publicKey.export({ type: 'spki', format: 'der' }),
    explicito(3, extensoes)
  );
  const assinatura = crypto.sign('sha256', tbs, privateKey);
  const der = seq(tbs, algoritmo, bits(assinatura));
  const pem = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
  return { cert: pem, key: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
}

/** Devolve { cert, key, ips } usando a pasta indicada, gerando ou refazendo o certificado quando preciso. */
function obterCertificado(pasta) {
  const ips = ipsLocais();
  const arqCert = path.join(pasta, 'certificado.pem');
  const arqChave = path.join(pasta, 'chave.pem');
  const arqInfo = path.join(pasta, 'info.json');
  try {
    const info = JSON.parse(fs.readFileSync(arqInfo, 'utf8'));
    const cert = fs.readFileSync(arqCert, 'utf8');
    const key = fs.readFileSync(arqChave, 'utf8');
    const validoAte = new Date(new crypto.X509Certificate(cert).validTo);
    const mesmosIps = JSON.stringify(info.ips) === JSON.stringify(ips);
    if (mesmosIps && validoAte - Date.now() > 30 * 24 * 3600 * 1000) return { cert, key, ips, novo: false };
  } catch { /* ainda não existe ou está corrompido: gera de novo */ }

  const { cert, key } = gerar(ips, 825);
  fs.mkdirSync(pasta, { recursive: true });
  fs.writeFileSync(arqCert, cert);
  fs.writeFileSync(arqChave, key, { mode: 0o600 });
  fs.writeFileSync(arqInfo, JSON.stringify({ ips, geradoEm: new Date().toISOString() }));
  return { cert, key, ips, novo: true };
}

module.exports = { obterCertificado, ipsLocais };
