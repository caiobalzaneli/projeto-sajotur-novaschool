'use strict';
// Robô que preenche a OS no Auto.Sky (SIGA) pelo navegador.
// O Auto.Sky é um programa de Windows transmitido para o navegador: a tela inteira é uma imagem (canvas),
// sem campos que o robô possa ler. Por isso ele preenche pelo TECLADO (Alt+I, digitar, Tab...) e confere
// o que aconteceu por PRINTS da tela, lidos por uma IA com visão (OpenRouter).
//
// O login é feito por uma pessoa, na janela que o robô abre (perfil próprio do navegador, fora do Git).
// A senha não fica guardada no app.

const fs = require('node:fs');
const path = require('node:path');

// O que o robô faz na tela "Ordem de Serviço Simplificada", a partir do campo Veículo.
// Ordem do Tab: Veículo → Abertura → Fechamento → Odômetro → Vala → Garagem → Responsável (código, nome)
// → Motorista (código, nome) → Fiscal (código, nome) → Tipo de Manutenção → Área → Previsão Liberação
// → Reclamação → Observações.
// {campos} entre chaves são trocados pelos valores da OS. Pode ser trocada em config/autosky.json ("sequencia").
const SEQUENCIA_PADRAO = [
  { digitar: '{veiculo}' }, { tecla: 'Tab' }, { esperar: 2500 }, // o SIGA busca o carro e o odômetro
  { tecla: 'Tab', vezes: 4 }, // Abertura, Fechamento, Odômetro e Vala ficam como estão
  { digitar: '{garagem}' }, { tecla: 'Tab' },
  { digitar: '{responsavel}' }, { tecla: 'Tab' }, { esperar: 1500 }, { tecla: 'Tab' }, // o nome vem sozinho
  { tecla: 'Tab', vezes: 2 }, // Motorista (vazio)
  { tecla: 'Tab', vezes: 2 }, // Fiscal (vazio)
  { digitar: '{tipo}' }, { tecla: 'Tab' },
  { digitar: '{area}' }, { tecla: 'Tab' },
  { tecla: 'Tab' }, // Previsão Liberação (vazia)
  { digitar: '{reclamacao}' }, { tecla: 'Tab' },
  { digitar: '{observacoes}' },
];

