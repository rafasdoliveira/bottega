# SPEC-002 · Gerenciar produtos e categorias

- **Situação:** rascunho
- **Dono:** responsável pelo produto
- **Data:** 2026-12-03
- **Issue:** —
- **Tipo:** feat
- **Área:** catálogo / produtos / categorias (API e web)
- **Origem:** conversa de definição do produto (2026-12-03)
- **ADRs relacionados:** ADR-009 (valores e quantidades como inteiros), ADR-011 (convenção de status HTTP)

## Problema

A loja precisa manter um catálogo confiável para identificar os itens vendidos e consultar seus preços e disponibilidade. Cadastros duplicados, informações incompletas e alterações sem histórico dificultam a operação do caixa e a gestão do estoque.

## Quem usa

- Administrador: cadastra, edita e inativa produtos e categorias e define preços.
- Operador: consulta produtos ativos no PDV, sem permissão para alterar cadastro ou custo.
- Uso recorrente no cadastro e na consulta; desktop e tablet.

## Contratos e integrações

O projeto ainda não tem API nem banco. Os endpoints da API (NestJS) e as tabelas do PostgreSQL abaixo são contratos propostos, a criar nesta implementação; as tabelas são definidas em script SQL. Todas as consultas são filtradas pelo tenant da sessão (SPEC-001).

| Método | Caminho | Uso |
| ------ | ------- | --- |
| GET | `/products?search=&status=&categoryId=` | Listar e pesquisar por nome, SKU ou código de barras |
| GET | `/products/:id` | Detalhe do produto |
| POST | `/products` | Cadastrar produto |
| PATCH | `/products/:id` | Editar produto, inclusive ativar e inativar |
| DELETE | `/products/:id` | Excluir produto sem vendas |
| GET | `/categories` | Listar categorias |
| POST | `/categories` | Cadastrar categoria |
| PATCH | `/categories/:id` | Editar categoria |
| POST | `/products/:id/image` | Enviar imagem do produto, gravada em disco no servidor da API |
| GET | `/products/:id/image` | Ler a imagem, com a mesma autorização do produto |
| DB | `products` | Cadastro, preço, unidade, SKU, código de barras e status |
| DB | `categories` | Organização dos produtos |

## Critérios de aceite

- **CA-1** · Dado um administrador autenticado, quando cadastrar um produto com nome, SKU, custo inicial, preço de venda e unidade válidos, então a API deverá responder `201` com o produto ativo e a listagem deverá exibi-lo.
- **CA-2** · Dado um produto existente no mesmo tenant, quando cadastrar outro produto com o mesmo SKU, então a API deverá responder `409` e a tela deverá exibir “Já existe um produto com este SKU”.
- **CA-3** · Dado um código de barras já utilizado no mesmo tenant, quando tentar salvá-lo em outro produto, então a API deverá responder `409` e a tela deverá exibir “Código de barras já cadastrado”.
- **CA-4** · Dado um produto ativo, quando pesquisar por nome, SKU ou código de barras, então a listagem deverá retornar somente produtos correspondentes e autorizados.
- **CA-5** · Dado um produto com vendas registradas, quando o administrador chamar `DELETE /products/:id`, então a API deverá responder `422` sem excluir o registro, e a opção de inativação deverá permanecer disponível na tela.
- **CA-6** · Dado um produto inativo, quando o operador pesquisar no PDV, então o produto não deverá aparecer como item disponível para venda.
- **CA-7** · Dado um formulário com preço de venda ou custo negativo, quando tentar salvar, então a API deverá responder `400` e o campo inválido deverá apresentar mensagem de validação.
- **CA-8** · Dado que não existam produtos cadastrados, quando abrir a listagem, então deverá ser exibido o estado vazio “Nenhum produto cadastrado” e a ação “Cadastrar produto”.
- **CA-9** · Dado um usuário operador, quando chamar `POST /products` ou `PATCH /products/:id` diretamente na API, então a API deverá responder `403` e nada deverá ser gravado.

## Fora de escopo

- Variações complexas de produto, grade de tamanho e cor.
- Kits, composição e ficha técnica.
- Importação em massa por planilha.
- Integração com catálogo de marketplaces.
- Gestão de fornecedores.

## Riscos e perguntas

- O SKU será obrigatório e digitado pelo usuário ou gerado automaticamente? Bloqueia CA-1 e os testes de duplicidade.
- O catálogo será compartilhado entre lojas do mesmo tenant ou cada loja terá seu próprio cadastro? Bloqueia a definição de unicidade e o escopo de `store_id`.
- Quais unidades de venda existirão (un, kg, L, m...)? As quantidades são guardadas em milésimos da unidade (SPEC-003). Bloqueia a lista de unidades do cadastro, não o CA-1.
- Onde as imagens serão armazenadas? Decidido em 2026-12-03: em disco no servidor da API, por enquanto. Com mais de uma instância da API, ou num servidor sem disco persistente, será preciso migrar para armazenamento compatível com S3.
- Quais formatos e tamanho máximo de imagem serão aceitos? Não bloqueia nenhum critério; bloqueia a implementação do upload.
- Preços e custos são valores em dinheiro: seguem a convenção de centavos inteiros do índice das specs.

---

Conferência antes de aprovar (ou rode a skill `revisar-spec`):

- [ ] Todo critério vira um teste automático sem interpretação
- [ ] Há pelo menos um caso de erro (recusa, sem permissão, dado inválido) e um de borda (lista vazia, limite, fuso, tela estreita)
- [ ] Todo endpoint ou integração citado existe no contrato, ou está em "Pendências de outros times"
- [x] "Fora de escopo" tem pelo menos um item
- [ ] Nenhuma pergunta aberta bloqueia o `CA-1`
