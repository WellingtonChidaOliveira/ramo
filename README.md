# Ramo

Cliente git local para uso pessoal, com as funções principais de um cliente gráfico como o GitKraken.
Roda localmente e chama o `git` instalado na máquina. Nada sai do computador além do que o próprio git envia (fetch, pull, push e clone).

## O que faz

- **Grafo de commits** de todas as branches e tags, com colunas coloridas, rótulos de branch/tag e a linha "alterações não commitadas"
- **Stage**: por arquivo, tudo de uma vez, **por trecho (hunk)** ou **por linha** (clique nas linhas +/− do diff; Shift+clique marca um intervalo). Também tira do stage, descarta e apaga arquivos não rastreados
- **Commit**: resumo e descrição, amend (puxa a mensagem anterior), Ctrl+Enter, e **desfazer o último commit**
- **Branches**: checkout (inclusive de branch remota, criando a local que a rastreia), criar, renomear, apagar (local e remota), merge (com ou sem fast-forward), rebase
- **Commits** (clique direito): checkout com HEAD destacado, criar branch ou tag, cherry-pick, revert, reset soft/mixed/hard
- **Conflitos**: faixa de merge/rebase/cherry-pick em andamento; para cada arquivo, ficar com a versão "Atual" ou "Entrando", ou marcar como resolvido; depois Continuar ou Abortar
- **Remotos**: fetch (todos, com prune), pull (ff-only, merge ou rebase), push (com `-u` na primeira vez; force-with-lease no clique direito), adicionar remoto, enviar tag
- **Stash**: guardar (com arquivos não rastreados), aplicar, pop, apagar e ver os arquivos de cada stash
- **Rebase interativo** (clique direito num commit → "Rebase interativo dos commits depois deste"): reordenar (arrastar ou setas), renomear mensagem, juntar ao anterior (editando ou descartando a mensagem) e remover commits. Funciona com mudanças não commitadas (autostash); se parar em conflito, a faixa "rebase em andamento" oferece Continuar/Abortar
- **Blame**: botão no diff ou clique direito no arquivo. Mostra autor e idade de cada bloco de linhas (azul = antigo, verde = recente), e clicar abre o commit
- **Diff** de qualquer arquivo (pasta de trabalho, stage, commit, stash) e **histórico do arquivo** (segue renomeações)
- **Repositórios**: recentes, abrir por caminho, procurar repos na home, clonar, criar novo
- Busca de commits por mensagem, autor ou hash. O status se atualiza sozinho a cada 3 s e ao voltar para a janela

## Uso

Precisa de Node 22.18+ (roda TypeScript direto, sem compilar o servidor) e git.

```bash
npm install
npm run build      # build do front (dist/)
npm start          # servidor em http://localhost:8480
```

Para desenvolver, rode `npm run dev` e abra http://localhost:5180. O Vite serve a interface com recarga automática e a API na mesma porta. Para verificar o código, rode `npm test` e `npm run typecheck`.

### App para Mac

```bash
npm run app        # gera build/Ramo.app, instala em ~/Applications e cria o comando `ramo`
```

O app é uma janela nativa (Swift + WebKit) que sobe o servidor sozinho na porta 8481 e o encerra ao fechar, mesmo se o app travar. Ele usa o Node da sua shell (nvm ou Homebrew). Para forçar outro, use `RAMO_NODE=/caminho/do/node`.

Para abrir um repo direto nas alterações:
- `ramo .` no terminal, ou `ramo <pasta>` (subpasta também serve);
- arrastar a pasta para o ícone no Dock ou para a janela;
- ⌘O dentro do app.

Atalhos da janela: ⌘R recarrega, ⌘+ / ⌘− / ⌘0 mudam o tamanho do texto. O log do servidor fica em `~/Library/Logs/Ramo/server.log` (menu Visualizar). Depois de mudar o código, rode `npm run app` de novo e reabra o app.

A lista de repos abertos fica em `~/.config/ramo/repos.json` (variável `RAMO_LISTA`). A porta do `npm start` pode mudar com `RAMO_PORTA`.

## Segurança

- O servidor só aceita `Host` local (proteção contra DNS rebinding) e exige o cabeçalho `x-ramo: 1` em todo POST. Assim, outro site aberto no navegador não consegue disparar ações.
- Só roda git em repos que você abriu pela tela inicial.
- Os argumentos vão ao git como lista, sem shell. Nomes de ref e caminhos são validados para não virarem opções (`-x`).
- Ações destrutivas (reset hard, descartar, apagar branch ou stash, push forçado) sempre pedem confirmação.

## Estrutura

- `server/`: API HTTP (`http-api.ts`), leitura do git (`git-log`, `git-refs`, `git-status`, `git-diff`, `git-blame`), ações (`actions/`), rebase interativo (`interactive-rebase.ts`) e lista de repos (`repo-registry.ts`)
- `shared/`: tipos da API, parser de diff unificado e patch parcial por linha (usados pelos dois lados)
- `src/`: front em React. O grafo é calculado em `graph-layout.ts` e desenhado em `GraphCell.tsx`
