# App do motorista · Relato de defeito (protótipo)

Protótipo da etapa **G1 · Relato do defeito** do TO-BE do projeto (candidata C).
O motorista relata o defeito pelo celular e a oficina recebe o relato num painel, onde registra a OS aberta no Auto.Sky.

**Escopo desta versão (decidido em 08/12/2026):**
- Web app instalável (PWA): abre pelo navegador e pode ser fixado na tela inicial, sem loja de aplicativos.
- Servidor local, com dados num arquivo SQLite na rede da empresa.
- **Transcrição dos áudios com Whisper local** (acrescentada em 08/12/2026): o áudio vira texto no próprio computador do servidor, sem sair da empresa.
- **Análise do relato pela IA, pela API do OpenRouter** (acrescentada em 08/12/2026). A IA, como mecânico chefe:
  - confere se o relato bate com o tipo de defeito marcado;
  - analisa o defeito;
  - pergunta ao motorista o que falta para a OS completa (qual roda, qual poltrona...), em rodadas, até ter tudo.

  O servidor chama o OpenRouter direto, sem o n8n. Um fluxo do n8n continua possível como alternativa: veja [`n8n/README.md`](n8n/README.md).
- O agente A1 (pré-OS automática no Auto.Sky) fica para uma próxima versão.

## O que o app faz

**Motorista** (`/`)
- Primeiro acesso: matrícula, nome e aceite do uso dos dados. O texto do aceite é provisório e depende do parecer de LGPD (questão 13).
- Relato:
  - carro;
  - tipo de defeito, com os itens de segurança destacados;
  - se o ônibus pode seguir viagem;
  - áudio de até 2 minutos e/ou texto;
  - foto, que é reduzida no celular;
  - opcionalmente, km do odômetro e local.
- **Funciona sem sinal:** o relato fica guardado no celular e é enviado sozinho quando houver internet, sem duplicar.
- "Meus relatos": o motorista acompanha o andamento (recebido, em análise, OS aberta).
- **Perguntas da oficina:**
  - Logo depois do envio, o app mostra "Conferindo se o relato está completo…".
  - Se faltar algo, as perguntas aparecem na hora. **Cada pergunta precisa de uma resposta:** em cada uma, o motorista toca em "🎙️ Responder falando", escreve ou toca em "Não sei". O envio só é liberado com todas respondidas. Se faltar alguma, ela fica marcada em vermelho e o celular avisa qual é.
  - **Perguntas em voz alta:** o celular lê as perguntas assim que elas chegam. O motorista pode ouvir de novo com "🔊 Ouvir as perguntas" ou com o 🔊 de cada pergunta.
    - A leitura usa a voz do próprio celular: não tem custo, e o texto não sai do aparelho.
    - Dá para desligar a leitura automática na própria tela.
    - A leitura para quando o motorista toca em gravar, para a voz não entrar na gravação.
    - Sem voz em português no celular, os botões de ouvir não aparecem.
  - Se ele sair da tela, "Meus relatos" ganha um contador vermelho e o botão "Responder perguntas".

**Oficina** (`/painel`, protegido por PIN)
- Lista de relatos com áudio, foto e as etiquetas "Segurança", "Não pode seguir", "Incompleto" e "Sugestão: defeito simples".
- **Transcrição automática** de cada áudio, mostrada abaixo do player. Enquanto o texto não fica pronto, aparece "Transcrevendo o áudio…".
- **Análise da IA** em cada relato:
  - aviso de relato diferente do tipo marcado;
  - alerta de segurança;
  - **resumo pronto para a OS**, com botão de copiar;
  - informações já levantadas (componente, localização, sintoma...) e o que ainda falta saber;
  - visão do mecânico (causas prováveis, o que conferir primeiro);
  - todas as perguntas e respostas, com o áudio da resposta transcrito.
- Etiquetas da análise: "Aguardando motorista", "Pronto para OS", "Relato diferente do tipo" e "Risco alto (IA)".
- Botão "Analisar de novo".
- Registro da situação e do **número da OS no Auto.Sky**.
- Indicadores da candidata C:
  - relatos completos;
  - tempo do relato até a OS (mediana);
  - relatos sugeridos como defeito simples;
  - prontos para a OS, aguardando o motorista e relatos diferentes do tipo marcado.
