@echo off
chcp 65001 >nul
title Sajotur - Relato de defeito
cd /d "%~dp0"

echo.
echo  ==========================================
echo    Sajotur - Relato de defeito (servidor)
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

rem 3. Mostra os enderecos
echo.
echo  App do motorista neste computador:  http://localhost:3000
echo  Painel da oficina:                  http://localhost:3000/painel
echo.
echo  Celulares no mesmo Wi-Fi (sem audio enquanto nao houver https):
node -e "for (const l of Object.values(require('os').networkInterfaces()).flat()) if (l.family==='IPv4' && !l.internal) console.log('    http://' + l.address + ':3000')"
echo.
echo  Para desligar o servidor, feche esta janela ou aperte Ctrl+C.
echo  ------------------------------------------
echo.

rem 4. Abre o painel no navegador e inicia o servidor
start "" powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep 2; Start-Process 'http://localhost:3000/painel'"
node --disable-warning=ExperimentalWarning server.js

echo.
echo  O servidor parou.
pause
