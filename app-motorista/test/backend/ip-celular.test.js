'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { escolherIps } = require('../../backend/ip-celular');

test('prefere o Wi-Fi doméstico e deixa adaptadores virtuais por último', () => {
  const ips = escolherIps({
    'vEthernet (WSL)': [{ family: 'IPv4', internal: false, address: '192.168.50.1' }],
    'Wi-Fi': [{ family: 'IPv4', internal: false, address: '192.168.0.12' }, { family: 'IPv6', internal: false, address: 'fe80::1' }],
    Ethernet: [{ family: 'IPv4', internal: false, address: '10.0.0.5' }],
    Outra: [{ family: 'IPv4', internal: false, address: '172.20.1.1' }, { family: 'IPv4', internal: false, address: '172.40.1.1' }],
    'Sem rede': [{ family: 'IPv4', internal: false, address: '169.254.3.3' }],
    Loopback: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }],
    Vazia: undefined,
  });
  assert.deepEqual(ips, ['192.168.0.12', '10.0.0.5', '172.20.1.1', '172.40.1.1', '192.168.50.1']);
});

test('pela linha de comando imprime um IP por linha', () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', '..', 'backend', 'ip-celular.js')], { encoding: 'utf8' });
  assert.equal(r.status, 0);
  for (const linha of r.stdout.split('\n').filter(Boolean)) assert.match(linha, /^\d+\.\d+\.\d+\.\d+$/);
});