- Exportação para Excel (CSV com `;`, pronto para abrir no Excel em português), incluindo:
  - a transcrição;
  - o resumo da IA;
  - as pendências;
  - as perguntas e respostas.

## Lista da frota (fora do Git)
A lista vem do relatório **"Relação de Veículos Cadastrados"** do Auto.Sky, exportado em CSV. Na pasta `app-motorista`, rode:

```bash
node importar-frota.js caminho\do\frota.CSV
```

- O importador guarda **só o prefixo e o tipo** de cada veículo, sem placa, chassi ou Renavam, em `config/frota.json`. Esse arquivo não vai para o GitHub.
- Depois de importar, reinicie o servidor.
- No app, o campo "Carro" sugere os prefixos com o tipo de cada veículo. O app também aceita o número sem os zeros à esquerda (`94` vira `094`) e pede confirmação se o número não estiver na frota.
- No painel, cada relato mostra o tipo do veículo.

## Logotipo da empresa (fora do Git)
O logotipo **não fica no repositório**. Para mostrá-lo no cabeçalho do app e do painel, salve o arquivo como `app-motorista/marca/logo.png`, de preferência em branco com fundo transparente. Sem esse arquivo, o cabeçalho mostra só o título. A pasta `marca/` é ignorada pelo Git.

## Análise do relato pela IA (OpenRouter)
- **Configuração:**
  1. Crie uma chave em https://openrouter.ai, em Keys, e coloque crédito na conta, em Credits.
  2. Na primeira vez, o `iniciar.bat` pede a chave e a guarda em `chave-openrouter.txt`. Esse arquivo não vai para o GitHub. Para trocar a chave, apague o arquivo e rode o `iniciar.bat` de novo.
  3. Para usar sem a IA, aperte Enter quando o `iniciar.bat` pedir a chave.
- **Modelo:** fica nas linhas `LLM_PROVEDOR`, `LLM_BASE_URL` e `LLM_MODELO` do topo do `iniciar.bat`. Hoje: `deepseek/deepseek-v4.1-flash`, pelo OpenRouter. Para trocar, mude o nome do modelo conforme https://openrouter.ai/models.
- **Saída estruturada:** o servidor pede ao OpenRouter a resposta no formato exato que o app espera (`json_schema`). Se o modelo não aceitar esse recurso, o servidor passa sozinho a pedir o JSON pelas instruções e avisa na janela do servidor.
- **Alternativa com o n8n:** preencha `ANALISE_WEBHOOK` no `iniciar.bat`. Com o webhook preenchido, o servidor usa o n8n no lugar do OpenRouter direto. Veja [`n8n/README.md`](n8n/README.md).
- **Ordem:** a análise espera a transcrição do áudio terminar. Por isso, a pergunta pode levar um ou dois minutos para chegar ao celular.
- **O que vai para o OpenRouter:** só texto. Não vão o áudio, a foto, o nome nem a matrícula. O texto do relato sai da empresa, então vale incluir isso no parecer de LGPD (questão 13).
- **Limite de perguntas:** até 3 perguntas por rodada, em até 5 rodadas (`ANALISE_MAX_RODADAS`). Na última rodada, a IA não pergunta mais e lista o que ficou faltando.
- **É uma ajuda, não uma decisão:** o chefe de oficina confere a análise antes de abrir a OS, principalmente em itens de segurança.
- **Sem IA:** sem a chave, sem crédito ou sem internet, os relatos chegam normalmente. O painel mostra um aviso amarelo, e os relatos sem análise são tentados de novo a cada 2 minutos.

## Transcrição dos áudios (Whisper local)
- O `transcrever.py` usa o **faster-whisper**, uma versão leve do Whisper, que é de código aberto e gratuito. O servidor manda os áudios para ele **um de cada vez**.
- **Nada sai do computador**, exceto o download do modelo de voz na primeira vez (cerca de 500 MB). Depois disso, a transcrição funciona sem internet.
- **Tempo:** num computador comum, sem placa de vídeo, cada áudio de até 2 minutos leva de alguns segundos a cerca de 1 minuto. O painel se atualiza sozinho a cada 20 segundos.
- **Se o Python ou o faster-whisper não estiverem instalados,** o servidor funciona normalmente: os áudios ficam guardados e são transcritos na próxima vez em que o servidor iniciar com a transcrição instalada. O painel mostra um aviso amarelo.
- **Áudio sem fala** (só ruído ou silêncio) e sem texto escrito deixa o relato marcado como **incompleto**.
- A transcrição é um apoio: **ouça o áudio** quando o texto parecer estranho, principalmente em defeitos de segurança.

