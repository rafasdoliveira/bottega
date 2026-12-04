# SPEC-001 · Isolar os dados por cliente

- **Situação:** aprovada
- **Dono:** responsável pelo produto
- **Data:** 2026-12-03
- **Issue:** #16
- **Tipo:** feat
- **Área:** plataforma / autenticação / multi-tenant (API e web)
- **Origem:** conversa de definição do produto (2026-12-03)
- **ADRs relacionados:** ADR-006 (stack), ADR-007 (sessão com JWT e refresh token), ADR-008 (isolamento com RLS), ADR-011 (convenção de status HTTP), ADR-012 (painel da plataforma separado)

## Problema

O sistema começará atendendo uma empresa, mas deverá crescer para atender várias empresas sem misturar dados comerciais, usuários ou operações. Sem um isolamento aplicado no backend a toda consulta e gravação, uma falha de interface ou de consulta pode expor informações de outro cliente.

## Quem usa

- Administrador da plataforma: cadastra e acompanha os tenants pelo painel da plataforma, um aplicativo separado (SPEC-009, ADR-012).
- Administrador do cliente: gerencia os usuários e dados da própria empresa e acessa todas as lojas dela.
- Operador: acessa apenas as lojas a que está vinculado.
- Uso diário em navegadores desktop e tablet.

## Contratos e integrações

O projeto ainda não tem API nem banco. Os endpoints da API (NestJS) e as tabelas do PostgreSQL abaixo são contratos propostos, a criar nesta implementação; as tabelas são definidas em script SQL. O tenant de cada requisição vem da sessão autenticada, nunca de um campo enviado pelo cliente.

A sessão usa JWT de acesso, enviado no cabeçalho `Authorization`, e refresh token em cookie `httpOnly`. O isolamento tem duas barreiras: a API filtra por tenant e loja, e o PostgreSQL aplica Row Level Security em toda tabela com `tenant_id`. Em cada transação, a API informa ao banco o tenant e a loja da sessão (`SET LOCAL app.tenant_id` e `app.store_id`).

Em toda requisição protegida, a API confere no banco, dentro da mesma transação, que o vínculo do usuário (`tenant_users`) está ativo e que o tenant está com status `active`. O token sozinho não basta: inativar um usuário ou suspender uma empresa (SPEC-009) vale na hora, sem esperar o token expirar.

Um usuário pertence a um único tenant, e o e-mail é único em toda a plataforma.

| Método | Caminho | Uso |
| ------ | ------- | --- |
| POST | `/auth/login` | Autenticar com e-mail e senha; devolve o token de acesso e grava o refresh token no cookie |
| POST | `/auth/refresh` | Emitir novo token de acesso a partir do cookie de refresh |
| POST | `/auth/logout` | Encerrar a sessão e invalidar o refresh token |
| GET | `/auth/me` | Usuário autenticado, tenant, papel e lojas autorizadas |
| GET | `/stores/:id` | Dados de uma loja do tenant (a edição fica na SPEC-008) |
| Cabeçalho | `X-Store-Id` | Loja selecionada, conferida contra os vínculos do usuário |
| DB | `tenants` | Cadastro e status da empresa cliente (`active`, `suspended`, `cancelled`) |
| DB | `stores` | Lojas pertencentes ao tenant |
| DB | `users` | Identidade do usuário (e-mail único na plataforma) e hash da senha |
| DB | `tenant_users` | Vínculo, papel e status do usuário no tenant |
| DB | `store_users` | Vínculo do operador às lojas |
| DB | `refresh_tokens` | Refresh tokens emitidos (só o hash), com validade e revogação |
| DB/RLS | Políticas por `app.tenant_id` e `app.store_id` | Segunda barreira de isolamento, no banco |

## Critérios de aceite