// Texto que pode ser digitado com segurança no Auto.Sky: sem acentos e sem símbolos que mudam de lugar
// entre o teclado americano e o ABNT. Quebras de linha viram ". " (Enter num campo poderia gravar a OS).
function textoDigitavel(valor, max = 1000) {
  return String(valor ?? '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,;:]?\s*[\r\n]+\s*/g, '. ')
    .replace(/[^A-Za-z0-9 ,.\-()]/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, max);
}

const PERGUNTA_TELA = `Você está vendo um print do sistema de manutenção de frotas "SIGA", aberto no navegador.
Responda só com um JSON, sem nada antes ou depois, neste formato:
{"tela": "...", "numero_os": "...", "mensagem": "...", "campos": {"veiculo": "...", "garagem": "...", "responsavel_codigo": "...", "tipo_manutencao": "...", "area": "...", "reclamacao": "..."}}
- "tela": "login" se for uma tela de entrada com usuário e senha; "os_simplificada" se houver uma janela "Ordem de Serviço Simplificada" aberta; "lista_os" se a tela principal for "Ordens de Serviço" sem essa janela aberta; "outra" em qualquer outro caso.
- "numero_os": o número que aparece no título "Ordem de Serviço Simplificada - Nº ...", só os dígitos; "" se não houver.
- "mensagem": o texto de qualquer caixa de mensagem, aviso ou erro aberta por cima das outras janelas; "" se não houver.
- "campos": o que está escrito em cada campo da janela "Ordem de Serviço Simplificada" ("" se vazio ou se a janela não estiver aberta). Em "reclamacao", só as primeiras 60 letras.`;

// Lê um print da tela com uma IA de visão pelo OpenRouter.
function criarLeitorDeTela({ chave, url, modelo, tempoLimite = 90000 }) {
  if (!chave || !modelo) return null;
  return async function lerTela(png) {
    let resp;
    try {
      resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${chave}`, 'X-Title': 'Relato de defeito' },
        body: JSON.stringify({
          model: modelo,
          temperature: 0,
          messages: [{
            role: 'user',
            content: [
              { type: 'text', text: PERGUNTA_TELA },
              { type: 'image_url', image_url: { url: `data:image/png;base64,${png.toString('base64')}` } },
            ],
          }],
        }),
        signal: AbortSignal.timeout(tempoLimite),
      });
    } catch (e) {
      throw new Error(`não foi possível ler a tela pela IA (${e.name === 'TimeoutError' ? 'sem resposta' : e.cause?.code || e.message})`);
    }
    const corpo = await resp.text();
    let dados = null;
    try { dados = JSON.parse(corpo); } catch { /* não é JSON */ }
    if (!resp.ok || dados?.error) throw new Error(`a IA de visão respondeu com erro ${dados?.error?.code || resp.status}: ${String(dados?.error?.message || corpo).slice(0, 160)}`);
    const texto = String(dados?.choices?.[0]?.message?.content ?? '');
    const inicio = texto.indexOf('{');
    const fim = texto.lastIndexOf('}');
    try {
      const t = JSON.parse(texto.slice(inicio, fim + 1));
      return {
        tela: String(t.tela || 'outra'),
        numero_os: String(t.numero_os ?? '').replace(/\D/g, ''),
        mensagem: String(t.mensagem || '').trim(),
        campos: t.campos && typeof t.campos === 'object' ? t.campos : {},
      };
    } catch {
      throw new Error(`a IA de visão não devolveu o formato esperado: ${texto.slice(0, 160)}`);
    }
  };
}

const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
const simplificar = (v) => textoDigitavel(v).toUpperCase().replace(/[^A-Z0-9]/g, '');

// Abre (ou reaproveita) a janela do navegador do robô, com perfil próprio para guardar o login.
function criarNavegador({ endereco, perfilDir, canal = 'msedge', escala = 0.9, oculto = false, log }) {
  let contexto = null;
  let pagina = null;

  async function abrir() {
    if (pagina && !pagina.isClosed()) return pagina;
    let playwright;
    try {
      playwright = require('playwright');
    } catch {
      throw Object.assign(new Error('o Playwright não está instalado. Rode o iniciar.bat de novo para instalar o robô.'), { codigo: 'sem_playwright' });
    }
    if (!contexto) {
      fs.mkdirSync(perfilDir, { recursive: true });
      contexto = await playwright.chromium.launchPersistentContext(perfilDir, {
        channel: canal || undefined,
        headless: oculto,
        viewport: null,
        args: ['--start-maximized', `--force-device-scale-factor=${escala}`],
      });
      contexto.on('close', () => { contexto = null; pagina = null; });
      log('janela do Auto.Sky aberta.');
    }
    pagina = contexto.pages().find((p) => !p.isClosed()) || await contexto.newPage();
    if (!pagina.url().startsWith(endereco.split('#')[0])) await pagina.goto(endereco, { waitUntil: 'domcontentloaded' });
    return pagina;
  }

  return {
    abrir,
    async fechar() { if (contexto) await contexto.close().catch(() => {}); },
  };
}

// Preenche uma OS. Devolve { numero, gravada, prints, aviso }. Em erro, lança Error com .prints.
async function preencherOS({ pagina, lerTela, dados, cfg, salvarPrint, log }) {
  const prints = [];
  const print = async (etapa) => {
    const png = await pagina.screenshot();
    prints.push(salvarPrint(etapa, png));
    return png;
  };
  const falhar = (msg) => { throw Object.assign(new Error(msg), { prints }); };
  const ler = async (etapa) => {
    const png = await print(etapa);
    if (!lerTela) return null;
    try {
      return await lerTela(png);
    } catch (e) {
      return falhar(`${e.message}. Nada foi gravado: confira a tela do Auto.Sky.`);
    }
  };

  // 1. O Auto.Sky está aberto e logado, na tela Ordens de Serviço?
  const canvas = pagina.locator(cfg.seletorTela);
  if (!(await canvas.count())) falhar('O Auto.Sky não está aberto ou pede login. Entre no Auto.Sky na janela do robô e deixe na tela Ordens de Serviço.');
  const antes = await ler('1-antes');
  if (antes) {
    if (antes.tela === 'login') falhar('O Auto.Sky pede login. Entre no Auto.Sky na janela do robô e deixe na tela Ordens de Serviço.');
    if (antes.tela === 'os_simplificada') falhar(`Já há uma OS aberta na tela do Auto.Sky (Nº ${antes.numero_os || '?'}). Grave ou feche essa OS e tente de novo.`);
    if (antes.mensagem) falhar(`Há uma mensagem aberta no Auto.Sky: "${antes.mensagem}". Feche a mensagem e tente de novo.`);
    if (antes.tela !== 'lista_os') falhar('O Auto.Sky não está na tela Ordens de Serviço. Abra Ordem de Serviço no menu do SIGA e tente de novo.');
  }

  // 2. Foco na tela do Auto.Sky e Alt+I (Incluir).
  const caixa = await canvas.boundingBox();
  if (caixa && cfg.cliqueFoco) {
    await pagina.mouse.click(caixa.x + cfg.cliqueFoco.x, caixa.y + caixa.height - cfg.cliqueFoco.doFundo);
    await esperar(400);
  }
  await pagina.keyboard.press(cfg.teclaIncluir);
  await esperar(cfg.esperaAbrir);
  const aberta = await ler('2-aberta');
  let numero = '';
  if (aberta) {
    if (aberta.tela !== 'os_simplificada') falhar(`A tela da OS não abriu com ${cfg.teclaIncluir}${aberta.mensagem ? ` (mensagem: "${aberta.mensagem}")` : ''}. Nada foi gravado.`);
    numero = aberta.numero_os;
  }

  // 3. Preenche campo a campo pelo teclado.
  for (const passo of cfg.sequencia) {
    if (passo.esperar) await esperar(passo.esperar);
    if (passo.digitar) {
      const texto = passo.digitar.replace(/\{(\w+)\}/g, (_, k) => textoDigitavel(dados[k] ?? '', cfg.maxTexto));
      if (texto) await pagina.keyboard.type(texto, { delay: cfg.atrasoTecla });
    }
    if (passo.tecla) {
      for (let i = 0; i < (passo.vezes || 1); i++) {
        await pagina.keyboard.press(passo.tecla);
        await esperar(cfg.esperaTab);
      }
    }
  }
  await esperar(800);

  // 4. Confere o que ficou na tela.
  const preenchida = await ler('3-preenchida');
  if (preenchida) {
    if (preenchida.mensagem) falhar(`O Auto.Sky mostrou uma mensagem durante o preenchimento: "${preenchida.mensagem}". A OS não foi gravada: confira a tela.`);
    if (preenchida.tela !== 'os_simplificada') falhar('A janela da OS fechou durante o preenchimento. Confira no Auto.Sky se a OS foi gravada antes de tentar de novo.');
    numero = preenchida.numero_os || numero;
    const c = preenchida.campos || {};
    const conferir = [
      ['Veículo', c.veiculo, dados.veiculo],
      ['Garagem', c.garagem, dados.garagem],
      ['Responsável', c.responsavel_codigo, dados.responsavel],
      ['Tipo de Manutenção', c.tipo_manutencao, dados.tipo],
      ['Área', c.area, dados.area],
    ];
    const errados = conferir.filter(([, lido, esperado]) => esperado && !simplificar(lido).includes(simplificar(esperado)));
    if (!simplificar(c.reclamacao)) errados.push(['Reclamação']);
    if (errados.length) falhar(`Campo(s) que não ficaram certos: ${errados.map((x) => x[0]).join(', ')}. A OS não foi gravada: corrija na tela do Auto.Sky e grave por lá, ou feche sem gravar e tente de novo.`);
  }

  if (!cfg.gravar) {
    log(`OS ${numero || '(número não lido)'} preenchida; aguardando a conferência de uma pessoa para gravar.`);
    return { numero, gravada: false, prints };
  }

  // 5. Grava (Alt+G) e confere.
  await pagina.keyboard.press(cfg.teclaGravar);
  await esperar(cfg.esperaGravar);
  const depois = await ler('4-gravada');
  if (depois) {
    if (depois.tela === 'os_simplificada' || depois.mensagem) {
      return { numero, gravada: false, prints, aviso: `Depois do Gravar, o Auto.Sky ${depois.mensagem ? `mostrou: "${depois.mensagem}"` : 'continuou com a OS aberta'}. Confira a tela e confirme a gravação aqui.` };
    }
    numero = depois.numero_os || numero;
  }
  return { numero, gravada: true, prints };
}

module.exports = { SEQUENCIA_PADRAO, textoDigitavel, criarLeitorDeTela, criarNavegador, preencherOS };
