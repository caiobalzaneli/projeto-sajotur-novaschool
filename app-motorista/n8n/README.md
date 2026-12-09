# Análise do relato pela IA, via n8n

> **O caminho principal agora é o servidor chamar o OpenRouter direto, sem o n8n.** Veja a seção "Análise do relato pela IA (OpenRouter)" no README do app. Use o n8n só se quiser montar o fluxo da IA por lá. Com `ANALISE_WEBHOOK` preenchido, o servidor usa o n8n no lugar do OpenRouter direto.

O servidor do app **não fala direto com nenhuma IA**. Quando chega um relato, ou quando o motorista responde às perguntas, ele chama um **webhook do n8n**. O fluxo do n8n usa a IA que você escolher e devolve a análise.

O que acontece com cada relato:
1. O áudio do motorista é transcrito no próprio computador do servidor, pelo Whisper local, como antes.
2. O servidor manda para o n8n **só texto**: carro e tipo do carro, tipo de defeito marcado, se pode seguir, km, local, texto escrito, transcrição do áudio e respostas anteriores. Não vão o áudio, a foto, o nome nem a matrícula do motorista.
3. A IA, no papel de mecânico chefe:
   - tira do relato o carro, o tipo de defeito e se o ônibus pode rodar, quando o motorista contou tudo no áudio;
   - confere se o relato bate com o tipo de defeito;
   - analisa o defeito e diz se o ônibus pode seguir viagem ou não;
   - devolve de 3 a 5 perguntas sobre o defeito, como "Acende alguma luz no painel?".
4. O motorista vê as perguntas no celular e responde por texto ou por áudio.
5. As respostas voltam para o n8n numa segunda análise, a final (`ANALISE_MAX_RODADAS`, padrão 2; a última não pergunta mais).
6. O painel mostra a conferência, o resumo pronto para a OS, as informações e pendências, a visão do mecânico e todas as perguntas e respostas.

Sem webhook configurado, ou com o n8n fora do ar, o app funciona como antes, só sem as perguntas. Relatos sem análise são tentados de novo a cada 2 minutos, se forem dos últimos 3 dias e ainda estiverem abertos.

## Fluxo pronto: OpenRouter (o escolhido)

O arquivo `fluxo-analise-openrouter.json` é um fluxo de 3 nós: **Webhook → HTTP Request para o OpenRouter → Responder ao webhook**. O OpenRouter dá acesso, com uma chave só, a modelos de várias empresas (OpenAI, Anthropic, Google, Meta, Qwen...). Para trocar de modelo, basta mudar o nome no fluxo.

O fluxo pede a "saída estruturada" (`response_format: json_schema`, `strict: true`) para a resposta vir sempre no formato que o app espera. Também usa `provider.require_parameters: true`, para o OpenRouter só mandar o pedido a provedores que aceitam esse formato.

> O fluxo foi montado no formato de exportação do n8n, mas **ainda não foi importado num n8n de verdade**. Se algum nó vier com erro, confira os campos com a tabela "O que o webhook recebe" abaixo.

1. **Crie uma chave** em https://openrouter.ai → Keys e coloque crédito na conta (Credits).
2. **No n8n:** Credentials → New → **Header Auth**, com:
   - nome `Authorization`;
   - valor `Bearer <sua-chave-do-openrouter>`.

   A chave fica no n8n, não no app nem no GitHub.
3. **Importe o fluxo:** Workflows → Import from File → `fluxo-analise-openrouter.json`.
4. **No nó "OpenRouter":**
   - em Credential, escolha a credencial criada;
   - no corpo (JSON), troque o modelo `openai/gpt-4o-mini` se quiser outro. Escolha em https://openrouter.ai/models um modelo que aceite **structured outputs**. Modelos maiores fazem perguntas melhores e custam mais por relato.
5. **Ative o fluxo** (Active) e copie a **Production URL** do nó "Relato chegou", por exemplo `http://localhost:5678/webhook/relato-defeito`.
6. **No `iniciar.bat`:** cole o endereço na linha `set "ANALISE_WEBHOOK="` e reinicie o servidor.