Requisitos: **Python 3.10 ou mais novo** e `pip install faster-whisper`. O `iniciar.bat` instala o faster-whisper sozinho.

### Regras e hipóteses (a validar)
| Regra | Onde ajustar | Pendência |
|---|---|---|
| **Sugestão de defeito simples (D3):** o tipo de defeito está na lista de simples **e** o ônibus pode seguir. Freio, direção, pneu, suspensão e motor nunca entram. É só uma sugestão; o chefe de oficina decide. | `config/defeitos-simples.json` (hoje: lâmpada, limpador, banco) | Questão 16 |
| **Relato completo:** tem carro, tipo de defeito, áudio ou texto, e a resposta sobre seguir viagem. | `server.js`, função `estaCompleto` | Questão 11 |
| **Tipos de defeito** | `config/categorias.json` | Validar com a oficina |
| **Lista da frota** (sugestões e conferência do campo "Carro") | `config/frota.json`, gerado pelo `importar-frota.js` e fora do Git. Sem ele, vale `config/veiculos.json` | Atualizar sempre que entrar ou sair carro |

## Como rodar

Requisito: **Node.js 22.5 ou mais novo**. Não precisa instalar nenhum pacote.

### No Windows: clique duas vezes em `iniciar.bat`
O `iniciar.bat` faz tudo sozinho:
1. Confere se o Node.js está instalado e na versão certa. Se não estiver, abre o site para baixar.
2. Na primeira vez, pede o PIN do painel e o guarda em `pin-painel.txt`. Para trocar o PIN, apague esse arquivo. Use só números e letras.
3. Procura o Python e, na primeira vez, instala a transcrição (faster-whisper). Sem Python, avisa e segue sem transcrever.
4. Mostra num quadro destacado o endereço https para os celulares, já copiado para colar no WhatsApp.
5. Abre o painel no navegador e inicia o servidor. Para desligar, feche a janela.

Na primeira vez, o Windows pode perguntar se o Node.js pode usar a rede. Permita em **redes privadas** para os celulares conseguirem acessar.

### Pelo terminal (Windows, Mac ou Linux)

```bash
cd app-motorista
```

```bash
PAINEL_PIN=defina-um-pin npm start
```

- App do motorista: http://localhost:3000
- Painel da oficina: http://localhost:3000/painel

Variáveis opcionais:

| Variável | Para que serve | Padrão |
|---|---|---|
| `PORT` | Porta do servidor (http e https) | `3000` |
| `DATA_DIR` | Pasta do banco (`relatos.db`) e dos arquivos de áudio e foto | `app-motorista/data` |
| `PAINEL_PIN` | PIN do painel (sem ele, o painel fica desativado) | — |
| `HTTPS` | `off` desliga o https | ligado |
| `TLS_CERT` e `TLS_KEY` | Certificado reconhecido, no lugar do gerado automaticamente | — |
| `PYTHON` | Caminho do Python usado na transcrição | `python` no Windows, `python3` nos outros |
| `WHISPER_MODELO` | Modelo de voz: `base` (mais rápido), `small` ou `medium` (mais preciso e mais lento) | `small` |
| `TRANSCRICAO` | `off` desliga a transcrição | ligada |
| `OPENROUTER_API_KEY` | Chave da API do OpenRouter para a análise pela IA. O `iniciar.bat` lê de `chave-openrouter.txt` | — |
| `LLM_MODELO` | Modelo do OpenRouter usado na análise (nome antigo: `ANALISE_MODELO`) | `deepseek/deepseek-v4.1-flash` |
| `LLM_BASE_URL` | Endereço da API, compatível com a da OpenAI | `https://openrouter.ai/api/v1` |
| `ANALISE_WEBHOOK` | Endereço do webhook do n8n. Se preenchido, é usado no lugar do OpenRouter direto | — |
| `ANALISE_WEBHOOK_TOKEN` | Segredo enviado como `Authorization: Bearer ...` ao webhook | — |
| `ANALISE_MAX_RODADAS` | Máximo de rodadas de perguntas ao motorista | `5` |
| `ANALISE_TEMPO_LIMITE` | Quanto tempo esperar a resposta da IA, em segundos | `300` |
| `ANALISE` | `off` desliga a análise | ligada se houver chave ou webhook |

