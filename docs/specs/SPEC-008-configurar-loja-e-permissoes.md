# SPEC-008 · Configurar loja e permissões

- **Situação:** aprovada
- **Dono:** responsável pelo produto
- **Data:** 2026-12-03
- **Issue:** #23
- **Tipo:** feat
- **Área:** administração / configurações / usuários (API e web)
- **Origem:** conversa de definição do produto (2026-12-03)
- **ADRs relacionados:** ADR-007 (sessão e senhas), ADR-011 (convenção de status HTTP), ADR-012 (painel da plataforma separado)

## Problema

A loja precisa manter seus dados de identificação e definir parâmetros que afetam o funcionamento do PDV e do estoque. Também precisa limitar o que cada colaborador pode consultar ou executar, para reduzir alterações indevidas e a exposição de informações comerciais.

## Quem usa

- Administrador: configura a loja, cadastra ou gerencia usuários e define papéis.
- Operador: consulta suas informações básicas e usa apenas os módulos do papel.
- Uso eventual na configuração e recorrente na gestão de acessos; desktop e tablet.

## Contratos e integrações

O projeto ainda não tem API nem banco. Os endpoints da API (NestJS) e as tabelas do PostgreSQL abaixo são contratos propostos, a criar nesta implementação; as tabelas são definidas em script SQL. A autenticação é a da própria API (SPEC-001), e a autorização por papel é aplicada pela API em cada endpoint. A leitura de uma loja (`GET /stores/:id`) é da SPEC-001.

**Papéis** (decidido em 2026-12-03): dois papéis fixos, sem matriz de permissões customizada.

| Módulo | `admin` | `operator` |
| ------ | ------- | ---------- |
| PDV (vender, com desconto até o limite da loja) | sim, sem limite de desconto | sim |
| Caixa | todas as sessões da loja | só a própria sessão |
| Produtos e saldo | cadastrar, editar e consultar | só consultar |
| Entradas e ajustes de estoque | sim | não |
| Histórico de vendas | todas as vendas da loja | só as próprias |
| Cancelar venda | qualquer venda da loja | só a própria, com o caixa dela aberto |
| Dashboard e relatórios | sim | não |
| Lojas, configurações e usuários | sim | não |

O administrador acessa todas as lojas do tenant; o operador, só as lojas a que está vinculado em `store_users`.

**Loja:** só o nome é obrigatório. CNPJ (validado quando informado), endereço e telefone são opcionais.

**Configurações da loja** (`store_settings`), com o valor padrão:

| Campo | Padrão | Usado em |
| ----- | ------ | -------- |
| `require_open_cash_session` | `true` | SPEC-004 |
| `allow_negative_stock` | `false` | SPEC-003, SPEC-004 |
| `operator_max_discount_percent` | `10` (0 a 100) | SPEC-004 |
| `timezone` | `America/Sao_Paulo` (fuso IANA válido) | SPEC-005, SPEC-006, SPEC-007 |

**Administradores:** qualquer administrador pode dar ou tirar o papel de administrador e inativar usuários, mas não pode inativar nem rebaixar a si mesmo, e o tenant sempre mantém pelo menos um administrador ativo.

| Método | Caminho | Uso |
| ------ | ------- | --- |
| POST | `/stores` | Criar loja adicional, dentro do limite do plano (SPEC-010) |
| PATCH | `/stores/:id` | Alterar nome, CNPJ, endereço e telefone |
| GET | `/stores/:id/settings` | Parâmetros operacionais da loja |
| PATCH | `/stores/:id/settings` | Alterar parâmetros operacionais |
| GET | `/users` | Usuários do tenant, com papel, lojas e status |
| POST | `/users` | Cadastrar usuário no tenant; devolve uma única vez a senha provisória gerada |
| POST | `/users/:id/reset-password` | Gerar nova senha provisória para o usuário |
| POST | `/auth/change-password` | Trocar a senha; obrigatório no primeiro acesso com senha provisória |
| PATCH | `/users/:id` | Alterar papel, lojas vinculadas e status |
| DB | `stores` | Nome, CNPJ, endereço e telefone |
| DB | `store_settings` | Parâmetros operacionais da loja |
| DB | `users` | Identidade e hash da senha |
| DB | `tenant_users` | Papéis e vínculos dos usuários |
| DB | `store_users` | Acesso dos operadores às lojas |

