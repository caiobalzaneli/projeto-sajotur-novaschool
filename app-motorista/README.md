# App do motorista · Relato de defeito (protótipo)

Protótipo da etapa **G1 · Relato do defeito** do TO-BE do projeto (candidata C).
O motorista relata o defeito pelo celular e a oficina recebe o relato num painel, onde registra a OS aberta no Auto.Sky.

**Escopo desta versão (decidido em 08/12/2026):**
- Web app instalável (PWA): abre pelo navegador e pode ser fixado na tela inicial, sem loja de aplicativos.
- Servidor local, com dados num arquivo SQLite na rede da empresa.
- **Transcrição dos áudios com Whisper local** (acrescentada em 08/12/2026): o áudio vira texto no próprio computador do servidor, sem sair da empresa.
- **Análise do relato pela IA, pela API do OpenRouter** (acrescentada em 08/12/2026). A IA, como mecânico chefe:
  - preenche o carro, o tipo de defeito e se o ônibus pode rodar a partir do que o motorista disse no áudio (acrescentado em 09/12/2026);
  - confere se o relato bate com o tipo de defeito;
  - analisa o defeito e diz ao motorista se o ônibus pode seguir viagem ou não;
  - faz de 3 a 5 perguntas sobre o defeito.

  O servidor chama o OpenRouter direto, sem o n8n. Um fluxo do n8n continua possível como alternativa: veja [`n8n/README.md`](n8n/README.md).
