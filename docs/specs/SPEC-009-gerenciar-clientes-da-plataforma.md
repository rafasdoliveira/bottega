# SPEC-009 · Gerenciar clientes da plataforma

- **Situação:** rascunho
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

- Administrador da plataforma: cadastra, edita, suspende e reativa clientes e cria o primeiro administrador de cada um.
- Não é usado pelos administradores nem pelos operadores das empresas clientes.
- Uso semanal ou eventual, em desktop.

## Contratos e integrações

O projeto ainda não tem API nem banco. Os endpoints e tabelas abaixo são contratos propostos, a criar nesta implementação; as tabelas são definidas em script SQL. O painel é um aplicativo separado do aplicativo das lojas, com login e sessão próprios, e a API atende suas rotas no prefixo `/platform` (ADR-012).

| Método | Caminho | Uso |
| ------ | ------- | --- |
| POST | `/platform/auth/login` | Autenticar o administrador da plataforma |
| POST | `/platform/auth/refresh` | Renovar o token de acesso do painel |
| POST | `/platform/auth/logout` | Encerrar a sessão do painel |
| GET | `/platform/tenants?search=&status=` | Listar e pesquisar clientes por nome, CNPJ ou e-mail de contato |
| GET | `/platform/tenants/:id` | Detalhe do cliente: dados, lojas, usuários, plano e situação |
| POST | `/platform/tenants` | Cadastrar cliente, sua primeira loja e seu primeiro administrador |
| PATCH | `/platform/tenants/:id` | Editar os dados cadastrais |
| POST | `/platform/tenants/:id/suspend` | Suspender o acesso do cliente, com motivo |
| POST | `/platform/tenants/:id/reactivate` | Reativar o acesso do cliente |
| POST | `/platform/tenants/:id/admins/:userId/reset-password` | Gerar nova senha provisória para um administrador do cliente |
| DB | `tenants` | Razão social, nome fantasia, CNPJ, contato, status (`active`, `suspended`, `cancelled`) |
| DB | `platform_users` | Administradores da plataforma, separados dos usuários das empresas |
| DB | `platform_audit_log` | Quem fez cada operação do painel, quando e em qual cliente |

## Critérios de aceite

- **CA-1** · Dado um administrador da plataforma autenticado, quando cadastrar um cliente com razão social, CNPJ válido, e-mail de contato, nome da primeira loja e nome e e-mail do primeiro administrador, então a API deverá responder `201`, criar o tenant com status `active`, a loja e o usuário administrador, e a tela deverá exibir uma única vez a senha provisória dele, com a ação “Copiar senha”.
- **CA-2** · Dado um cliente já cadastrado com um CNPJ, quando cadastrar outro cliente com o mesmo CNPJ, então a API deverá responder `409` e a tela deverá exibir “Já existe um cliente com este CNPJ”.
- **CA-3** · Dado um CNPJ com dígitos verificadores inválidos, quando tentar salvar o cliente, então a API deverá responder `400` e o campo deverá exibir “CNPJ inválido”.
- **CA-4** · Dado clientes cadastrados, quando pesquisar por parte do nome, pelo CNPJ ou pelo e-mail de contato, então a listagem deverá exibir somente os clientes correspondentes, com nome, CNPJ, plano, status e data de cadastro.
- **CA-5** · Dado um cliente ativo, quando o administrador da plataforma suspendê-lo informando o motivo, então o status deverá passar a `suspended`, e qualquer chamada dos usuários desse cliente à API das lojas deverá receber `403` com a mensagem “O acesso desta empresa está suspenso. Entre em contato com o suporte.”.
- **CA-6** · Dado um cliente suspenso, quando o administrador da plataforma reativá-lo, então o status deverá voltar a `active` e os usuários do cliente deverão voltar a acessar sem nova senha.
- **CA-7** · Dado uma suspensão sem motivo, quando tentar confirmá-la, então a API deverá responder `400` e a tela deverá exibir “Informe o motivo da suspensão”.
- **CA-8** · Dado qualquer operação de cadastro, edição, suspensão, reativação ou nova senha, quando for concluída, então deverá ser gravada em `platform_audit_log` uma linha com o administrador da plataforma, a operação, o cliente e a data/hora, sem senha nem token.
- **CA-9** · Dado um usuário de uma empresa cliente, mesmo administrador, quando chamar qualquer rota `/platform`, então a API deverá responder `401`, e o login dele em `/platform/auth/login` deverá ser recusado.
- **CA-10** · Dado um administrador da plataforma autenticado, quando chamar uma rota do aplicativo das lojas (ex.: `GET /products`), então a API deverá responder `401`; o painel não acessa os dados comerciais dos clientes.
- **CA-11** · Dado que não existam clientes cadastrados, quando abrir a listagem, então deverá ser exibido “Nenhum cliente cadastrado” e a ação “Cadastrar cliente”.

## Fora de escopo

- Cadastro de cliente por autoatendimento (página pública de assinatura).
- Acessar o aplicativo das lojas como se fosse um usuário do cliente (impersonação).
- Ver ou alterar produtos, vendas, estoque ou caixa dos clientes.
- Exclusão física de cliente e de seus dados.
- Vários níveis de permissão entre administradores da plataforma.

## Riscos e perguntas

- Quem cria o primeiro administrador da plataforma? Sugestão: por script SQL, uma única vez. Não bloqueia o CA-1, que pode ser provado com dados preparados.
- O login do painel terá segundo fator (MFA)? O administrador da plataforma alcança todos os clientes. Não bloqueia os critérios; recomenda-se antes de ir para produção.
- Quais dados cadastrais do cliente são obrigatórios além dos do CA-1 (endereço, telefone, responsável financeiro)? Bloqueia a lista de campos, não o CA-1.
- O cancelamento do cliente (`cancelled`) apaga ou anonimiza os dados depois de um prazo (LGPD)? Bloqueia uma spec futura de encerramento de conta.

---

Conferência antes de aprovar (ou rode a skill `revisar-spec`):

- [ ] Todo critério vira um teste automático sem interpretação
- [ ] Há pelo menos um caso de erro (recusa, sem permissão, dado inválido) e um de borda (lista vazia, limite, fuso, tela estreita)
- [ ] Todo endpoint ou integração citado existe no contrato, ou está em "Pendências de outros times"
- [x] "Fora de escopo" tem pelo menos um item
- [ ] Nenhuma pergunta aberta bloqueia o `CA-1`