## Critérios de aceite

- **CA-1** · Dado um administrador autorizado, quando salvar a loja só com o nome, ou com nome e CNPJ válido, então a API deverá responder `200` e os valores deverão ser exibidos ao reabrir as configurações.
- **CA-2** · Dado um administrador que habilitou a opção de exigir caixa aberto para venda, quando um operador sem caixa aberto chamar `POST /sales`, então a API deverá responder `422`.
- **CA-3** · Dado um administrador que desabilitou o estoque negativo da loja, quando uma operação tentar reduzir o saldo da loja abaixo de zero, então a API deverá responder `422` e o saldo não deverá mudar.
- **CA-4** · Dado um administrador que definiu limite de desconto de 5% para operador, quando um operador enviar desconto de 6%, então a API deverá responder `403`.
- **CA-5** · Dado um administrador, quando atribuir o papel de operador a um usuário, então esse usuário deverá ver no menu apenas PDV, Caixa, Produtos e Vendas, e a API deverá responder `403` às operações fora do papel (ex.: `POST /stock/entries`).
- **CA-6** · Dado um operador, quando chamar `PATCH /stores/:id` ou `PATCH /stores/:id/settings` diretamente, então a API deverá responder `403` e nada deverá ser gravado.
- **CA-7** · Dado um formulário de configuração com valores inválidos (ex.: `operator_max_discount_percent` de 150, fuso inexistente ou CNPJ com dígitos inválidos), quando tentar salvar, então a API deverá responder `400`, a tela deverá identificar os campos inválidos e nenhuma alteração deverá ser gravada.
- **CA-8** · Dado uma loja sem telefone ou endereço cadastrados, quando abrir a configuração, então os campos deverão aparecer vazios e a tela deverá permitir salvá-los depois.
- **CA-9** · Dado um operador removido ou inativado do vínculo com a loja, quando tentar acessar os dados dessa loja, então a API deverá responder `403`.
- **CA-10** · Dado um administrador, quando cadastrar um usuário com nome, e-mail e papel válidos, então a API deverá responder `201` com uma senha provisória gerada que atenda à política de senha, e a tela deverá exibi-la uma única vez, com a ação “Copiar senha”.
- **CA-11** · Dado um usuário cadastrado, quando consultar `users` no banco, então deverá existir somente o hash da senha, e nem a senha provisória nem o hash deverão aparecer em `GET /users` ou em log.
- **CA-12** · Dado um usuário com senha provisória, quando fizer login, então a API deverá exigir a troca de senha, e qualquer rota protegida diferente de `POST /auth/change-password` deverá responder `403` até a troca.
- **CA-13** · Dado uma nova senha com menos de 8 caracteres, ou sem letra maiúscula, sem letra minúscula ou sem caractere especial, quando tentar salvá-la, então a API deverá responder `400` e a tela deverá exibir “A senha deve ter no mínimo 8 caracteres, com letras maiúsculas, minúsculas e um caractere especial”.
- **CA-14** · Dado um operador, quando chamar `POST /users` ou `POST /users/:id/reset-password`, então a API deverá responder `403`.
- **CA-15** · Dado um administrador e um plano que permita outra loja, quando criar uma loja com nome válido, então a API deverá responder `201` com as configurações padrão, e a loja deverá aparecer na seleção de lojas dele.
- **CA-16** · Dado um tenant com um único administrador ativo, quando ele tentar inativar a si mesmo ou trocar o próprio papel para operador, então a API deverá responder `422`, a tela deverá exibir “A empresa precisa de pelo menos um administrador ativo” e nada deverá ser gravado.
- **CA-17** · Dado um administrador e um tenant com duas lojas, quando chamar `GET /auth/me`, então as duas lojas deverão aparecer em `stores`, sem vínculo em `store_users`.

