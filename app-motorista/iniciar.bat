@echo off
chcp 65001 >nul
title Relato de defeito
cd /d "%~dp0"

rem ===== Configuracao =====
rem Para fixar o endereco dos celulares, escreva o IP deste computador na linha abaixo,
rem por exemplo: set "IP_CELULAR=192.168.0.50"   (deixe vazio para descobrir sozinho)
set "IP_CELULAR="

rem Analise do relato pela IA (perguntas ao motorista), direto pela API do OpenRouter.
rem A chave e pedida na primeira vez e guardada em chave-openrouter.txt (fora do GitHub).
rem Provedor, endereco e modelo da IA (veja os modelos em https://openrouter.ai/models):
set "LLM_PROVEDOR=openrouter"
set "LLM_BASE_URL=https://openrouter.ai/api/v1"
set "LLM_MODELO=deepseek/deepseek-v4.1-flash"

rem Opcional: usar um fluxo do n8n no lugar do OpenRouter direto. Cole aqui o endereco
rem de producao do webhook (Production URL); vazio = usa o OpenRouter direto.
set "ANALISE_WEBHOOK="
rem Se o webhook do n8n usar autenticacao por cabecalho (Header Auth), escreva o segredo abaixo.
rem O servidor manda "Authorization: Bearer <segredo>".
set "ANALISE_WEBHOOK_TOKEN="

rem Robo que lanca a OS no Auto.Sky depois da aprovacao no painel. Fica ligado quando existe
rem o arquivo config\autosky.json (copie de config\autosky.exemplo.json; veja o README).
rem A IA abaixo le os prints da tela do Auto.Sky para conferir o preenchimento (precisa ver imagens).
set "AUTOSKY_MODELO_VISAO=google/gemini-2.5-flash"
rem =========================


echo.
echo  ==========================================
echo    Relato de defeito (servidor)
echo  ==========================================
echo.

rem 1. Verifica o Node.js
where node >nul 2>nul
if errorlevel 1 (
  echo  [ERRO] O Node.js nao esta instalado.
  echo  Baixe a versao LTS em https://nodejs.org, instale e rode este arquivo de novo.
  echo.
  start "" https://nodejs.org
  pause
  exit /b 1
)
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=5)?0:1)"
if errorlevel 1 (
  for /f %%v in ('node --version') do echo  [ERRO] Node.js %%v instalado. E preciso a versao 22.5 ou mais nova.
  echo  Atualize em https://nodejs.org e rode este arquivo de novo.
  echo.
  pause
  exit /b 1
)

rem 2. PIN do painel da oficina (pedido so na primeira vez e guardado em pin-painel.txt)
if not defined PAINEL_PIN (
  if exist pin-painel.txt set /p PAINEL_PIN=<pin-painel.txt
)
if not defined PAINEL_PIN (
  echo  Primeira vez: defina o PIN que a oficina vai usar para entrar no painel.
  set /p PAINEL_PIN= PIN do painel: 
)
if not defined PAINEL_PIN (
  echo  [ERRO] O PIN nao pode ficar vazio.
  pause
  exit /b 1
)
if not exist pin-painel.txt (
  >pin-painel.txt echo %PAINEL_PIN%
  echo  PIN guardado em pin-painel.txt. Para trocar, apague esse arquivo e rode de novo.
)

