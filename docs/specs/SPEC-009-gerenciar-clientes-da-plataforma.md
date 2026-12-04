# SPEC-009 · Gerenciar clientes da plataforma

- **Situação:** aprovada
- **Dono:** responsável pelo produto
- **Data:** 2026-12-03
- **Issue:** —
- **Tipo:** feat
- **Área:** painel da plataforma / clientes (API e backoffice)
- **Origem:** conversa de definição do produto (2026-12-03)
- **ADRs relacionados:** ADR-007 (sessão e senhas), ADR-008 (isolamento com RLS), ADR-011 (convenção de status HTTP), ADR-012 (painel da plataforma separado)

## Problema

O Bottega atende várias empresas clientes, mas não existe forma de cadastrar uma empresa nova, criar seu primeiro acesso nem suspendê-la sem mexer direto no banco. Sem um painel próprio, o dono da plataforma depende de scripts SQL para operações do dia a dia, e nenhuma delas deixa registro de quem fez o quê.

Nesta spec, **cliente** é a empresa assinante do Bottega (o tenant), não o consumidor que compra na loja.

## Quem usa

- Administrador da plataforma: cadastra, edita, suspende, cancela e reativa clientes e cria o primeiro administrador de cada um.
- Não é usado pelos administradores nem pelos operadores das empresas clientes.
- Uso semanal ou eventual, em desktop.

## Contratos e integrações

O projeto ainda não tem API nem banco. Os endpoints e tabelas abaixo são contratos propostos, a criar nesta implementação; as tabelas são definidas em script SQL. O painel é um aplicativo separado do aplicativo das lojas, com login e sessão próprios, e a API atende suas rotas no prefixo `/platform` (ADR-012). A política de senha e a troca obrigatória da senha provisória seguem o ADR-007.

Situações do cliente (decidido em 2026-12-03):

- **`active`:** acesso normal.
- **`suspended`:** acesso bloqueado temporariamente (ex.: inadimplência), com motivo.
- **`cancelled`:** o cliente saiu; acesso bloqueado, com motivo e data (`cancelled_at`), e a geração de faturas para (SPEC-010). Pode ser reativado, mantendo os dados.
- Suspenso ou cancelado, nenhum usuário do cliente faz login nem usa a API das lojas (a SPEC-001 confere o status do tenant a cada requisição).
- Toda mudança de situação grava uma linha em `tenant_status_history` (situação anterior, nova, data e administrador), base dos indicadores da SPEC-011.

O primeiro administrador da plataforma é criado por um comando de linha da API (`create-platform-admin --email <e-mail>`), que grava o hash argon2id e exibe uma única vez uma senha provisória, trocada no primeiro login.

| Método | Caminho | Uso |
| ------ | ------- | --- |
| POST | `/platform/auth/login` | Autenticar o administrador da plataforma |
| POST | `/platform/auth/refresh` | Renovar o token de acesso do painel |
| POST | `/platform/auth/logout` | Encerrar a sessão do painel |
| GET | `/platform/auth/me` | Administrador autenticado |
| POST | `/platform/auth/change-password` | Trocar a senha; obrigatório no primeiro acesso com senha provisória |
| GET | `/platform/tenants?search=&status=` | Listar e pesquisar clientes por nome, CNPJ ou e-mail de contato |
| GET | `/platform/tenants/:id` | Detalhe do cliente: dados, lojas, usuários, plano e situação |
| POST | `/platform/tenants` | Cadastrar cliente, sua primeira loja e seu primeiro administrador |
| PATCH | `/platform/tenants/:id` | Editar os dados cadastrais |
| POST | `/platform/tenants/:id/suspend` | Suspender o acesso do cliente, com motivo |
| POST | `/platform/tenants/:id/cancel` | Cancelar o cliente, com motivo |
| POST | `/platform/tenants/:id/reactivate` | Reativar um cliente suspenso ou cancelado |
| POST | `/platform/tenants/:id/admins/:userId/reset-password` | Gerar nova senha provisória para um administrador do cliente |
| DB | `tenants` | Razão social, nome fantasia, CNPJ, e-mail e telefone de contato, status (`active`, `suspended`, `cancelled`), `cancelled_at` |
| DB | `tenant_status_history` | Cada mudança de situação do cliente, com data e autor |
| DB | `platform_users` | Administradores da plataforma, separados dos usuários das empresas |
| DB | `platform_audit_log` | Quem fez cada operação do painel, quando e em qual cliente |

## Critérios de aceite