## Fora de escopo

- Personalização avançada de tema por cliente.
- Configuração de emissão fiscal.
- Gestão de planos e cobrança: fica no painel da plataforma (SPEC-010), que também define os limites de lojas e usuários.
- Integração com provedores externos de identidade.
- Matriz de permissões customizada por ação e papéis além de `admin` e `operator`.
- Expiração da senha provisória.

## Riscos e perguntas

- Quais campos cadastrais da loja serão obrigatórios? Decidido em 2026-12-03: só o nome; CNPJ, endereço e telefone opcionais, com CNPJ validado se informado.
- O papel de administrador poderá ser atribuído por qualquer administrador? Decidido em 2026-12-03: sim, com a proteção do CA-16.
- Qual o limite padrão de desconto para operadores? Decidido em 2026-12-03: 10%.
- A configuração de estoque negativo será por tenant ou por loja? Decidido em 2026-12-03: por loja, desligada por padrão.
- Quais papéis existem? Decidido em 2026-12-03: `admin` e `operator`, com as permissões da tabela acima.
- Como o novo usuário recebe o acesso? Decidido em 2026-12-03: a API gera uma senha provisória na tela do administrador, trocada no primeiro login. Política de senha: no mínimo 8 caracteres, com letras maiúsculas, minúsculas e um caractere especial (ADR-007).
- A senha provisória expira se não for usada? Decidido em 2026-12-03: não no MVP; o administrador gera outra quando quiser. Rever antes de produção.
- Haverá limite de tentativas de login erradas? Decidido em 2026-12-03: fora da SPEC-001 e desta; issue própria antes de produção.

---

Conferência antes de aprovar (ou rode a skill `revisar-spec`):

- [x] Todo critério vira um teste automático sem interpretação
- [x] Há pelo menos um caso de erro (recusa, sem permissão, dado inválido) e um de borda (lista vazia, limite, fuso, tela estreita)
- [x] Todo endpoint ou integração citado existe no contrato, ou está em "Pendências de outros times"
- [x] "Fora de escopo" tem pelo menos um item
- [x] Nenhuma pergunta aberta bloqueia o `CA-1`

## Implementação

Branch `23-configurar-loja-e-permissoes`. Schema em `database/002-lojas-configuracoes-e-usuarios.sql`.