Testes:

```bash
npm test
```

### Celulares: https na rede da garagem
O navegador do celular só libera o **microfone** em conexão segura (https). O servidor atende **http e https na mesma porta** (3000):

| Endereço | Para quem |
|---|---|
| `http://localhost:3000` | o próprio computador do servidor (painel sem alerta) |
| `https://IP-DO-COMPUTADOR:3000` | os celulares no mesmo Wi-Fi |

- **Endereço do celular no `iniciar.bat`:** a janela mostra o endereço num quadro destacado, já copiado para a área de transferência (para colar num WhatsApp ou e-mail) e salvo em `endereco-celular.txt`. Para fixar o IP, edite a linha `set "IP_CELULAR="` no topo do `iniciar.bat`.
- **Certificado automático:** na primeira vez, o servidor gera um certificado próprio, sem programas extras, para os endereços de rede do computador. Ele fica na pasta `certificado/` e é refeito sozinho se o IP mudar. Nesse caso, os celulares precisam aceitar o alerta de novo.
- **Alerta no celular:** na primeira vez, cada celular mostra "Sua conexão não é particular". Toque em **Avançado → Continuar**. Depois disso, o áudio funciona.
- **Redirecionamento:** um celular que abrir `http://IP:3000` é levado automaticamente para o `https://IP:3000`.
- **Limite:** com esse certificado, o celular **não ativa o modo sem sinal nem a instalação na tela inicial**. Para ter as duas funções, é preciso um certificado reconhecido (`TLS_CERT` e `TLS_KEY`).
- **IP fixo:** reserve um IP fixo para o computador do servidor no roteador. Assim o endereço dos celulares não muda.

#### Se o celular não abrir o endereço
1. O celular precisa estar no **mesmo Wi-Fi** do computador. Redes de visitantes costumam isolar os aparelhos.
2. No Windows, em **Configurações → Rede e Internet**, a rede precisa estar como **Privada**. Em rede **Pública**, o firewall bloqueia os celulares.
3. Se o Windows perguntou sobre o Node.js na rede, ele precisa estar **permitido**. Isso pode ser conferido em **Firewall do Windows → Permitir um aplicativo**.
4. Se o computador tiver mais de uma rede (VPN, máquina virtual), fixe o IP certo no `iniciar.bat`.
5. Teste no próprio computador: `https://IP-DO-COMPUTADOR:3000` deve abrir, depois do alerta. Se abrir no computador e não no celular, o problema é a rede ou o firewall.

## Limites deste protótipo (entram na governança)
- **Identificação fraca do motorista:** só a matrícula, sem senha. O motorista vê apenas o andamento dos próprios relatos (sem áudio, foto ou texto), mas qualquer pessoa que saiba uma matrícula vê esse andamento.
- **PIN único do painel,** sem usuário individual nem registro de quem alterou cada relato.
- **Sem política de retenção** dos áudios. Depende do parecer de LGPD (questão 13).
- **Sem backup automático:** copie a pasta `data/` regularmente.
- **Sem integração com o Auto.Sky:** a OS continua sendo aberta manualmente, e o número é registrado no painel. A próxima etapa é o agente A1.

## Arquivos
```
app-motorista/
├── server.js              servidor e API (Node, SQLite embutido)
├── transcricao.js         fila de transcrição dos áudios (relato e respostas)
├── analise.js             análise do relato pela IA (OpenRouter direto ou webhook do n8n)
├── n8n/                   fluxos do n8n (OpenRouter, OpenAI e Ollama) e instruções
├── certificado.js         gera o certificado https da rede local
├── ip-celular.js          escolhe o IP que os celulares devem usar
├── transcrever.py         transcrição local (Whisper, via faster-whisper)
├── iniciar.bat            inicia tudo no Windows com dois cliques
├── config/                tipos de defeito, defeitos simples, carros
├── public/
│   ├── index.html, app.js app do motorista
│   ├── painel.html, painel.js, painel.css  painel da oficina
│   ├── sw.js              funcionamento sem sinal
│   └── manifest.webmanifest, icone*  instalação na tela inicial
└── test/                  testes automáticos (node --test)
```
