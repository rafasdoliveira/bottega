# ADR-013 · Permitir que os agentes de IA enviem branches de trabalho e abram PRs, com confirmação

- **Situação:** aceita
- **Data:** 2026-12-03
- **Decisores:** responsável pelo produto
- **Relacionadas:** ADR-002 (substitui o item de push), ADR-003, #1

## Contexto

O ADR-002 proibiu o push aos agentes de IA nas três ferramentas (Claude Code, Codex e Gemini CLI). Ao fim de cada tarefa, o agente entrega ao dono os comandos de `git push` e `gh pr create` para rodar à mão. Com várias entregas ao mesmo tempo, como os 11 PRs das specs aprovadas em 2026-12-03, isso vira trabalho manual repetitivo e sujeito a erro de digitação. A abertura de PR já era permitida com confirmação; o que travava o fluxo era só o push. O risco que a proibição evitava é o push que reescreve ou altera histórico compartilhado: force push e push direto na `main` e na `develop`.

## Decisão

- O agente pode enviar uma branch de trabalho (`git push -u origin <branch>`) e abrir o PR, pedindo confirmação a cada vez, nas três ferramentas.
- O agente sempre informa o nome da branch. Continuam bloqueados: push sem branch explícita (`git push`, `git push origin`, `HEAD`), que dependeria da branch atual; force push (`--force`, `--force-with-lease`, `-f` e flags curtas combinadas, refspec com `+`); `--mirror`, `--all`, `--delete` e `--no-verify`; e o push para `main` e `develop`, inclusive por `refs/heads/...`. A `develop` e a `main` só mudam por PR.
- O hook `pre-push` continua conferindo o nome da branch (ADR-005), e o PR segue o fluxo do `AGENTS.md`.
- O restante do ADR-002 continua valendo.

## Alternativas consideradas

- **Manter a proibição:** segura, mas cada entrega depende de o dono copiar e rodar comandos à mão.
- **Push sem confirmação:** mais rápido, mas uma branch errada chegaria ao GitHub sem ninguém ver.
- **Liberar todo push, inclusive force e `main`/`develop`:** reescrever histórico compartilhado é irreversível na prática, e a `develop` e a `main` deixariam de passar por PR.

## Consequências

- **Ganhamos:** o agente termina a tarefa com o PR aberto, e o dono só confirma.
- **Pagamos:** as regras de bloqueio ficam mais complexas e dependem do formato do comando. O Codex só casa prefixos, então cobre as formas mais comuns (`git push --force ...`, `git push origin main`), não todas, e deixa `git push` e `git push origin` sem branch só com confirmação; a proteção de branch no GitHub continua sendo a barreira final para a `main` e a `develop`.
- **Rever quando:** a proteção de branch no GitHub estiver configurada para `main` e `develop`, ou um push indevido de agente acontecer.
- **Regra no código:** `.claude/settings.json`, `.codex/rules/default.rules`, `.gemini/policies/project.toml`, `.gemini/settings.json`, `docs/agentes/ferramentas.md` e as seções "Agentes de IA", "6. Pull request" e "Não faça" do `AGENTS.md`.

---

Conferência antes de aceitar:

- [x] O contexto se entende sem ter participado da conversa
- [x] Há pelo menos uma alternativa real, com o motivo da recusa
- [x] Há pelo menos uma consequência negativa
- [x] A decisão diz onde é verificada (teste, lint, hook, AGENTS.md)