| Critério | Teste | Situação |
| -------- | ----- | -------- |
| CA-1 | API: `apps/api/src/stores/configuracao-da-loja.test.ts`; tela: `apps/web/src/stores/ConfiguracaoDaLojaPage.test.tsx` | ✅ |
| CA-2 | — | ⏸ `POST /sales` nasce na SPEC-004; a configuração `requireOpenCashSession` já é gravada aqui |
| CA-3 | `apps/api/src/stock/stock.controller.test.ts` (SPEC-003 CA-4 e o ajuste com estoque negativo ligado) | ✅ nos ajustes de estoque; ⏸ na venda, que nasce na SPEC-004 |
| CA-4 | — | ⏸ o desconto nasce na SPEC-004; a configuração `operatorMaxDiscountPercent` já é gravada aqui |
| CA-5 | menu: `apps/web/src/App.test.tsx`; API: `apps/api/src/users/users.controller.test.ts` (operador recebe 403 em rota de administrador) | ✅ menu e recusa por papel; o exemplo de `POST /stock/entries` é o CA-6 da SPEC-003 (`apps/api/src/stock/stock.controller.test.ts`) |
| CA-6 | `apps/api/src/stores/configuracao-da-loja.test.ts` | ✅ |
| CA-7 | API: `apps/api/src/stores/configuracao-da-loja.test.ts` e `apps/api/src/common/validacao/cnpj.test.ts`; tela: `apps/web/src/stores/ConfiguracaoDaLojaPage.test.tsx` | ✅ |
| CA-8 | API: `apps/api/src/stores/configuracao-da-loja.test.ts`; tela: `apps/web/src/stores/ConfiguracaoDaLojaPage.test.tsx` | ✅ |
| CA-9 | `apps/api/src/stores/configuracao-da-loja.test.ts` (loja sem vínculo, operador desvinculado e operador inativado) | ✅ |
| CA-10 | API: `apps/api/src/users/users.controller.test.ts` e `apps/api/src/common/senha/senha.test.ts`; tela: `apps/web/src/users/UsuariosPage.test.tsx` | ✅ |
| CA-11 | `apps/api/src/users/users.controller.test.ts` | ✅ banco e `GET /users`; 👁 log, conferido na leitura do código: a API não registra senha nem hash (o único log é o stack de erro inesperado, no `FiltroDeErros`) |
| CA-12 | API: `apps/api/src/auth/senha-provisoria.test.ts`; tela: `apps/web/src/App.test.tsx` e `apps/web/src/auth/TrocarSenhaPage.test.tsx` | ✅ |
| CA-13 | API: `apps/api/src/auth/senha-provisoria.test.ts` e `apps/api/src/common/senha/senha.test.ts`; tela: `apps/web/src/auth/TrocarSenhaPage.test.tsx` | ✅ |
| CA-14 | `apps/api/src/users/users.controller.test.ts` | ✅ |
| CA-15 | API: `apps/api/src/stores/configuracao-da-loja.test.ts`; tela: `apps/web/src/App.test.tsx` | ✅ (sem plano ainda, não há limite de lojas; o limite entra com a SPEC-010) |
| CA-16 | API: `apps/api/src/users/users.controller.test.ts`; tela: `apps/web/src/users/UsuariosPage.test.tsx` | ✅ |
| CA-17 | `apps/api/src/stores/configuracao-da-loja.test.ts` | ✅ |

Notas:

- Os campos JSON das configurações seguem o padrão camelCase da API: `requireOpenCashSession`, `allowNegativeStock`, `operatorMaxDiscountPercent` e `timezone` (as colunas do banco mantêm os nomes da tabela acima).
- A loja de outro tenant responde `404` (SPEC-001 CA-2); a loja do tenant a que o operador não está vinculado responde `403` (CA-9).
- `POST /auth/change-password` pede a senha atual e a nova. Senha atual errada responde `422` "A senha atual não confere".
- O administrador que tenta se inativar ou se rebaixar, havendo outros administradores ativos, recebe `422` "Você não pode inativar nem rebaixar a si mesmo".
- Inativar um usuário ou gerar nova senha provisória encerra as sessões dele (refresh tokens revogados).
- O e-mail repetido na plataforma responde `409` "Já existe um usuário com este e-mail".
- Contrato: o `POST /auth/login` devolve também `mustChangePassword`; o `POST /users` (`201`) e o `POST /users/:id/reset-password` (`200`) devolvem `temporaryPassword`; o `POST /auth/change-password` responde `204`; com a senha provisória, as demais rotas protegidas respondem `403` "Troque a senha provisória para continuar".
- O web abre a troca de senha também quando o `/auth/me` responde essa mensagem (sessão retomada pelo refresh). A tela depende do texto exato: mudar a mensagem na API exige mudar `MENSAGEM_TROCAR_SENHA` em `apps/web/src/auth/api.ts`.
- Campo obrigatório enviado como `null` e nome só com espaços respondem `400` com o campo; loja ou usuário de outro tenant respondem `404`, e loja de outro tenant em `storeIds` responde `400`.
- Os testes dos CA-5 a CA-7, CA-9, CA-10, CA-12, CA-13, CA-15 e CA-16 foram conferidos por mutação.
