# ADR-009 · Representar dinheiro e quantidades como inteiros, com o texto formatado vindo da API

- **Situação:** aceita
- **Data:** 2026-12-03
- **Decisores:** responsável pelo produto
- **Relacionadas:** SPEC-002, SPEC-003, SPEC-004, SPEC-005, SPEC-007

## Contexto

O sistema calcula totais, troco, custo médio e margem. No TypeScript, `number` é ponto flutuante binário: `0.1 + 0.2` dá `0.30000000000000004`, e erros assim aparecem em totais e no fechamento de caixa. Há também produtos vendidos por peso ou volume (ex.: 1,250 kg). O custo médio de uma entrada raramente é um número exato de centavos (R$ 10,00 ÷ 3), e arredondá-lo a cada entrada acumula diferença.

## Decisão

- **Dinheiro:** inteiros em centavos no banco (`bigint`) e na API (R$ 80,00 = `8000`).
- **Custo médio:** inteiro em centésimos de centavo (R$ 3,3333 = `33333`). É arredondado para centavos, meio para cima, só ao ser exibido e ao ser copiado para a venda.
- **Quantidades:** inteiros em milésimos da unidade do produto (1 un = `1000`; 1,250 kg = `1250`). Produto vendido por unidade só aceita múltiplos de `1000`.
- **Formatação:** a API devolve, junto de cada valor, o texto pronto para exibição em pt-BR, com o sufixo `Formatted` (`total: 8000`, `totalFormatted: "R$ 80,00"`; `quantityFormatted: "1,250 kg"`). O frontend exibe esse texto e não faz conta de dinheiro.
- Toda conta com dinheiro e quantidade usa só inteiros. Divisões arredondam meio para cima, em uma função única da API.

## Alternativas consideradas

- **`numeric` no banco e string decimal na API (`"80.00"`):** precisão exata, mas exige uma biblioteca decimal no frontend e no backend para qualquer conta, e é fácil alguém converter para `number` sem perceber.
- **Custo médio em centavos:** mais simples, mas acumula erro de arredondamento a cada entrada (SPEC-003 CA-11).
- **Formatar no frontend:** o caminho mais comum, mas espalharia a regra de formatação e de arredondamento pelas telas.

## Consequências

- **Ganhamos:** contas exatas sem biblioteca decimal, uma única regra de arredondamento e formatação idêntica em todas as telas e no CSV.
- **Pagamos:** o driver `pg` devolve `bigint` como string, então a API precisa convertê-lo (o `Number` é exato até 2^53, que equivale a R$ 90 trilhões). As respostas ficam maiores, e quem lê a API precisa saber a escala de cada campo.
- **Rever quando:** o sistema precisar de várias moedas ou de câmbio.
- **Regra no código:** utilitários de dinheiro e quantidade da API; tipos `bigint` nos scripts SQL; SPEC-003 CA-10 a CA-13.

---

Conferência antes de aceitar:

- [ ] O contexto se entende sem ter participado da conversa
- [ ] Há pelo menos uma alternativa real, com o motivo da recusa
- [ ] Há pelo menos uma consequência negativa
- [ ] A decisão diz onde é verificada (teste, lint, hook, AGENTS.md)
