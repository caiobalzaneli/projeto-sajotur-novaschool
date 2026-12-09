'use strict';
// Escolhe o IP do computador que os celulares do Wi-Fi devem usar (usado pelo iniciar.bat).
// Prefere redes domésticas/empresariais comuns e ignora adaptadores virtuais (VirtualBox, VMware, WSL, VPN...).
const os = require('node:os');

const VIRTUAL = /virtual|vmware|vbox|hyper-v|vethernet|wsl|docker|loopback|bluetooth|vpn|tap|tun|zerotier|tailscale|hamachi/i;

function pontuar(ip) {
  if (ip.startsWith('192.168.')) return 3;
  if (ip.startsWith('10.')) return 2;
  const [a, b] = ip.split('.').map(Number);
  if (a === 172 && b >= 16 && b <= 31) return 1;
  return 0;
}

function escolherIps(interfaces = os.networkInterfaces()) {
  return Object.entries(interfaces)
    .flatMap(([nome, lista]) => (lista || []).map((l) => ({ nome, ...l })))
    .filter((l) => l.family === 'IPv4' && !l.internal && !l.address.startsWith('169.254.'))
    .map((l) => ({ ip: l.address, nota: pontuar(l.address) + (VIRTUAL.test(l.nome) ? -10 : 0) }))
    .sort((x, y) => y.nota - x.nota)
    .map((c) => c.ip);
}

if (require.main === module) for (const ip of escolherIps()) console.log(ip);

module.exports = { escolherIps };