- **Lançamento da OS no Auto.Sky por um robô, depois da aprovação no painel** (acrescentado em 08/12/2026). Como o Auto.Sky não tem API, o robô preenche a OS pelo teclado e confere pelos prints da tela. Veja a seção [Lançamento da OS no Auto.Sky (robô)](#lançamento-da-os-no-autosky-robô).

## O que o app faz

**Motorista** (`/`)
- Primeiro acesso: matrícula, nome e aceite do uso dos dados. O texto do aceite é provisório e depende do parecer de LGPD (questão 13).
- **Relato em formato de conversa**, como num aplicativo de mensagens, começando por **um áudio só**:
  1. O motorista toca no 🎙️ e conta tudo de uma vez: o número do carro, o que aconteceu e se o ônibus pode rodar. Áudio de até 2 minutos, ou por escrito. A foto é opcional, pelo botão 📷.
  2. Um toque em "✅ Enviar relato". As mensagens do motorista ganham ✓ quando ficam guardadas no celular e ✓✓ quando a oficina recebe.
  3. A IA ouve o relato (pela transcrição) e preenche o carro, o tipo de defeito e se o ônibus pode rodar. A conversa mostra "Entendi: carro 094, freio, o ônibus precisa parar. Está certo?", com os botões "Sim, está certo" e "Corrigir".
  4. O que o motorista não disse, ou quer corrigir, é perguntado com botões: o carro (com atalho para o último usado e conferência na frota), o tipo de defeito (itens de segurança em vermelho) e se o ônibus pode rodar.

  **Sem IA, sem transcrição ou sem sinal**, o app pergunta carro, defeito e "pode rodar" com os botões logo depois do envio, e o relato segue normalmente.
- **Funciona sem sinal:** o relato fica guardado no celular e é enviado sozinho quando houver internet, sem duplicar.
- "Meus relatos": o motorista acompanha o andamento (recebido, em análise, OS aberta).
- **Perguntas da oficina:**
  - Logo depois do envio, a conversa mostra a oficina "digitando…" enquanto a IA confere o relato.
  - Chegam **de 3 a 5 perguntas sobre o defeito**, uma de cada vez, na própria conversa. O motorista responde por texto, por áudio ou com "Não sei".
  - **Pode seguir ou não:** a IA diz ao motorista, num balão em destaque, se o ônibus pode seguir viagem ("✅ Pode seguir viagem" ou "🛑 Não siga viagem"), com uma orientação curta. Se o ônibus não deve seguir, o aviso aparece já antes das perguntas; a orientação final vem depois das respostas. A conversa lembra que é uma orientação automática e que a oficina confirma.
  - **Mensagens em voz alta:** o celular lê as mensagens da oficina assim que chegam. Cada mensagem tem um 🔊 para ouvir de novo, e o 🔊 no topo da conversa liga ou desliga a leitura automática.
    - A leitura usa a voz do próprio celular: não tem custo, e o texto não sai do aparelho.
    - A leitura para quando o motorista toca em gravar, para a voz não entrar na gravação.
    - Sem voz em português no celular, os botões de ouvir não aparecem.
  - Se ele sair da conversa, "Meus relatos" ganha um contador vermelho e o botão "Responder perguntas", que abre a conversa nas perguntas.

**Oficina** (`/painel`, protegido por PIN)
- **Alerta grande de "não pode seguir":** uma faixa vermelha no topo do painel mostra quantos carros, e quais, a IA disse que não podem seguir viagem e ainda não têm OS. Em cada relato, um quadro grande diz "🛑 NÃO PODE SEGUIR VIAGEM" ou "✅ PODE SEGUIR VIAGEM", com o motivo. Na dúvida, a IA diz que não pode seguir; e, se o motorista disse que o ônibus precisa parar, ela nunca libera.
- Lista de relatos com áudio, foto e as etiquetas "Segurança", "Não pode seguir", "Incompleto", "Sugestão: defeito simples" e "Preenchido pela IA" (carro, defeito ou "pode rodar" tirados do áudio; passe o mouse para ver quais).
- Um relato sem o número do carro não pode ser lançado no Auto.Sky até o motorista informar.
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
- Registro da situação e do **número da OS no Auto.Sky**, à mão ou pelo robô: "Revisar e lançar a OS no Auto.Sky", com Área, Reclamação e Observações editáveis, prints de cada etapa e confirmação do número.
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
node backend\importar-frota.js caminho\do\frota.CSV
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
- **Perguntas:** de 3 a 5 sobre o defeito, em uma rodada (`ANALISE_MAX_RODADAS`, padrão 2: a segunda análise já não pergunta mais e lista o que ficou faltando). A IA não pergunta o carro, o tipo de defeito nem se o ônibus pode rodar (o app pergunta isso com botões, quando falta), nem detalhes que a oficina vê ao olhar o ônibus, como número da poltrona ou qual lâmpada.
- **Carro tirado do áudio:** o número que o motorista disse é procurado na lista da frota, também sem os zeros à esquerda ("94" vira "094"). Se não estiver na frota, o campo fica vazio e o app pergunta.
- **É uma ajuda, não uma decisão:** o chefe de oficina confere a análise antes de abrir a OS, principalmente em itens de segurança.
- **Sem IA:** sem a chave, sem crédito ou sem internet, os relatos chegam normalmente. O painel mostra um aviso amarelo, e os relatos sem análise são tentados de novo a cada 2 minutos.

## Lançamento da OS no Auto.Sky (robô)
O Auto.Sky não tem API: ele é um programa de Windows transmitido para o navegador (Auto.Sky Web Access), e a tela inteira é uma imagem. Por isso o lançamento é feito por um **robô que usa o teclado**, como uma pessoa faria, numa janela do Microsoft Edge aberta no computador do servidor.

**Como funciona:**
1. No painel, cada relato tem **"Revisar e lançar a OS no Auto.Sky"**. A Área vem sugerida pelo tipo de defeito, ou pelo tipo que a IA identificou. A Reclamação vem do resumo da IA, e as Observações trazem a origem, o km informado, o risco e as respostas do motorista. Tudo pode ser editado antes de aprovar.
2. Ao aprovar, o robô usa a janela do Auto.Sky que já está logada e na tela **Ordens de Serviço**. Ele aperta **Alt+I** e preenche pelo teclado, na ordem do Tab:
   - Veículo, com o prefixo, e o Odômetro vem da frota;
   - Garagem e Responsável, fixos na configuração;
   - Motorista e Fiscal ficam vazios;
   - Tipo de Manutenção, fixo, Corretiva;
   - Área, Reclamação e Observações.
3. A cada etapa, o robô tira um print da tela, e uma **IA com visão** confere o resultado: se a tela certa abriu, o número da OS, se há alguma mensagem de erro e se os campos ficaram certos. Se algo não estiver certo, ele **para sem gravar** e o painel mostra o motivo e os prints.
4. **Modo padrão: o robô para antes do Gravar.** Uma pessoa confere a OS na tela do Auto.Sky, aperta Gravar e confirma no painel o número, que já vem preenchido. Depois de alguns lançamentos conferidos, dá para mudar para `"gravar": true`. Aí o robô aperta Alt+G e registra a OS sozinho.
5. Com a OS registrada, o relato vira **"OS aberta no Auto.Sky"**, com o número e o horário, para o indicador de tempo do relato até a OS.

O robô **nunca tenta de novo sozinho**, para não abrir uma OS duplicada. Se o servidor for fechado no meio de um lançamento, o painel pede para conferir o Auto.Sky antes de lançar de novo.

**Como ligar:**
1. Copie `config/autosky.exemplo.json` para `config/autosky.json`. Esse arquivo fica fora do GitHub.
2. Preencha nele:
   - `endereco`: o endereço do Auto.Sky Web Access, que termina em `/software/html5.html`;
   - `garagem`: o nome exatamente como aparece na lista;
   - `responsavel`: o código do responsável.
   - Se precisar, ajuste também as `areas` e o `area_por_categoria`. Quando o começo do nome não basta para a lista achar a Área, `"digitar"` diz o que o robô digita.
3. Rode o `iniciar.bat`. Na primeira vez, ele instala o robô (Playwright), usando o Edge que já vem no Windows.
4. No painel, clique em **"Abrir Auto.Sky do robô"**, faça o login na janela que abrir, entre em Ordem de Serviço e **deixe essa janela nessa tela**. Não use essa janela para outras coisas enquanto o robô trabalha. O login fica guardado na pasta `autosky-perfil/`, fora do GitHub, e a senha não fica no app.

**Demonstração sem o sistema real:** o `demo/iniciar-demo.bat` abre um **Auto.Sky simulado** (`demo/autosky-simulado.js`) e liga o robô nele. O simulador imita a tela "Ordem de Serviço Simplificada": tudo desenhado numa imagem, Alt+I, a mesma ordem do Tab, Alt+G para gravar e Esc para sair sem gravar. Ele mostra uma mensagem quando falta um campo obrigatório e lista as OS gravadas. Também faz a leitura da tela no lugar da IA de visão, então não tem custo e não precisa de internet. A demonstração usa a configuração `demo/autosky-demo.json`, que grava sozinho, e um perfil de navegador separado. O `config/autosky.json` do sistema real não é usado. Para demonstrar:
1. Clique duas vezes em `demo\iniciar-demo.bat`. Abrem a janela do simulador e o servidor.
2. No painel, clique em **"Abrir Auto.Sky do robô"**. Abre o simulador, que já está na tela Ordens de Serviço e não pede login.
3. Mande um relato pelo celular ou escolha um no painel, revise e clique em **"Aprovar e lançar no Auto.Sky"**. A plateia vê o robô preencher campo a campo e gravar. O número da OS volta para o painel.

**Ajustes finos** (opcionais, em `config/autosky.json`):

| Chave | Para que serve | Padrão |
|---|---|---|
| `gravar` | `true`: o robô aperta Gravar sozinho | `false` |
| `tipo_manutencao` | Texto digitado no Tipo de Manutenção | `CORRETIVA` |
| `zoom` | Escala da janela do robô (0.9 = 90%) | `0.9` |
| `navegador` | `msedge` ou `chrome` | `msedge` |
| `espera_abrir_ms`, `espera_gravar_ms`, `espera_tab_ms`, `atraso_tecla_ms` | Esperas, para um Auto.Sky lento | 3000, 4000, 250, 60 |
| `sequencia` | Ordem dos passos (digitar, Tab, esperar), se a tela do SIGA mudar | ver `autosky-robo.js` |

**Texto digitado:** o robô tira acentos e símbolos, como `ç`, `:` e `/`, porque o teclado do Auto.Sky (ABNT) e o do robô podem não bater. Quebras de linha viram ". ", porque um Enter poderia gravar a OS antes da hora.

**LGPD:** os prints da tela do Auto.Sky vão para a IA de visão (OpenRouter, modelo em `AUTOSKY_MODELO_VISAO`). Eles mostram o carro, a reclamação e o **nome do Responsável**. Inclua isso no parecer do jurídico ou do DPO. Com `AUTOSKY_VISAO=off`, nada vai para a IA, mas aí o robô não confere a tela e sempre para antes do Gravar.

**Autorização:** confirme com a TI e com o fornecedor do Auto.Sky que o uso de um robô é permitido. Se possível, use um usuário próprio para o robô. Vale também perguntar ao fornecedor como o "App de checklist" abre OS no SIGA, porque uma integração oficial seria mais segura que o teclado.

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
| **Relato completo:** tem carro, tipo de defeito, áudio ou texto, e a resposta sobre seguir viagem. | `backend/server.js`, função `estaCompleto` | Questão 11 |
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
| `ANALISE_MAX_RODADAS` | Máximo de análises do relato; só a última não faz perguntas | `2` |
| `ANALISE_TEMPO_LIMITE` | Quanto tempo esperar a resposta da IA, em segundos | `300` |
| `ANALISE` | `off` desliga a análise | ligada se houver chave ou webhook |
| `AUTOSKY_MODELO_VISAO` | Modelo do OpenRouter que lê os prints do Auto.Sky (precisa aceitar imagens) | `google/gemini-2.5-flash` |
| `AUTOSKY_VISAO` | `off`: o robô não manda prints para a IA (e sempre para antes do Gravar) | ligada se houver chave |
| `AUTOSKY` | `off` desliga o robô do Auto.Sky | ligado se houver `config/autosky.json` |
| `AUTOSKY_VISAO_URL` | Outro endereço para a leitura da tela (a demonstração usa a do simulador). A chave do OpenRouter não é enviada para esse endereço | — |
| `AUTOSKY_CONFIG`, `AUTOSKY_PERFIL` | Outro arquivo de configuração e outra pasta de perfil do navegador do robô | `config/autosky.json`, `autosky-perfil/` |
| `MYSQL_URL` | Usa MySQL em vez do SQLite, ex.: `mysql://usuario:senha@host:3306/banco`. As tabelas são criadas na primeira subida | — (SQLite em `data/relatos.db`) |
| `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE` | O mesmo que `MYSQL_URL`, em partes (com `MYSQL_HOST` o `MYSQL_DATABASE` é obrigatório) | porta `3306` |
| `DISABLE_AUTOSTART` | `1`: carregar o `backend/server.js` não liga o servidor (usado nos testes). Sem ela, o servidor sobe também quando outro arquivo o carrega, como no deploy da Hostinger | — |

Testes e cobertura (o processo de trabalho está em `CLAUDE.md` na raiz do repositório: sempre com TDD, cobertura mínima de 60%):

```bash
npm test            # back end, front end no navegador (Chromium pelo Playwright) e lógica do front end
npm run test:backend  # só o back end, sem navegador
npm run cobertura   # os mesmos testes medindo a cobertura; falha abaixo de 60% das linhas
```

Para rodar os mesmos testes num MySQL de verdade, aponte `TESTE_MYSQL_URL` para um servidor (o usuário precisa poder criar bancos `relato_teste_*`; cada arquivo de teste cria o seu e apaga no fim):

```bash
TESTE_MYSQL_URL=mysql://usuario:senha@127.0.0.1:3306 npm test
```

Os testes do front end precisam do Playwright com o Chromium instalado (`npm install --no-save playwright` e `npx playwright install chromium`).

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
- **Identificação do motorista pelo celular:** não há senha. Cada celular gera uma chave aleatória na primeira vez, e o servidor guarda só o hash dela. Só o celular que enviou o relato vê o andamento, responde as perguntas e corrige os dados; saber a matrícula não basta. Se o motorista limpar os dados do navegador ou trocar de celular, perde o acesso aos relatos antigos pelo app (a oficina continua vendo tudo no painel). Relatos gravados antes da chave seguem visíveis pela matrícula.
- **PIN único do painel,** sem usuário individual nem registro de quem alterou cada relato.
- **Sem política de retenção** dos áudios. Depende do parecer de LGPD (questão 13).
- **Sem backup automático:** copie a pasta `data/` regularmente.
- **Robô do Auto.Sky pelo teclado:** sem API, o lançamento depende da tela do SIGA não mudar (ordem do Tab, atalhos Alt+I e Alt+G) e de a janela do robô ficar logada e na tela Ordens de Serviço. Uma mudança de versão do SIGA pode exigir ajuste na `sequencia`.

## Segurança
- **Painel:** PIN com sessão em cookie `HttpOnly` e `SameSite=Strict` (com `Secure` no https). Depois de 5 PINs errados seguidos, o endereço fica bloqueado por 15 minutos (`LIMITE_PIN`). Sessões vencidas são apagadas.
- **Escritas na API:** só do próprio site (cabeçalho `Origin`) e só com corpo JSON. Isso barra formulários de outros sites.
- **Relatos novos:** no máximo 120 por endereço a cada 15 minutos (`LIMITE_RELATOS`), para ninguém encher o disco. O reenvio do mesmo relato não conta.
- **Arquivos e mídias:** o caminho é conferido contra a pasta (sem `..`), e endereço mal codificado dá 400.
- **Cabeçalhos:** `Content-Security-Policy` só com o próprio site, `X-Frame-Options`, `nosniff` e `no-referrer`. Nada de `innerHTML` no front end.
- **Planilha (CSV):** células que começam com `=`, `+`, `-` ou `@` são neutralizadas.

## Front end e back end
O app é dividido em duas partes, cada uma na sua pasta.

### Front end (`frontend/`): o que roda no navegador do celular e do computador da oficina
- **JavaScript puro, sem framework,** em módulos ES:
  - `app.js`: o app do motorista (conversa, gravação do áudio, foto, fila sem sinal, perguntas da oficina);
  - `painel.js`: o painel da oficina (relatos, análise da IA, indicadores, lançamento no Auto.Sky);
  - `js/util.js`: a lógica sem tela, testada direto no Node;
  - `sw.js`: o service worker, que guarda o app para abrir sem sinal.
- **HTML:** `index.html` (app) e `painel.html` (painel).
- **CSS:** `estilo.css` e `painel.css`.
- **Recursos do próprio navegador:**
  - IndexedDB: fila de relatos no celular;
  - MediaRecorder: áudio;
  - Canvas: reduzir a foto;
  - síntese de voz: ler as mensagens;
  - Fetch: falar com o servidor.
- **Web manifest e ícones:** permitem instalar o app na tela inicial.

### Back end (`backend/`): o que roda no computador da garagem
- **JavaScript (Node.js 22); a única dependência é o `mysql2`, carregada só quando o banco é MySQL:**
  - `banco.js`: banco SQLite (padrão) ou MySQL, escolhido pelas variáveis de ambiente;
  - `server.js`: rotas da API, http e https na mesma porta, regras do relato, indicadores e CSV;
  - `seguranca.js`: sessões do painel, limite de tentativas, chave do celular e origem;
  - `analise.js`: análise pela IA (OpenRouter ou n8n);
  - `transcricao.js`: fila de transcrição;
  - `autosky.js` e `autosky-robo.js`: lançamento da OS no Auto.Sky (o robô usa o Playwright);
  - `certificado.js`, `importar-frota.js` e `ip-celular.js`: apoio.
- **SQL:** SQLite embutido no Node (`node:sqlite`) no computador da garagem, ou MySQL (ex.: o da Hostinger). A senha do MySQL fica nas variáveis de ambiente do painel da hospedagem, nunca no Git.
- **Python:** `transcrever.py`, transcrição local com o Whisper.
- **JSON:** configuração, na pasta `config/`.
- **Batch do Windows:** o `iniciar.bat` liga o servidor.

### Como os dois conversam
O front end chama a API JSON do back end (`/api/...`).
- **Motorista:** se identifica pela matrícula e pela chave do celular.
- **Painel:** usa a sessão aberta com o PIN.

## Arquivos
```
app-motorista/
├── backend/               servidor Node
│   ├── banco.js           banco SQLite (padrão) ou MySQL, com as tabelas
│   ├── server.js          rotas HTTP e regras do relato
│   ├── seguranca.js       sessões do painel, limite de tentativas, chave do celular, origem
│   ├── transcricao.js     fila de transcrição dos áudios (relato e respostas)
│   ├── transcrever.py     transcrição local (Whisper, via faster-whisper)
│   ├── analise.js         análise do relato pela IA (OpenRouter direto ou webhook do n8n)
│   ├── autosky.js         fila de lançamento da OS no Auto.Sky (aprovação no painel)
│   ├── autosky-robo.js    robô que preenche a OS pelo teclado e confere pelos prints
│   ├── certificado.js     gera o certificado https da rede local
│   ├── importar-frota.js  importa a lista da frota do Auto.Sky
│   └── ip-celular.js      escolhe o IP que os celulares devem usar
├── frontend/              o que o navegador carrega
│   ├── index.html, app.js app do motorista
│   ├── painel.html, painel.js, painel.css  painel da oficina
│   ├── js/util.js         lógica sem tela (testada direto no Node)
│   ├── sw.js              funcionamento sem sinal
│   └── manifest.webmanifest, icone*  instalação na tela inicial
├── demo/                  Auto.Sky simulado e iniciar-demo.bat, para demonstrar o robô
├── n8n/                   fluxos do n8n (OpenRouter, OpenAI e Ollama) e instruções
├── config/                tipos de defeito, defeitos simples, carros
├── iniciar.bat            inicia tudo no Windows com dois cliques
└── test/
    ├── backend/           testes do servidor (node --test)
    └── frontend/          app e painel no Chromium (com cobertura), service worker e lógica
```