- **CA-1** · Dado dois tenants A e B, cada um com lojas, e um operador do tenant A vinculado a uma das lojas de A, quando chamar `GET /auth/me`, então `stores` deverá conter somente a loja de A vinculada a ele, e nenhuma loja de B.
- **CA-2** · Dado um usuário do tenant A, quando chamar `GET /stores/:id` com o identificador de uma loja do tenant B, então a API deverá responder `404`, sem revelar dados da loja.
- **CA-3** · Dado um token de acesso válido emitido antes de o vínculo do usuário com o tenant ser inativado, quando chamar uma rota protegida, então a API deverá responder `403` e a tela deverá exibir “Você não tem acesso a esta empresa”.
- **CA-4** · Dado um operador vinculado a duas lojas do mesmo tenant, quando selecionar uma loja, então as consultas e gravações deverão usar somente o `store_id` selecionado; uma requisição com `X-Store-Id` de loja não vinculada deverá receber `403`.
- **CA-5** · Dado um usuário com vínculo inativo, quando chamar `POST /auth/login` com a senha correta, então a API deverá responder `401`.
- **CA-6** · Dado um tenant recém-cadastrado pelo painel da plataforma (SPEC-009), com a primeira loja e o primeiro administrador, quando esse administrador entrar e trocar a senha provisória (SPEC-008), então deverá ver a loja do cadastro já selecionada e os módulos em estado vazio.
- **CA-7** · Dado um usuário autenticado, quando enviar no corpo de uma gravação um `tenant_id` diferente daquele ao qual está vinculado, então a API deverá recusar com `403` e não gravar nada.
- **CA-8** · Dado uma requisição sem token de acesso válido e sem refresh token válido, quando chamar uma rota protegida, então a API deverá responder `401` e a tela deverá levar ao login.
- **CA-9** · Dado um token de acesso expirado e um refresh token válido, quando a tela chamar uma rota protegida, então ela deverá obter novo token por `POST /auth/refresh` e repetir a chamada, sem levar ao login.
- **CA-10** · Dado uma sessão encerrada por `POST /auth/logout`, quando o mesmo refresh token for enviado a `POST /auth/refresh`, então a API deverá responder `401`.
- **CA-11** · Dado uma transação do banco, com o papel da API, em que `app.tenant_id` é o do tenant A, quando consultar a tabela `stores` sem filtro de tenant (`SELECT * FROM stores`), então o PostgreSQL deverá retornar somente linhas do tenant A.
- **CA-12** · Dado uma transação do banco, com o papel da API, sem `app.tenant_id` definido, quando consultar a tabela `stores`, então o PostgreSQL deverá retornar zero linhas.
- **CA-13** · Dado um refresh token já usado em `POST /auth/refresh`, quando ele for enviado de novo, então a API deverá responder `401` e revogar todos os refresh tokens daquela sessão.
- **CA-14** · Dado um token de acesso emitido há mais de 15 minutos, quando enviado a uma rota protegida, então a API deverá responder `401`.
- **CA-15** · Dado um e-mail inexistente ou uma senha incorreta, quando chamar `POST /auth/login`, então a API deverá responder `401` e a tela deverá exibir “E-mail ou senha incorretos”, sem indicar qual dos dois está errado.

## Fora de escopo

- Provisionamento de tenants por autoatendimento; o cadastro é feito pelo painel da plataforma (SPEC-009), e planos e cobrança estão na SPEC-010.
- Um mesmo usuário em mais de um tenant, com troca de empresa.
- Limite de tentativas de login e bloqueio temporário: vira issue própria antes de ir para produção (pede um ADR para o status `429`).
- Gestão avançada de franquias ou grupos econômicos.
- Federação de identidade, login social ou SSO corporativo.
- Recuperação de senha por e-mail.

## Riscos e perguntas

- Qual perfil poderá criar tenants em produção? Decidido em 2026-12-03: o administrador da plataforma, pelo painel (SPEC-009).
- Um usuário poderá pertencer a mais de um tenant? Decidido em 2026-12-03: não no MVP; o e-mail é único na plataforma. A tabela `tenant_users` permite rever isso sem refazer o modelo.
- Como é criada a primeira conta de cada tenant? Decidido em 2026-12-03: o painel da plataforma cria o primeiro administrador com senha provisória (SPEC-009 CA-1).
- Como a sessão será mantida? Decidido em 2026-12-03: JWT de acesso com refresh token em cookie `httpOnly` (ADR-007).
- Qual a validade dos tokens? Decidido em 2026-12-03: 15 minutos para o token de acesso e 7 dias para o refresh token, que é trocado a cada uso (rotação). Reusar um refresh token já trocado indica roubo e revoga a sessão (CA-13).
- O isolamento será feito só na API ou também no banco? Decidido em 2026-12-03: na API e com Row Level Security do PostgreSQL como segunda barreira (ADR-008).
- A RLS não vale para o dono das tabelas nem para superusuário. Decidido em 2026-12-03 (ADR-008): a API conecta com um papel próprio, sem `BYPASSRLS` e sem ser dono das tabelas, e as políticas usam `FORCE ROW LEVEL SECURITY`.
- O token basta para autorizar ou a API confere o vínculo a cada requisição? Decidido em 2026-12-03: confere no banco a cada requisição (vínculo e status do tenant), ao custo de uma consulta dentro da transação que já existe.
- Haverá limite de tentativas de login? Decidido em 2026-12-03: fora desta spec; issue própria antes de produção.