**Teste:** mande um relato com o tipo "Freio", sem dizer qual roda. Em segundos, depois da transcrição do áudio, o celular deve mostrar a pergunta, e o painel, a análise.

**Custo:** cada relato gera de 1 a 5 chamadas, uma por rodada, com o texto do relato e as instruções (cerca de 2 a 4 mil tokens por chamada). O preço de cada modelo aparece na página dele no OpenRouter. Acompanhe o gasto em openrouter.ai → Activity e defina um limite na chave, se quiser.

**LGPD:** o texto do relato vai para o OpenRouter e para a empresa dona do modelo, fora da empresa. Não vão nome, matrícula, áudio nem foto. Mesmo assim, inclua isso no parecer do jurídico ou do DPO (questão 13). Em openrouter.ai → Settings → Privacy, dá para bloquear provedores que guardam ou usam os dados para treinar modelos.

## Alternativa: OpenAI direto

O arquivo `fluxo-analise-openai.json` faz o mesmo chamando a OpenAI direto, com uma chave da OpenAI: **Webhook → HTTP Request para a OpenAI → Responder ao webhook**. Ele usa a "saída estruturada" da OpenAI, com `response_format: json_schema` e `strict: true`, para a resposta vir sempre no formato que o app espera.

> O fluxo foi montado no formato de exportação do n8n, mas **ainda não foi importado num n8n de verdade**. Se algum nó vier com erro, confira os campos com a tabela "O que o webhook recebe" abaixo.

1. **Crie uma chave da API** em https://platform.openai.com → API keys. A conta precisa de crédito.
2. **No n8n:** Credentials → New → **OpenAI**, e cole a chave. A chave fica no n8n, não no app nem no GitHub.
3. **Importe o fluxo:** Workflows → Import from File → `fluxo-analise-openai.json`.
4. **No nó "OpenAI":**
   - em Credential, escolha a credencial criada;
   - no corpo (JSON), troque o modelo `gpt-4o-mini` se quiser outro. Modelos maiores fazem perguntas melhores e custam mais por relato.
5. **Ative o fluxo** (Active) e copie a **Production URL** do nó "Relato chegou", por exemplo `http://localhost:5678/webhook/relato-defeito`.
6. **No `iniciar.bat`:** cole o endereço na linha `set "ANALISE_WEBHOOK="` e reinicie o servidor.

**Teste:** mande um relato com o tipo "Freio", sem dizer qual roda. Em segundos, depois da transcrição do áudio, o celular deve mostrar a pergunta, e o painel, a análise.

**Custo:** cada relato gera de 1 a 5 chamadas, uma por rodada, com o texto do relato e as instruções (cerca de 2 a 4 mil tokens por chamada). Confira o preço do modelo escolhido na página de preços da OpenAI e acompanhe o gasto em platform.openai.com → Usage.

**LGPD:** o texto do relato vai para a OpenAI, fora da empresa. Não vão nome, matrícula, áudio nem foto. Mesmo assim, inclua isso no parecer do jurídico ou do DPO (questão 13).

## Alternativa: Ollama (IA local, gratuita)

O arquivo `fluxo-analise-ollama.json` faz o mesmo com uma IA rodando no próprio computador: **Webhook → HTTP Request para o Ollama → Responder ao webhook**. Nada sai da empresa, mas as perguntas tendem a ser piores e mais lentas.

O arquivo `fluxo-analise-ollama.json` é um fluxo de 3 nós: **Webhook → HTTP Request para o Ollama → Responder ao webhook**.

> O fluxo foi montado no formato de exportação do n8n, mas **ainda não foi importado num n8n de verdade**. Se algum nó vier com erro, confira os campos com a tabela "O que o webhook recebe" abaixo.

