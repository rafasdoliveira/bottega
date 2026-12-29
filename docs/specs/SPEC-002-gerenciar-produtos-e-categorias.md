# SPEC-002 · Gerenciar produtos e categorias

- **Situação:** aprovada
- **Dono:** responsável pelo produto
- **Data:** 2026-12-03
- **Issue:** #17
- **Tipo:** feat
- **Área:** catálogo / produtos / categorias (API e web)
- **Origem:** conversa de definição do produto (2026-12-03)
- **ADRs relacionados:** ADR-008 (isolamento com RLS), ADR-009 (valores e quantidades como inteiros), ADR-011 (convenção de status HTTP)

## Problema

A loja precisa manter um catálogo confiável para identificar os itens vendidos e consultar seus preços e disponibilidade. Cadastros duplicados, informações incompletas e alterações sem histórico dificultam a operação do caixa e a gestão do estoque.

## Quem usa

- Administrador: cadastra, edita e inativa produtos e categorias e define preços.
- Operador: consulta produtos ativos e o saldo da loja no PDV, sem permissão para alterar cadastro.
- Uso recorrente no cadastro e na consulta; desktop e tablet.

## Contratos e integrações

O projeto ainda não tem API nem banco. Os endpoints da API (NestJS) e as tabelas do PostgreSQL abaixo são contratos propostos, a criar nesta implementação; as tabelas são definidas em script SQL. Todas as consultas são filtradas pelo tenant da sessão (SPEC-001).

O catálogo, o preço e as categorias são do tenant: o mesmo produto vale para todas as lojas da empresa. O saldo, o custo médio e o estoque mínimo são de cada loja, em `product_stocks`; o saldo e o custo só mudam pelas entradas e ajustes da SPEC-003 e pelas vendas da SPEC-004. O cadastro não tem custo: o custo médio nasce na primeira entrada de estoque (SPEC-003 CA-3).

Regras do cadastro:

- **SKU:** opcional. Se vier vazio, a API gera um código sequencial por tenant (`P00001`, `P00002`...), que pode ser editado depois. É único no tenant, sem diferenciar maiúsculas e minúsculas.
- **Código de barras:** opcional e único no tenant.
- **Unidades:** `un`, `kg`, `L` e `m`. As quantidades são inteiros em milésimos da unidade (ADR-009); só `un` exige múltiplos de `1000`.
- **Preço de venda:** centavos inteiros, maior ou igual a zero (ADR-009).

| Método | Caminho | Uso |
| ------ | ------- | --- |
| GET | `/products?search=&status=&categoryId=` | Listar e pesquisar por nome, SKU ou código de barras, com o saldo da loja selecionada (`X-Store-Id`) |
| GET | `/products/:id` | Detalhe do produto |
| POST | `/products` | Cadastrar produto |
| PATCH | `/products/:id` | Editar produto, inclusive ativar e inativar e definir o estoque mínimo da loja selecionada |
| DELETE | `/products/:id` | Excluir produto sem vendas |
| GET | `/categories` | Listar categorias |
| POST | `/categories` | Cadastrar categoria |
| PATCH | `/categories/:id` | Editar categoria |
| DB | `products` | Cadastro do tenant: nome, SKU, código de barras, unidade, preço de venda, categoria e status |
| DB | `categories` | Organização dos produtos, por tenant |
| DB | `product_stocks` | Por loja: `store_id`, `product_id`, `current_stock` (milésimos), `average_cost` (centésimos de centavo) e `min_stock` |

## Critérios de aceite

- **CA-1** · Dado um administrador autenticado, quando cadastrar um produto com nome, SKU, preço de venda e unidade válidos, então a API deverá responder `201` com o produto ativo e a listagem deverá exibi-lo.
- **CA-2** · Dado um produto existente no mesmo tenant com o SKU `ABC-1`, quando cadastrar outro produto com o SKU `abc-1`, então a API deverá responder `409` e a tela deverá exibir “Já existe um produto com este SKU”.
- **CA-3** · Dado um código de barras já utilizado no mesmo tenant, quando tentar salvá-lo em outro produto, então a API deverá responder `409` e a tela deverá exibir “Código de barras já cadastrado”.
- **CA-4** · Dado produtos do tenant da sessão e de outro tenant, quando pesquisar um termo, então a listagem deverá retornar somente os produtos do tenant da sessão cujo nome contenha o termo, sem diferenciar maiúsculas e acentos (ex.: “acucar” encontra “Açúcar”), ou cujo SKU ou código de barras seja igual ao termo.
- **CA-5** · Dado um produto com vendas registradas em `sale_items` (SPEC-004), quando o administrador chamar `DELETE /products/:id`, então a API deverá responder `422` sem excluir o registro, e a opção de inativação deverá permanecer disponível na tela.
- **CA-6** · Dado um produto inativo, quando chamar `GET /products?status=active`, então o produto não deverá aparecer na resposta.
- **CA-7** · Dado um formulário com preço de venda negativo, quando tentar salvar, então a API deverá responder `400` e o campo deverá apresentar mensagem de validação.
- **CA-8** · Dado que não existam produtos cadastrados, quando abrir a listagem, então deverá ser exibido o estado vazio “Nenhum produto cadastrado” e a ação “Cadastrar produto”.
- **CA-9** · Dado um usuário operador, quando chamar `POST /products` ou `PATCH /products/:id` diretamente na API, então a API deverá responder `403` e nada deverá ser gravado.
- **CA-10** · Dado uma categoria “Bebidas” no tenant, quando cadastrar outra categoria com o nome “bebidas”, então a API deverá responder `409` e a tela deverá exibir “Já existe uma categoria com este nome”.
- **CA-11** · Dado um tenant cujo último SKU gerado foi `P00041`, quando cadastrar um produto sem SKU, então a API deverá responder `201` com o SKU `P00042`.
- **CA-12** · Dado um produto vendido por unidade com saldo 5 un na loja A e 0 na loja B, quando um usuário com a loja A selecionada chamar `GET /products`, então o produto deverá vir com `currentStock: 5000` e `quantityFormatted: "5 un"`, sem o saldo da loja B.