---

Conferência antes de aprovar (ou rode a skill `revisar-spec`):

- [x] Todo critério vira um teste automático sem interpretação
- [x] Há pelo menos um caso de erro (recusa, sem permissão, dado inválido) e um de borda (lista vazia, limite, fuso, tela estreita)
- [x] Todo endpoint ou integração citado existe no contrato, ou está em "Pendências de outros times"
- [x] "Fora de escopo" tem pelo menos um item
- [x] Nenhuma pergunta aberta bloqueia o `CA-1`

## Implementação

Branch `16-isolar-os-dados-por-cliente`. Schema em `database/001-tenants-usuarios-e-sessoes.sql`; os testes da API rodam contra o PostgreSQL de `docker-compose.test.yml`.

| Critério | Teste | Situação |
| -------- | ----- | -------- |
| CA-1 | `apps/api/src/auth/auth.controller.test.ts` | ✅ |
| CA-2 | `apps/api/src/stores/stores.controller.test.ts` | ✅ |
| CA-3 | API: `apps/api/src/common/tenant/tenant-context.test.ts`; tela: `apps/web/src/App.test.tsx` | ✅ |
| CA-4 | API: `apps/api/src/common/tenant/tenant-context.test.ts` (loja selecionada na transação e loja não vinculada); tela: `apps/web/src/App.test.tsx` (cabeçalho da loja selecionada) | ✅ |
| CA-5 | `apps/api/src/auth/auth.controller.test.ts` | ✅ |
| CA-6 | — | ⏸ depende do cadastro do tenant (SPEC-009) e da troca da senha provisória (SPEC-008) |
| CA-7 | `apps/api/src/common/tenant/tenant-context.test.ts` | ✅ |
| CA-8 | API: `apps/api/src/common/tenant/tenant-context.test.ts`; tela: `apps/web/src/App.test.tsx` e `apps/web/src/shared/api/client.test.ts` | ✅ |
| CA-9 | `apps/web/src/shared/api/client.test.ts` | ✅ |
| CA-10 | `apps/api/src/auth/auth.controller.test.ts` | ✅ |
| CA-11 | `apps/api/src/common/database/rls.test.ts` | ✅ |
| CA-12 | `apps/api/src/common/database/rls.test.ts` | ✅ |
| CA-13 | `apps/api/src/auth/auth.controller.test.ts` (reuso recusado e token da troca revogado) | ✅ |
| CA-14 | `apps/api/src/auth/auth.controller.test.ts` | ✅ |
| CA-15 | API: `apps/api/src/auth/auth.controller.test.ts`; tela: `apps/web/src/auth/LoginPage.test.tsx` | ✅ |

Notas:

- Os testes dos CA-1 a CA-5, CA-7, CA-9 a CA-13 e do CA-15 na tela foram conferidos por mutação: com a regra desligada no código, o teste do critério falha.
- Login de usuário cujo tenant não está `active` responde `403` "Você não tem acesso a esta empresa"; a mensagem própria do tenant cancelado fica para a SPEC-009.
- O CA-6 fica para depois das SPEC-008 e SPEC-009: a seleção automática da loja já existe (a tela abre na primeira loja autorizada), mas o fluxo do critério depende delas.
- Dois `POST /auth/refresh` simultâneos com o mesmo token: a decisão de reuso é tomada dentro da transação, relendo o `used_at` depois do `UPDATE`, mas não há teste automático (os testes não conseguem forçar a corrida).
- Além dos critérios, há testes para o token do painel (`aud: "platform"`) e sem assinatura recusados, o refresh com vínculo inativado, o `X-Store-Id` ausente em rota de loja, o `tenant_id` na query string, o hash da senha fora do alcance do papel da API e a limpeza da sessão anterior ao sair.