- **CA-1** · Dado um administrador da plataforma autenticado, quando cadastrar um cliente com razão social, CNPJ válido, e-mail de contato, nome da primeira loja e nome e e-mail do primeiro administrador, então a API deverá responder `201`, criar o tenant com status `active`, a loja e o usuário administrador, e a tela deverá exibir uma única vez a senha provisória dele, com a ação “Copiar senha”.
- **CA-2** · Dado um cliente já cadastrado com um CNPJ, quando cadastrar outro cliente com o mesmo CNPJ, então a API deverá responder `409` e a tela deverá exibir “Já existe um cliente com este CNPJ”.
- **CA-3** · Dado um CNPJ com dígitos verificadores inválidos, quando tentar salvar o cliente, então a API deverá responder `400` e o campo deverá exibir “CNPJ inválido”.
- **CA-4** · Dado clientes cadastrados, quando pesquisar por parte do nome, pelo CNPJ ou pelo e-mail de contato, então a listagem deverá exibir somente os clientes correspondentes, com nome, CNPJ, plano (ou “—” sem assinatura), status e data de cadastro.
- **CA-5** · Dado um cliente ativo, quando o administrador da plataforma suspendê-lo informando o motivo, então o status deverá passar a `suspended`, e qualquer chamada dos usuários desse cliente à API das lojas, inclusive `POST /auth/login`, deverá receber `403` com a mensagem “O acesso desta empresa está suspenso. Entre em contato com o suporte.”.
- **CA-6** · Dado um cliente suspenso, quando o administrador da plataforma reativá-lo, então o status deverá voltar a `active` e os usuários do cliente deverão voltar a acessar sem nova senha.
- **CA-7** · Dado uma suspensão sem motivo, quando tentar confirmá-la, então a API deverá responder `400` e a tela deverá exibir “Informe o motivo da suspensão”.
- **CA-8** · Dado qualquer operação de cadastro, edição, suspensão, cancelamento, reativação ou nova senha, quando for concluída, então deverá ser gravada em `platform_audit_log` uma linha com o administrador da plataforma, a operação, o cliente e a data/hora, sem senha nem token.
- **CA-9** · Dado um usuário de uma empresa cliente, mesmo administrador, quando chamar qualquer rota `/platform`, então a API deverá responder `401`, e o login dele em `/platform/auth/login` deverá ser recusado com `401`.
- **CA-10** · Dado um administrador da plataforma autenticado, quando chamar uma rota do aplicativo das lojas (ex.: `GET /products`), então a API deverá responder `401`; o painel não acessa os dados comerciais dos clientes.
- **CA-11** · Dado que não existam clientes cadastrados, quando abrir a listagem, então deverá ser exibido “Nenhum cliente cadastrado” e a ação “Cadastrar cliente”.
- **CA-12** · Dado um cliente ativo, quando o administrador da plataforma cancelá-lo informando o motivo, então o status deverá passar a `cancelled`, com `cancelled_at` gravado, e qualquer chamada dos usuários desse cliente à API das lojas, inclusive o login, deverá receber `403` com a mensagem “O acesso desta empresa foi encerrado. Entre em contato com o suporte.”.
- **CA-13** · Dado um cancelamento sem motivo, quando tentar confirmá-lo, então a API deverá responder `400` e a tela deverá exibir “Informe o motivo do cancelamento”.
- **CA-14** · Dado um e-mail inexistente ou uma senha incorreta, quando chamar `POST /platform/auth/login`, então a API deverá responder `401` e a tela deverá exibir “E-mail ou senha incorretos”.
- **CA-15** · Dado um cliente suspenso e depois cancelado, quando consultar `tenant_status_history`, então deverão existir duas linhas, `active` → `suspended` e `suspended` → `cancelled`, cada uma com data e administrador.

## Fora de escopo

- Cadastro de cliente por autoatendimento (página pública de assinatura).
- Acessar o aplicativo das lojas como se fosse um usuário do cliente (impersonação).
- Ver ou alterar produtos, vendas, estoque ou caixa dos clientes.
- Exclusão física ou anonimização dos dados de cliente cancelado (LGPD): spec futura.
- Segundo fator (MFA) no login do painel: issue obrigatória antes de produção.
- Vários níveis de permissão entre administradores da plataforma.

## Riscos e perguntas

- Quem cria o primeiro administrador da plataforma? Decidido em 2026-12-03: um comando de linha da API, que exibe a senha provisória uma vez; a troca é obrigatória no primeiro login.
- O login do painel terá segundo fator (MFA)? Decidido em 2026-12-03: fora desta spec; é pré-requisito para ir a produção, com issue própria.
- Quais dados cadastrais do cliente são obrigatórios além dos do CA-1? Decidido em 2026-12-03: só os do CA-1; nome fantasia e telefone de contato são opcionais.
- Como o cliente chega a `cancelled`? Decidido em 2026-12-03: por `POST /platform/tenants/:id/cancel`, com motivo; reversível por `/reactivate`.
- O cancelamento do cliente (`cancelled`) apaga ou anonimiza os dados depois de um prazo (LGPD)? Em aberto; bloqueia uma spec futura de encerramento de conta, não esta.

---

Conferência antes de aprovar (ou rode a skill `revisar-spec`):

- [x] Todo critério vira um teste automático sem interpretação
- [x] Há pelo menos um caso de erro (recusa, sem permissão, dado inválido) e um de borda (lista vazia, limite, fuso, tela estreita)
- [x] Todo endpoint ou integração citado existe no contrato, ou está em "Pendências de outros times"
- [x] "Fora de escopo" tem pelo menos um item
- [x] Nenhuma pergunta aberta bloqueia o `CA-1`
