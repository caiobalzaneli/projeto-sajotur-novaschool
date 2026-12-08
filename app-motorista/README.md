# App do motorista · Relato de defeito (protótipo)

Protótipo da etapa **G1 · Relato do defeito** do TO-BE do Projeto Sajotur (candidata C).
O motorista relata o defeito pelo celular e a oficina recebe o relato num painel, onde registra a OS aberta no Auto.Sky.

**Escopo desta versão (decidido em 08/12/2026):**
- Web app instalável (PWA): abre pelo navegador e pode ser fixado na tela inicial, sem loja de aplicativos.
- Servidor local, com dados num arquivo SQLite na rede da Sajotur.
- Só captura: **sem IA**. A interpretação do relato e o agente A1 (pré-OS automática no Auto.Sky) ficam para uma próxima versão.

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

**Oficina** (`/painel`, protegido por PIN)
- Lista de relatos com áudio, foto e as etiquetas "Segurança", "Não pode seguir", "Incompleto" e "Sugestão: defeito simples".
- Registro da situação e do **número da OS no Auto.Sky**.
- Indicadores da candidata C:
  - relatos completos;
  - tempo do relato até a OS (mediana);
  - relatos sugeridos como defeito simples.
- Exportação para Excel (CSV com `;`, pronto para abrir no Excel em português).

### Regras e hipóteses (a validar)
| Regra | Onde ajustar | Pendência |
|---|---|---|
| **Sugestão de defeito simples (D3):** o tipo de defeito está na lista de simples **e** o ônibus pode seguir. Freio, direção, pneu, suspensão e motor nunca entram. É só uma sugestão; o chefe de oficina decide. | `config/defeitos-simples.json` (hoje: lâmpada, limpador, banco) | Questão 16 |
| **Relato completo:** tem carro, tipo de defeito, áudio ou texto, e a resposta sobre seguir viagem. | `server.js`, função `estaCompleto` | Questão 11 |
| **Tipos de defeito** | `config/categorias.json` | Validar com a oficina |
| **Lista de carros** (sugestões no campo "Carro") | `config/veiculos.json`, por exemplo `["094", "103", "105", "134"]` | Exportar a frota do Auto.Sky |

## Como rodar

Requisito: **Node.js 22.5 ou mais novo**. Não precisa instalar nenhum pacote.

### No Windows: clique duas vezes em `iniciar.bat`
O `iniciar.bat` faz tudo sozinho:
1. Confere se o Node.js está instalado e na versão certa. Se não estiver, abre o site para baixar.
2. Na primeira vez, pede o PIN do painel e o guarda em `pin-painel.txt`. Para trocar o PIN, apague esse arquivo. Use só números e letras.
3. Mostra os endereços para os celulares do mesmo Wi-Fi.
4. Abre o painel no navegador e inicia o servidor. Para desligar, feche a janela.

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
| `PORT` | Porta do servidor | `3000` |
| `DATA_DIR` | Pasta do banco (`relatos.db`) e dos arquivos de áudio e foto | `app-motorista/data` |
| `PAINEL_PIN` | PIN do painel (sem ele, o painel fica desativado) | — |
| `TLS_CERT` e `TLS_KEY` | Certificado e chave para servir em https | — |

Testes:

```bash
npm test
```

### Importante: celulares precisam de https
O navegador só libera **microfone, modo offline e instalação na tela inicial** em conexão segura (https) ou em `localhost`.
Pela rede da garagem em `http://`, o app abre, mas só aceita texto e foto, e avisa isso ao motorista.
Para o piloto, sirva o app em https, com um certificado próprio (`TLS_CERT` e `TLS_KEY`) ou atrás de um servidor que já tenha https.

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
├── config/                tipos de defeito, defeitos simples, carros
├── public/
│   ├── index.html, app.js app do motorista
│   ├── painel.html, painel.js, painel.css  painel da oficina
│   ├── sw.js              funcionamento sem sinal
│   └── manifest.webmanifest, icone*  instalação na tela inicial
└── test/                  testes automáticos (node --test)
```
