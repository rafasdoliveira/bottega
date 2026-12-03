# ADR-012 · Separar o painel da plataforma do aplicativo das lojas

- **Situação:** aceita
- **Data:** 2026-12-03
- **Decisores:** responsável pelo produto
- **Relacionadas:** SPEC-009, SPEC-010, SPEC-011, ADR-007, ADR-008

## Contexto

O dono do Bottega precisa de um painel para cadastrar clientes, controlar planos e cobrança e acompanhar indicadores. Esse painel enxerga todos os tenants, enquanto o aplicativo das lojas, pelo ADR-008, só enxerga o tenant da sessão. Se as duas coisas dividirem login, tokens e conexão ao banco, uma falha de permissão no aplicativo das lojas pode dar acesso a dados de todas as empresas.

## Decisão

- **Frontend:** o painel é um aplicativo React separado (backoffice), com a mesma stack do ADR-006, publicado num endereço diferente do aplicativo das lojas.
- **API:** a mesma API NestJS atende o painel num módulo próprio, com todas as rotas no prefixo `/platform`.
- **Identidade:** os administradores da plataforma ficam em `platform_users`, separados dos usuários das empresas. O login é `/platform/auth/login`, e o token tem `aud: "platform"`. Os guards das rotas `/platform` aceitam só esse público; os das rotas das lojas, só `aud: "store"`. O refresh token do painel usa um cookie próprio, restrito ao caminho `/platform/auth`.
- **Banco:** as rotas `/platform` usam um pool de conexões próprio, com um papel que tem leitura das tabelas da plataforma e só leitura agregada das tabelas operacionais (por views de contagem). Esse papel não altera dados operacionais dos clientes.
- Toda operação de escrita do painel grava uma linha em `platform_audit_log`.

## Alternativas consideradas

- **Uma área de administração dentro do aplicativo das lojas, por papel:** menos código, mas o mesmo login e o mesmo token dariam acesso aos dois mundos, e um erro de papel exporia todos os clientes.
- **Uma API separada para o painel:** isolamento total, mas duplica autenticação, acesso ao banco e deploy, sem ganho proporcional neste tamanho de projeto.

## Consequências

- **Ganhamos:** um token das lojas nunca abre rotas da plataforma, e vice-versa. O acesso que atravessa tenants fica restrito a um módulo, a um papel de banco e a uma trilha de auditoria.
- **Pagamos:** dois aplicativos de frontend para manter e publicar, dois fluxos de login e um segundo papel de banco a configurar.
- **Rever quando:** o painel crescer a ponto de pedir deploy ou escala independentes; nesse caso, separar também a API.
- **Regra no código:** módulo `platform` da API e seus guards; o aplicativo backoffice; os papéis de banco nos scripts SQL; SPEC-009 CA-9 e CA-10, SPEC-011 CA-9.

---

Conferência antes de aceitar:

- [ ] O contexto se entende sem ter participado da conversa
- [ ] Há pelo menos uma alternativa real, com o motivo da recusa
- [ ] Há pelo menos uma consequência negativa
- [ ] A decisão diz onde é verificada (teste, lint, hook, AGENTS.md)
