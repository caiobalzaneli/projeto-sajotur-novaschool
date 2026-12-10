# Memória do projeto

## Como trabalhar

- **Sempre resolver com TDD.** Todo bug, correção de segurança ou funcionalidade nova começa por um teste que falha e mostra o problema. Só depois vem o código que faz o teste passar, e por fim a limpeza com os testes verdes. No commit, diga qual teste cobre a mudança.
- **Cobertura mínima de 60%** das linhas do app (`app-motorista`), somando back end e front end. Confira com `npm run cobertura` dentro de `app-motorista`. O comando falha abaixo de 60%.
- Responder ao usuário em português do Brasil.

## Estrutura do app (`app-motorista`)

- `backend/`: servidor Node (HTTP, banco SQLite ou MySQL em `banco.js`, regras do relato, IA, transcrição, robô do Auto.Sky).
- `frontend/`: o que o navegador carrega (app do motorista e painel da oficina). A lógica sem tela fica em `frontend/js/` e é testada direto no Node.
- `test/backend/` e `test/frontend/`: testes com `node:test`. Os do front end abrem o app no Chromium pelo Playwright e medem a cobertura do código que roda no navegador.

## Regras que não mudam

- Não colocar o logo nem o nome da empresa no GitHub (código, commits, PRs, capturas de tela).
- Dados da frota, chaves e PIN ficam fora do Git: `config/frota.json`, `config/autosky.json`, `chave-openrouter.txt`, `pin-painel.txt`, `marca/`, `autosky-perfil*/`, `certificado/`, `data/`.
- Só texto vai para a IA de análise: nome, matrícula, áudio e foto não saem da empresa.
- Commit, push e merge só com autorização explícita do usuário.
