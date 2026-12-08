@echo off
chcp 65001 >nul
title Relato de defeito - DEMONSTRACAO com Auto.Sky simulado
cd /d "%~dp0.."

rem Demonstracao do robo do Auto.Sky SEM o sistema real:
rem  - abre o Auto.Sky simulado numa janela separada (demo\autosky-simulado.js);
rem  - o robo usa a configuracao demo\autosky-demo.json e um perfil do navegador so da demonstracao;
rem  - a leitura da tela e feita pelo proprio simulador (sem IA paga e sem internet).
rem O resto (app do motorista, painel, IA das perguntas) funciona como no iniciar.bat.

start "Auto.Sky SIMULADO" node demo\autosky-simulado.js
set "AUTOSKY_CONFIG=%~dp0autosky-demo.json"
set "AUTOSKY_VISAO_URL=http://localhost:5680/api/v1/chat/completions"
set "AUTOSKY_PERFIL=%~dp0..\autosky-perfil-demo"

echo.
echo  DEMONSTRACAO: o robo vai lancar as OS no Auto.Sky SIMULADO, nao no sistema real.
echo  No painel, clique em "Abrir Auto.Sky do robo" e deixe a janela aberta.
echo.
call iniciar.bat