rem 2b. Chave do OpenRouter para a analise do relato pela IA (pedida so na primeira vez)
if defined ANALISE_WEBHOOK goto :fim_chave
if not defined OPENROUTER_API_KEY (
  if exist chave-openrouter.txt set /p OPENROUTER_API_KEY=<chave-openrouter.txt
)
if defined OPENROUTER_API_KEY goto :guardar_chave
echo.
echo  Analise do relato pela IA: a IA confere o relato e faz perguntas ao motorista.
echo  Cole a chave da API do OpenRouter (comeca com sk-or-) e aperte Enter.
echo  Para usar sem a IA, so aperte Enter.
set /p OPENROUTER_API_KEY= Chave do OpenRouter: 
if not defined OPENROUTER_API_KEY set "OPENROUTER_API_KEY=nenhuma"
:guardar_chave
if not exist chave-openrouter.txt (
  >chave-openrouter.txt echo(%OPENROUTER_API_KEY%
  echo  Chave guardada em chave-openrouter.txt. Para trocar, apague esse arquivo e rode de novo.
)
if /i "%OPENROUTER_API_KEY%"=="nenhuma" set "OPENROUTER_API_KEY="
:fim_chave

rem 3. Transcricao dos audios (Whisper local, via Python + faster-whisper)
if /i "%TRANSCRICAO%"=="off" goto :enderecos
set "PYTHON="
for /f "delims=" %%p in ('py -3 -c "import sys;print(sys.executable)" 2^>nul') do set "PYTHON=%%p"
if not defined PYTHON for /f "delims=" %%p in ('python -c "import sys;print(sys.executable)" 2^>nul') do set "PYTHON=%%p"
if not defined PYTHON (
  echo  [AVISO] Python nao encontrado: os audios serao guardados, mas nao transcritos.
  echo  Para transcrever, instale o Python 3.10 ou mais novo pelo site https://www.python.org/downloads/
  echo  marcando a opcao "Add python.exe to PATH", e rode este arquivo de novo.
  echo.
  set "TRANSCRICAO=off"
  goto :enderecos
)
"%PYTHON%" -c "import sys;sys.exit(0 if sys.version_info>=(3,9) else 1)"
if errorlevel 1 (
  echo  [AVISO] O Python instalado e antigo. Instale o 3.10 ou mais novo para transcrever os audios.
  echo.
  set "TRANSCRICAO=off"
  goto :enderecos
)
"%PYTHON%" -c "import faster_whisper" 2>nul
if errorlevel 1 (
  echo  Instalando a transcricao de audio. Isso acontece so na primeira vez e pode levar alguns minutos...
  "%PYTHON%" -m pip install --upgrade faster-whisper
  if errorlevel 1 (
    echo  [AVISO] Nao foi possivel instalar a transcricao. Os audios serao guardados sem texto.
    echo.
    set "TRANSCRICAO=off"
    goto :enderecos
  )
  echo.
  echo  Na primeira transcricao o modelo de voz, de cerca de 500 MB, e baixado da internet.
  echo.
)
echo  Transcricao de audio: ativa, rodando neste computador.

:enderecos

rem 3b. Robo do Auto.Sky (so com config\autosky.json): instala o Playwright na primeira vez.
rem Ele usa o Microsoft Edge ja instalado no Windows, sem baixar outro navegador.
if defined AUTOSKY_CONFIG goto :autosky_instalar
if not exist config\autosky.json goto :fim_autosky
:autosky_instalar
node -e "require('playwright')" >nul 2>nul
if not errorlevel 1 goto :autosky_ok
echo  Instalando o robo do Auto.Sky. Isso acontece so na primeira vez...
set "PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1"
call npm install --no-save --no-audit --no-fund playwright@1
if errorlevel 1 (
  echo  [AVISO] Nao foi possivel instalar o robo do Auto.Sky. A OS continua sendo registrada a mao.
  goto :fim_autosky
)
:autosky_ok
echo  Robo do Auto.Sky: ligado. No painel, use "Abrir Auto.Sky do robo" para fazer o login.
:fim_autosky

rem 4. Endereco para os celulares
set "PORTA=%PORT%"
if not defined PORTA set "PORTA=3000"
if not defined IP_CELULAR for /f "delims=" %%i in ('node backend\ip-celular.js') do if not defined IP_CELULAR set "IP_CELULAR=%%i"
echo.
if not defined IP_CELULAR goto :sem_rede
set "ENDERECO_CELULAR=https://%IP_CELULAR%:%PORTA%"
>endereco-celular.txt echo %ENDERECO_CELULAR%
echo %ENDERECO_CELULAR%| clip
echo  ##############################################################
echo  #
echo  #   ENDERECO PARA O CELULAR  - no mesmo Wi-Fi da garagem:
echo  #
echo  #        %ENDERECO_CELULAR%
echo  #
echo  #   Na primeira vez, toque em Avancado e depois em Continuar.
echo  #   O endereco ja foi copiado: e so colar num WhatsApp ou e-mail.
echo  #
echo  ##############################################################
echo.
echo  Se o celular nao abrir o endereco:
echo   1. Confira se o celular esta no MESMO Wi-Fi deste computador, e nao numa rede de visitantes.
echo   2. No Windows, em Configuracoes ^> Rede, deixe esta rede como "Privada".
echo   3. Se o Windows perguntou sobre o Node.js na rede, ele precisa estar permitido.
echo   4. Se este computador tiver mais de uma rede, fixe o IP certo na linha IP_CELULAR no topo deste arquivo.
goto :aviso_final

:sem_rede
echo  [AVISO] Nenhuma rede encontrada. Conecte este computador ao Wi-Fi ou ao cabo de rede
echo  da garagem e rode este arquivo de novo para os celulares poderem acessar.

:aviso_final
echo.
echo  Painel da oficina neste computador: http://localhost:%PORTA%/painel
if defined ANALISE_WEBHOOK (
  echo  Analise do relato pela IA: webhook do n8n em %ANALISE_WEBHOOK%
) else if defined OPENROUTER_API_KEY (
  echo  Analise do relato pela IA: OpenRouter, modelo %LLM_MODELO%
) else (
  echo  Analise do relato pela IA: desligada. Para ligar, apague o arquivo chave-openrouter.txt
  echo  e rode este arquivo de novo para colar a chave do OpenRouter.
)
echo  Para desligar o servidor, feche esta janela ou aperte Ctrl+C.
echo  --------------------------------------------------------------
echo.

rem 5. Abre o painel no navegador e inicia o servidor
start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep 2; Start-Process 'http://localhost:%PORTA%/painel'"
node --disable-warning=ExperimentalWarning backend\server.js

echo.
echo  O servidor parou.
pause
