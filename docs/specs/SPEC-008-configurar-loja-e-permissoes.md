# SPEC-008 · Configurar loja e permissões

- **Situação:** rascunho
- **Dono:** responsável pelo produto
- **Data:** 2026-12-03
- **Issue:** —
- **Tipo:** feat
- **Área:** administração / configurações / usuários (API e web)
- **Origem:** conversa de definição do produto (2026-12-03)
- **ADRs relacionados:** ADR-007 (sessão e senhas), ADR-011 (convenção de status HTTP), ADR-012 (painel da plataforma separado)

## Problema

A loja precisa manter seus dados de identificação e definir parâmetros que afetam o funcionamento do PDV e do estoque. Também precisa limitar o que cada colaborador pode consultar ou executar, para reduzir alterações indevidas e a exposição de informações comerciais.

## Quem usa

- Administrador: configura a loja, cadastra ou gerencia usuários e define papéis.
- Operador: consulta suas informações básicas e usa apenas os módulos autorizados.
- Uso eventual na configuração e recorrente na gestão de acessos; desktop e tablet.

## Contratos e integrações

O projeto ainda não tem API nem banco. Os endpoints da API (NestJS) e as tabelas do PostgreSQL abaixo são contratos propostos, a criar nesta implementação; as tabelas são definidas em script SQL. A autenticação é a da própria API (SPEC-001), e a autorização por papel é aplicada pela API em cada endpoint.

| Método | Caminho | Uso |
| ------ | ------- | --- |
| POST | `/stores` | Criar loja adicional, dentro do limite do plano (SPEC-010) |
| GET | `/stores/:id` | Dados cadastrais da loja |
| PATCH | `/stores/:id` | Alterar nome, documento, endereço e telefone |
| GET | `/stores/:id/settings` | Parâmetros operacionais da loja |
| PATCH | `/stores/:id/settings` | Alterar parâmetros operacionais |
| GET | `/users` | Usuários do tenant, com papel, lojas e status |
| POST | `/users` | Cadastrar usuário no tenant; devolve uma única vez a senha provisória gerada |
| POST | `/users/:id/reset-password` | Gerar nova senha provisória para o usuário |
| POST | `/auth/change-password` | Trocar a senha; obrigatório no primeiro acesso com senha provisória |
| PATCH | `/users/:id` | Alterar papel, lojas vinculadas e status |
| DB | `stores` | Nome, documento, endereço e telefone |
| DB | `store_settings` | Parâmetros operacionais da loja |
| DB | `users` | Identidade e hash da senha |
| DB | `tenant_users` | Papéis e vínculos dos usuários |
| DB | `store_users` | Acesso às lojas |

## Critérios de aceite

- **CA-1** · Dado um administrador autorizado, quando salvar nome e dados cadastrais válidos da loja, então a API deverá responder `200` e os valores deverão ser exibidos ao reabrir as configurações.
- **CA-2** · Dado um administrador que habilitou a opção de exigir caixa aberto para venda, quando um operador sem caixa aberto chamar `POST /sales`, então a API deverá responder `422`.
- **CA-3** · Dado um administrador que desabilitou o estoque negativo, quando uma operação tentar reduzir o saldo abaixo de zero, então a API deverá responder `422` e o saldo não deverá mudar.
- **CA-4** · Dado um administrador que definiu limite de desconto para operador, quando um operador tentar exceder esse limite, então a API deverá responder `403`.
- **CA-5** · Dado um administrador, quando atribuir o papel de operador a um usuário, então esse usuário deverá ver no menu apenas os módulos do papel, e a API deverá responder `403` às operações fora dele.
- **CA-6** · Dado um operador, quando chamar `PATCH /stores/:id` ou `PATCH /stores/:id/settings` diretamente, então a API deverá responder `403` e nada deverá ser gravado.
- **CA-7** · Dado um formulário de configuração com valores inválidos, quando tentar salvar, então a API deverá responder `400`, a tela deverá identificar os campos inválidos e nenhuma alteração deverá ser gravada.
- **CA-8** · Dado uma loja sem telefone ou endereço cadastrados, quando abrir a configuração, então os campos deverão aparecer vazios e a tela deverá permitir salvá-los depois.
- **CA-9** · Dado um usuário removido ou inativado do vínculo com a loja, quando tentar acessar os dados dessa loja, então a API deverá responder `403`.
- **CA-10** · Dado um administrador, quando cadastrar um usuário com nome, e-mail e papel válidos, então a API deverá responder `201` com uma senha provisória gerada que atenda à política de senha, e a tela deverá exibi-la uma única vez, com a ação “Copiar senha”.
- **CA-11** · Dado um usuário cadastrado, quando consultar `users` no banco, então deverá existir somente o hash da senha, e nem a senha provisória nem o hash deverão aparecer em `GET /users` ou em log.
- **CA-12** · Dado um usuário com senha provisória, quando fizer login, então a API deverá exigir a troca de senha, e qualquer rota protegida diferente de `POST /auth/change-password` deverá responder `403` até a troca.
- **CA-13** · Dado uma nova senha com menos de 8 caracteres, ou sem letra maiúscula, sem letra minúscula ou sem caractere especial, quando tentar salvá-la, então a API deverá responder `400` e a tela deverá exibir “A senha deve ter no mínimo 8 caracteres, com letras maiúsculas, minúsculas e um caractere especial”.
- **CA-14** · Dado um operador, quando chamar `POST /users` ou `POST /users/:id/reset-password`, então a API deverá responder `403`.

## Fora de escopo

- Personalização avançada de tema por cliente.
- Configuração de emissão fiscal.
- Gestão de planos e cobrança: fica no painel da plataforma (SPEC-010), que também define os limites de lojas e usuários.
- Integração com provedores externos de identidade.
- Matriz de permissões customizada por ação; no MVP serão usados papéis predefinidos.

## Riscos e perguntas

- Quais campos cadastrais da loja serão obrigatórios? Bloqueia CA-1.
- O papel de administrador poderá ser atribuído por qualquer administrador ou apenas por um administrador principal? Bloqueia CA-5 e o fluxo de gestão de usuários.
- Qual o limite padrão de desconto para operadores? Bloqueia o valor inicial do CA-4.
- A configuração de estoque negativo será por tenant ou por loja? Bloqueia CA-3.
- Como o novo usuário recebe o acesso? Decidido em 2026-12-03: a API gera uma senha provisória na tela do administrador, trocada no primeiro login. Política de senha: no mínimo 8 caracteres, com letras maiúsculas, minúsculas e um caractere especial.
- A senha provisória expira se não for usada? Em quanto tempo? Não bloqueia os critérios.
- Haverá limite de tentativas de login erradas (bloqueio temporário)? Não bloqueia os critérios; pede uma spec ou um ajuste na SPEC-001.

---

Conferência antes de aprovar (ou rode a skill `revisar-spec`):

- [ ] Todo critério vira um teste automático sem interpretação
- [ ] Há pelo menos um caso de erro (recusa, sem permissão, dado inválido) e um de borda (lista vazia, limite, fuso, tela estreita)
- [ ] Todo endpoint ou integração citado existe no contrato, ou está em "Pendências de outros times"
- [x] "Fora de escopo" tem pelo menos um item
- [ ] Nenhuma pergunta aberta bloqueia o `CA-1`