## Fora de escopo

- Imagens de produto: voltam numa spec própria, com armazenamento compatível com S3.
- Custo no cadastro: o custo nasce na entrada de estoque (SPEC-003).
- Preço diferente por loja.
- Variações complexas de produto, grade de tamanho e cor.
- Kits, composição e ficha técnica.
- Importação em massa por planilha.
- Integração com catálogo de marketplaces.
- Gestão de fornecedores.

## Riscos e perguntas

- O SKU será obrigatório e digitado pelo usuário ou gerado automaticamente? Decidido em 2026-12-03: opcional; vazio, a API gera um sequencial por tenant (`P00001`), editável; único no tenant sem diferenciar maiúsculas.
- O catálogo será compartilhado entre lojas do mesmo tenant ou cada loja terá seu próprio cadastro? Decidido em 2026-12-03: catálogo, preço e categorias por tenant; saldo, custo médio e estoque mínimo por loja, em `product_stocks`. As SPEC-003, 004 e 007 usam essa tabela.
- Quais unidades de venda existirão? Decidido em 2026-12-03: `un`, `kg`, `L` e `m`, em milésimos da unidade (ADR-009).
- Onde as imagens serão armazenadas? Decidido em 2026-12-03: imagens saem do escopo desta spec; guardar em disco no servidor da API não funciona com mais de uma instância.
- O cadastro terá custo inicial? Decidido em 2026-12-03: não; o custo médio nasce na primeira entrada (SPEC-003).
- A busca sem acento depende da extensão `unaccent` do PostgreSQL, criada no script SQL. Não bloqueia critérios.
- Preços são valores em dinheiro: centavos inteiros, com o texto formatado vindo da API (ADR-009).

## Implementação

Branch `17-gerenciar-produtos-e-categorias`. Schema em `database/003-produtos-e-categorias.sql`.

| Critério | Teste | Situação |
| -------- | ----- | -------- |
| CA-1 | API: `apps/api/src/products/products.controller.test.ts`; tela: `apps/web/src/products/ProdutosPage.test.tsx` | ✅ |
| CA-2 | API: `apps/api/src/products/products.controller.test.ts` (cadastro e edição); tela: `apps/web/src/products/ProdutosPage.test.tsx` | ✅ |
| CA-3 | API: `apps/api/src/products/products.controller.test.ts` (cadastro e edição); tela: `apps/web/src/products/ProdutosPage.test.tsx` | ✅ |
| CA-4 | `apps/api/src/products/products.controller.test.ts` | ✅ |
| CA-5 | tela: `apps/web/src/products/ProdutosPage.test.tsx` | ⏸ a recusa na API espera a `sale_items` da SPEC-004; hoje o `DELETE /products/:id` exclui |
| CA-6 | `apps/api/src/products/products.controller.test.ts` | ✅ |
| CA-7 | API: `apps/api/src/products/products.controller.test.ts`; tela: `apps/web/src/products/ProdutosPage.test.tsx` | ✅ |
| CA-8 | `apps/web/src/products/ProdutosPage.test.tsx` | ✅ |
| CA-9 | `apps/api/src/products/products.controller.test.ts` | ✅ |
| CA-10 | API: `apps/api/src/categories/categories.controller.test.ts`; tela: `apps/web/src/products/ProdutosPage.test.tsx` | ✅ |
| CA-11 | `apps/api/src/products/products.controller.test.ts` | ✅ |
| CA-12 | `apps/api/src/products/products.controller.test.ts` | ✅ |

Notas:

- O estoque mínimo (`minStock`) do cadastro e da edição é gravado na loja do `X-Store-Id`; trocar de loja fecha o formulário aberto.
- Trocar a unidade para `un` responde `422` "A unidade não pode mudar para un: há loja com saldo ou estoque mínimo fracionado deste produto" quando alguma loja da empresa tiver quantidade não inteira (#38, decidido em 2026-12-14). O mínimo inteiro enviado na mesma edição vale para a loja selecionada. A troca trava o produto, e as entradas e ajustes de estoque esperam por ela.
- Nos filtros de `GET /products`, parâmetro vazio (`?status=`) vale como ausente.
- A tela do operador pede só os produtos ativos (`status=active`), como diz "Quem usa"; a API não restringe por papel, porque produto inativo não é dado sensível (decidido em 2026-12-14).

---

Conferência antes de aprovar (ou rode a skill `revisar-spec`):

- [x] Todo critério vira um teste automático sem interpretação
- [x] Há pelo menos um caso de erro (recusa, sem permissão, dado inválido) e um de borda (lista vazia, limite, fuso, tela estreita)
- [x] Todo endpoint ou integração citado existe no contrato, ou está em "Pendências de outros times"
- [x] "Fora de escopo" tem pelo menos um item
- [x] Nenhuma pergunta aberta bloqueia o `CA-1`