1. **Instale o Ollama** (https://ollama.com) no computador do n8n e baixe um modelo bom em português. Por exemplo:
   ```bash
   ollama pull qwen2.5:7b
   ```
   - Sem placa de vídeo, cada análise pode levar de 30 segundos a alguns minutos.
   - Com placa de vídeo de 12 GB ou mais, um modelo maior, como `qwen2.5:14b`, faz perguntas melhores.
2. **No n8n:** Workflows → Import from File → `fluxo-analise-ollama.json`.
3. No nó **"Ollama (IA local)"**, troque o nome do modelo (`qwen2.5:7b`) se baixou outro. Se o Ollama estiver em outro computador, troque também o endereço `http://localhost:11434`.
4. **Ative o fluxo** (Active) e copie a **Production URL** do nó "Relato chegou", por exemplo `http://localhost:5678/webhook/relato-defeito`.
5. **No `iniciar.bat`:** cole o endereço na linha `set "ANALISE_WEBHOOK="` e reinicie o servidor.

**Teste:** mande um relato com o tipo "Freio", sem dizer qual roda. Em até alguns minutos, o celular deve mostrar a pergunta, e o painel, a análise.

### Proteger o webhook (recomendado)
1. No nó "Relato chegou", em Authentication, escolha **Header Auth**.
2. Crie a credencial com:
   - nome `Authorization`;
   - valor `Bearer <um-segredo-seu>`.
3. No `iniciar.bat`, coloque o mesmo segredo, sem o "Bearer", em `set "ANALISE_WEBHOOK_TOKEN="`.

## Usar outra IA no n8n (Gemini, Claude...)
Troque o nó do Ollama pelo nó de chat da IA escolhida. Ele deve receber:
- **sistema:** `{{ $json.body.instrucoes }}`;
- **usuário:** `{{ $json.body.pedido }}`.

A resposta precisa estar no formato de `{{ $json.body.esquema }}`. Se o nó tiver "saída estruturada" ou "JSON schema", use esse esquema. Se não tiver, acrescente às instruções: "Responda só com um JSON neste formato: …".

**Atenção:** com uma IA na nuvem, o texto do relato sai da empresa. Confira com o jurídico ou o DPO (LGPD).

## O que o webhook recebe (POST, JSON)
| Campo | Conteúdo |
|---|---|
| `instrucoes` | Papel e regras do mecânico chefe (o "prompt de sistema") |
| `pedido` | O relato em texto, com as perguntas e respostas anteriores |
| `esquema` | JSON Schema do formato de resposta esperado |
| `relato_id`, `carro`, `categoria` | Para registro ou filtros no n8n |
| `rodada`, `max_rodadas`, `ultima_rodada` | Rodada atual. Na última, a IA não deve perguntar mais nada |

## O que o webhook deve devolver
O objeto da análise no formato do `esquema`, com estes campos:
- `dados_relato`, com `carro` (como o motorista disse; vazio se não disse) e `pode_seguir` (sim, nao ou nao_disse);
- `coerente`, `divergencia`, `categoria_sugerida`;
- `analise_mecanica`, `causas_provaveis`, `inspecionar`;
- `risco` (baixo, medio ou alto), `alerta_seguranca`;
- `veredito_pode_seguir` (sim ou nao), `motivo_veredito` (para a oficina) e `mensagem_motorista` (o que o motorista lê no celular);
- `informacoes_os`, com sistema, componente, localização, sintoma, quando ocorre, desde quando e luzes do painel;
- `pendencias`;
- `perguntas`, uma lista de 3 a 5 `{ pergunta, motivo }`, vazia na análise final;
- `completo_para_os`, `resumo_os`.

Como o n8n devolve formatos diferentes conforme o nó, o servidor também aceita:
- a resposta do Ollama inteira, em `message.content`;
- a da OpenAI, em `choices[0].message.content`;
- `{ output: "..." }` dos agentes de IA;
- `{ text: "..." }`;
- uma lista com o objeto;
- o JSON entre ```` ```json ````.

**Limite de tempo:** o servidor espera até 5 minutos pela resposta. Para mudar, use `ANALISE_TEMPO_LIMITE`, em segundos.
