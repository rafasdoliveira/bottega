import { randomUUID } from 'node:crypto'

import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { criarApp, entrar } from '../test/app.js'
import {
  comoAdmin,
  criarLoja,
  criarProduto,
  criarTenant,
  criarUsuario,
  definirSaldo,
  esperarTravaNoBanco,
  permitirEstoqueNegativo,
} from '../test/cenario.js'

async function linhas(sql: string, valores: unknown[]) {
  return comoAdmin(async (c) => (await c.query(sql, valores)).rows)
}

const vendasDaLoja = (loja: string) =>
  linhas('SELECT * FROM sales WHERE store_id = $1 ORDER BY number', [loja])
const itensDaVenda = (id: string) =>
  linhas('SELECT * FROM sale_items WHERE sale_id = $1 ORDER BY position', [id])
const pagamentosDaVenda = (id: string) =>
  linhas('SELECT * FROM sale_payments WHERE sale_id = $1 ORDER BY position', [id])
const baixasDaLoja = (loja: string) =>
  linhas(`SELECT * FROM stock_movements WHERE store_id = $1 AND type = 'sale'`, [loja])
const dinheiroNoCaixa = (sessao: string) =>
  linhas('SELECT * FROM cash_movements WHERE cash_session_id = $1', [sessao])

async function saldo(loja: string, produto: string) {
  const [linha] = await linhas(
    'SELECT current_stock FROM product_stocks WHERE store_id = $1 AND product_id = $2',
    [loja, produto],
  )
  return Number(linha.current_stock)
}

async function abrirCaixa(tenantId: string, loja: string, usuario: string) {
  const [linha] = await linhas(
    `INSERT INTO cash_sessions (tenant_id, store_id, user_id, opening_amount)
     VALUES ($1, $2, $3, 0) RETURNING id`,
    [tenantId, loja, usuario],
  )
  return linha.id as string
}

async function configurarLoja(loja: string, coluna: string, valor: unknown) {
  await linhas(`UPDATE store_settings SET ${coluna} = $2 WHERE store_id = $1`, [loja, valor])
}

describe('vendas (SPEC-004)', () => {
  let app: INestApplication

  beforeAll(async () => {
    app = await criarApp()
  })

  afterAll(async () => {
    await app.close()
  })

  async function pessoa(tenantId: string, papel: 'admin' | 'operator', lojas: string[] = []) {
    const usuario = await criarUsuario({ tenantId, papel, lojas })
    return { id: usuario.id, token: (await entrar(app, usuario.email)).accessToken }
  }

  /** Loja com um operador de caixa aberto e 10 unidades de um produto de R$ 80,00. */
  async function cenario({ preco = 8000, comCaixa = true } = {}) {
    const tenantId = await criarTenant()
    const loja = await criarLoja(tenantId)
    const operador = await pessoa(tenantId, 'operator', [loja])
    const caixa = comCaixa ? await abrirCaixa(tenantId, loja, operador.id) : ''
    const produto = await criarProduto({ tenantId, nome: 'Café', sku: 'CAFE', preco })
    await definirSaldo(tenantId, loja, produto, 10000, 33350)
    return { tenantId, loja, operador, caixa, produto }
  }

  function vender(token: string, loja: string, corpo: object, chave: string | null = randomUUID()) {
    const requisicao = request(app.getHttpServer())
      .post('/sales')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Store-Id', loja)
    if (chave) requisicao.set('Idempotency-Key', chave)
    return requisicao.send(corpo)
  }

  const umItem = (productId: string, quantity = 1000) => [{ productId, quantity }]
  const pix = (amount: number) => [{ method: 'pix', amount }]

  it('CA-4 · desconto de 10% sobre R$ 100,00 dá total de R$ 90,00 e grava 1000', async () => {
    // Arrange
    const { loja, operador, produto } = await cenario({ preco: 10000 })

    // Act
    const resposta = await vender(operador.token, loja, {
      items: umItem(produto),
      discount: { type: 'percent', value: 10 },
      payments: pix(9000),
    })

    // Assert
    expect(resposta.status).toBe(201)
    expect(resposta.body).toMatchObject({ total: 9000, totalFormatted: 'R$ 90,00' })
    expect(await vendasDaLoja(loja)).toMatchObject([
      { subtotal: '10000', discount: '1000', total: '9000' },
    ])
  })

  it('CA-5 · R$ 50,00 em PIX e R$ 30,00 em dinheiro gravam dois pagamentos que somam o total', async () => {
    // Arrange
    const { loja, operador, caixa, produto } = await cenario()

    // Act
    const resposta = await vender(operador.token, loja, {
      items: umItem(produto),
      payments: [...pix(5000), { method: 'cash', amount: 3000 }],
    })

    // Assert
    expect(resposta.status).toBe(201)
    expect(await pagamentosDaVenda(resposta.body.id)).toMatchObject([
      { method: 'pix', amount: '5000', received_amount: null, change_amount: null },
      { method: 'cash', amount: '3000', received_amount: '3000', change_amount: '0' },
    ])
    expect(await dinheiroNoCaixa(caixa)).toMatchObject([
      { type: 'sale', amount: '3000', sale_id: resposta.body.id, user_id: operador.id },
    ])
  })

  it('CA-6 · R$ 100,00 em dinheiro numa venda de R$ 80,00 grava o troco, e o caixa recebe só o aplicado', async () => {
    // Arrange
    const { loja, operador, caixa, produto } = await cenario()

    // Act
    const resposta = await vender(operador.token, loja, {
      items: umItem(produto),
      payments: [{ method: 'cash', amount: 10000 }],
    })

    // Assert
    expect(resposta.status).toBe(201)
    expect(resposta.body.payments).toMatchObject([{ changeAmountFormatted: 'R$ 20,00' }])
    expect(await pagamentosDaVenda(resposta.body.id)).toMatchObject([
      { amount: '8000', received_amount: '10000', change_amount: '2000' },
    ])
    expect(await dinheiroNoCaixa(caixa)).toMatchObject([{ amount: '8000' }])
  })

  it('CA-7 · pagamentos abaixo do total recebem 422 e nada é gravado', async () => {
    // Arrange
    const { loja, operador, produto } = await cenario()

    // Act
    const resposta = await vender(operador.token, loja, {
      items: umItem(produto),
      payments: pix(7999),
    })

    // Assert
    expect(resposta.status).toBe(422)
    expect(resposta.body.message).toBe('O valor dos pagamentos não cobre o total da venda')
    expect(await vendasDaLoja(loja)).toHaveLength(0)
  })

  it('CA-8 · quantidade acima do saldo recebe 422 com o nome do produto e desfaz a venda inteira', async () => {
    // Arrange
    const { tenantId, loja, operador, produto } = await cenario()
    const semSaldo = await criarProduto({ tenantId, nome: 'Açúcar', preco: 1000 })

    // Act
    const resposta = await vender(operador.token, loja, {
      items: [...umItem(produto), ...umItem(semSaldo)],
      payments: pix(9000),
    })

    // Assert
    expect(resposta.status).toBe(422)
    expect(resposta.body.message).toBe('Estoque insuficiente para Açúcar')
    expect(await vendasDaLoja(loja)).toHaveLength(0)
    expect(await baixasDaLoja(loja)).toHaveLength(0)
    expect(await saldo(loja, produto)).toBe(10000)
  })

  it('CA-8 · duas linhas do mesmo produto somam contra o saldo', async () => {
    // Arrange
    const { loja, operador, produto } = await cenario({ preco: 100 })

    // Act
    const resposta = await vender(operador.token, loja, {
      items: [...umItem(produto, 6000), ...umItem(produto, 5000)],
      payments: pix(1100),
    })

    // Assert
    expect(resposta.status).toBe(422)
    expect(await saldo(loja, produto)).toBe(10000)
  })

  it('com estoque negativo ligado na loja, a venda deixa o saldo negativo', async () => {
    // Arrange
    const { loja, operador, produto } = await cenario({ preco: 100 })
    await permitirEstoqueNegativo(loja)

    // Act
    const resposta = await vender(operador.token, loja, {
      items: umItem(produto, 11000),
      payments: pix(1100),
    })

    // Assert
    expect(resposta.status).toBe(201)
    expect(await saldo(loja, produto)).toBe(-1000)
  })

  it('CA-9 · o item guarda cópia de nome, SKU, preço e custo médio em centavos', async () => {
    // Arrange
    const { tenantId, loja, operador, produto } = await cenario()
    const { body } = await vender(operador.token, loja, {
      items: umItem(produto),
      payments: pix(8000),
    })
    await linhas(
      `UPDATE products SET name = 'Outro', sku = 'OUTRO', sale_price = 1 WHERE id = $1`,
      [produto],
    )
    await definirSaldo(tenantId, loja, produto, 10000, 99999)

    // Act
    const itens = await itensDaVenda(body.id)

    // Assert
    expect(itens).toMatchObject([
      { name: 'Café', sku: 'CAFE', unit: 'un', unit_price: '8000', unit_cost: '334' },
    ])
  })

  it('a baixa de estoque fica ligada à venda, com o custo médio inalterado', async () => {
    // Arrange
    const { loja, operador, produto } = await cenario()

    // Act
    const resposta = await vender(operador.token, loja, {
      items: umItem(produto, 2000),
      payments: pix(16000),
    })

    // Assert
    expect(await baixasDaLoja(loja)).toMatchObject([
      {
        sale_id: resposta.body.id,
        product_id: produto,
        user_id: operador.id,
        quantity: '-2000',
        stock_before: '10000',
        stock_after: '8000',
        average_cost_after: '33350',
      },
    ])
    expect(await saldo(loja, produto)).toBe(8000)
  })

  it('CA-10 · repetir a requisição devolve 200 com a mesma venda, mesmo com o caixa já fechado', async () => {
    // Arrange
    const { loja, operador, caixa, produto } = await cenario()
    const chave = randomUUID()
    const corpo = { items: umItem(produto), payments: pix(8000) }
    const primeira = await vender(operador.token, loja, corpo, chave)
    await linhas(
      `UPDATE cash_sessions SET status = 'closed', closed_at = now(), closed_by = user_id,
         counted_amount = 0, expected_amount = 0, difference = 0 WHERE id = $1`,
      [caixa],
    )

    // Act
    const repetida = await vender(operador.token, loja, corpo, chave)

    // Assert
    expect(primeira.status).toBe(201)
    expect(repetida.status).toBe(200)
    expect(repetida.body).toEqual(primeira.body)
    expect(await vendasDaLoja(loja)).toHaveLength(1)
    expect(await baixasDaLoja(loja)).toHaveLength(1)
  })

  it('CA-11 · operador sem caixa aberto recebe 422 na loja que exige caixa', async () => {
    // Arrange
    const { loja, operador, produto } = await cenario({ comCaixa: false })

    // Act
    const resposta = await vender(operador.token, loja, {
      items: umItem(produto),
      payments: pix(8000),
    })

    // Assert
    expect(resposta.status).toBe(422)
    expect(resposta.body.message).toBe('Abra o caixa antes de realizar uma venda')
    expect(await vendasDaLoja(loja)).toHaveLength(0)
  })

  it('CA-11 · o caixa aberto de outro operador não serve', async () => {
    // Arrange
    const { tenantId, loja, produto } = await cenario()
    const outro = await pessoa(tenantId, 'operator', [loja])

    // Act
    const resposta = await vender(outro.token, loja, {
      items: umItem(produto),
      payments: pix(8000),
    })

    // Assert
    expect(resposta.status).toBe(422)
  })

  it.each([
    { caso: 'R$ 15,00 em valor', desconto: { type: 'amount', value: 1500 }, pago: 8500 },
    { caso: '11% em percentual', desconto: { type: 'percent', value: 11 }, pago: 8900 },
  ])(
    'CA-13 · operador com limite de 10% recebe 403 ao dar $caso de desconto em R$ 100,00',
    async ({ desconto, pago }) => {
      // Arrange
      const { loja, operador, produto } = await cenario({ preco: 10000 })

      // Act
      const resposta = await vender(operador.token, loja, {
        items: umItem(produto),
        discount: desconto,
        payments: pix(pago),
      })

      // Assert
      expect(resposta.status).toBe(403)
      expect(resposta.body.message).toBe('Desconto acima do limite de 10% para operadores')
      expect(await vendasDaLoja(loja)).toHaveLength(0)
    },
  )

  it.each([
    { caso: 'com caixa aberto', comCaixa: true },
    { caso: 'sem caixa, na loja que não exige', comCaixa: false },
  ])('CA-14 · clique duplo grava uma venda e uma baixa ($caso)', async ({ comCaixa }) => {
    // Arrange
    const { loja, operador, produto } = await cenario({ comCaixa })
    await configurarLoja(loja, 'require_open_cash_session', comCaixa)
    const chave = randomUUID()
    const corpo = { items: umItem(produto), payments: pix(8000) }

    // Act
    const respostas = await Promise.all([
      vender(operador.token, loja, corpo, chave),
      vender(operador.token, loja, corpo, chave),
    ])

    // Assert
    expect(respostas.map((r) => r.status).sort()).toEqual([200, 201])
    expect(respostas[0].body.number).toBe(respostas[1].body.number)
    expect(await vendasDaLoja(loja)).toHaveLength(1)
    expect(await baixasDaLoja(loja)).toHaveLength(1)
  })

  it.each([
    { caso: 'itens', mudanca: { quantity: 2000, pago: 16000, metodo: 'pix' } },
    { caso: 'forma de pagamento', mudanca: { quantity: 1000, pago: 8000, metodo: 'debit_card' } },
  ])('CA-15 · a mesma chave com outros dados ($caso) recebe 422', async ({ mudanca }) => {
    // Arrange
    const { loja, operador, produto } = await cenario()
    const chave = randomUUID()
    await vender(operador.token, loja, { items: umItem(produto), payments: pix(8000) }, chave)

    // Act
    const resposta = await vender(
      operador.token,
      loja,
      {
        items: umItem(produto, mudanca.quantity),
        payments: [{ method: mudanca.metodo, amount: mudanca.pago }],
      },
      chave,
    )

    // Assert
    expect(resposta.status).toBe(422)
    expect(resposta.body.message).toBe('Esta venda já foi registrada com outros dados')
    expect(await vendasDaLoja(loja)).toHaveLength(1)
    expect(await saldo(loja, produto)).toBe(9000)
  })

  it('CA-15 · a mesma chave em outra loja recebe 422', async () => {
    // Arrange
    const { tenantId, loja, operador, produto } = await cenario()
    const outraLoja = await criarLoja(tenantId, 'Loja B')
    const admin = await pessoa(tenantId, 'admin')
    await abrirCaixa(tenantId, outraLoja, admin.id)
    await definirSaldo(tenantId, outraLoja, produto, 10000)
    const chave = randomUUID()
    const corpo = { items: umItem(produto), payments: pix(8000) }
    await vender(operador.token, loja, corpo, chave)

    // Act
    const resposta = await vender(admin.token, outraLoja, corpo, chave)

    // Assert
    expect(resposta.status).toBe(422)
    expect(await vendasDaLoja(outraLoja)).toHaveLength(0)
  })

  it('CA-16 · sem o cabeçalho Idempotency-Key recebe 400 e nada é gravado', async () => {
    // Arrange
    const { loja, operador, produto } = await cenario()

    // Act
    const resposta = await vender(
      operador.token,
      loja,
      { items: umItem(produto), payments: pix(8000) },
      null,
    )

    // Assert
    expect(resposta.status).toBe(400)
    expect(await vendasDaLoja(loja)).toHaveLength(0)
  })

  it('CA-17 · loja que não exige caixa vende em dinheiro sem gravar movimento de caixa', async () => {
    // Arrange
    const { tenantId, loja, operador, produto } = await cenario({ comCaixa: false })
    await configurarLoja(loja, 'require_open_cash_session', false)

    // Act
    const resposta = await vender(operador.token, loja, {
      items: umItem(produto),
      payments: [{ method: 'cash', amount: 8000 }],
    })

    // Assert
    expect(resposta.status).toBe(201)
    expect(await pagamentosDaVenda(resposta.body.id)).toMatchObject([
      { method: 'cash', amount: '8000' },
    ])
    expect(
      await linhas('SELECT 1 FROM cash_movements WHERE tenant_id = $1', [tenantId]),
    ).toHaveLength(0)
  })

  it('loja que não exige caixa ainda lança o dinheiro no caixa que estiver aberto', async () => {
    // Arrange
    const { loja, operador, caixa, produto } = await cenario()
    await configurarLoja(loja, 'require_open_cash_session', false)

    // Act
    await vender(operador.token, loja, {
      items: umItem(produto),
      payments: [{ method: 'cash', amount: 8000 }],
    })

    // Assert
    expect(await dinheiroNoCaixa(caixa)).toMatchObject([{ type: 'sale', amount: '8000' }])
  })

  it('CA-18 · R$ 90,00 em PIX numa venda de R$ 80,00 recebem 422 e nada é gravado', async () => {
    // Arrange
    const { loja, operador, produto } = await cenario()

    // Act
    const resposta = await vender(operador.token, loja, {
      items: umItem(produto),
      payments: pix(9000),
    })

    // Assert
    expect(resposta.status).toBe(422)
    expect(resposta.body.message).toBe(
      'Pagamentos em PIX ou cartão não podem passar do valor da venda',
    )
    expect(await vendasDaLoja(loja)).toHaveLength(0)
  })

  it('CA-19 · administrador dá 50% de desconto acima do limite do operador', async () => {
    // Arrange
    const { tenantId, loja, produto } = await cenario()
    const admin = await pessoa(tenantId, 'admin')
    await abrirCaixa(tenantId, loja, admin.id)

    // Act
    const resposta = await vender(admin.token, loja, {
      items: umItem(produto),
      discount: { type: 'percent', value: 50 },
      payments: pix(4000),
    })

    // Assert
    expect(resposta.status).toBe(201)
  })

  it('CA-20 · a venda recusada não consome número: depois da 41 vem a 42', async () => {
    // Arrange
    const { loja, operador, produto } = await cenario()
    await linhas('UPDATE stores SET last_sale_number = 41 WHERE id = $1', [loja])
    const recusada = await vender(operador.token, loja, {
      items: umItem(produto, 11000),
      payments: pix(88000),
    })

    // Act
    const concluida = await vender(operador.token, loja, {
      items: umItem(produto),
      payments: pix(8000),
    })

    // Assert
    expect(recusada.status).toBe(422)
    expect(concluida.body.number).toBe(42)
  })

  it('vendas simultâneas com os produtos em ordem trocada não se travam e recebem números seguidos', async () => {
    // Arrange
    const { tenantId, loja, operador, produto } = await cenario({ preco: 100 })
    const admin = await pessoa(tenantId, 'admin')
    await abrirCaixa(tenantId, loja, admin.id)
    const outro = await criarProduto({ tenantId, preco: 100 })
    await definirSaldo(tenantId, loja, outro, 10000)
    const itens = [...umItem(produto), ...umItem(outro)]

    // Act
    const respostas = await Promise.all(
      [0, 1, 2, 3, 4, 5].map((i) =>
        vender(i % 2 ? admin.token : operador.token, loja, {
          items: i % 2 ? itens : itens.toReversed(),
          payments: pix(200),
        }),
      ),
    )

    // Assert
    expect(respostas.map((r) => r.status)).toEqual([201, 201, 201, 201, 201, 201])
    expect(respostas.map((r) => r.body.number).sort()).toEqual([1, 2, 3, 4, 5, 6])
    expect(await saldo(loja, produto)).toBe(4000)
  })

  it('vende quantidade fracionada de produto por peso', async () => {
    // Arrange
    const { tenantId, loja, operador } = await cenario()
    const queijo = await criarProduto({ tenantId, unidade: 'kg', preco: 3990 })
    await definirSaldo(tenantId, loja, queijo, 2000)

    // Act
    const resposta = await vender(operador.token, loja, {
      items: umItem(queijo, 1250),
      payments: pix(4988),
    })

    // Assert
    expect(resposta.status).toBe(201)
    expect(resposta.body.items).toMatchObject([
      { quantityFormatted: '1,250 kg', subtotalFormatted: 'R$ 49,88' },
    ])
  })

  it('a resposta não traz o custo do produto, que o operador não vê', async () => {
    // Arrange
    const { loja, operador, produto } = await cenario()

    // Act
    const resposta = await vender(operador.token, loja, {
      items: umItem(produto),
      payments: pix(8000),
    })

    // Assert
    expect(JSON.stringify(resposta.body)).not.toMatch(/cost/i)
  })

  it('produto inativo recebe 422 e nada é gravado', async () => {
    // Arrange
    const { tenantId, loja, operador } = await cenario()
    const inativo = await criarProduto({ tenantId, nome: 'Chá', status: 'inactive', preco: 100 })
    await definirSaldo(tenantId, loja, inativo, 10000)

    // Act
    const resposta = await vender(operador.token, loja, {
      items: umItem(inativo),
      payments: pix(100),
    })

    // Assert
    expect(resposta.status).toBe(422)
    expect(await vendasDaLoja(loja)).toHaveLength(0)
  })

  it('produto de outra empresa recebe 404', async () => {
    // Arrange
    const { loja, operador } = await cenario()
    const alheio = await criarProduto({ tenantId: await criarTenant('Empresa B') })

    // Act
    const resposta = await vender(operador.token, loja, {
      items: umItem(alheio),
      payments: pix(1000),
    })

    // Assert
    expect(resposta.status).toBe(404)
  })

  it.each([
    { caso: 'carrinho vazio', corpo: { items: [] }, campo: 'items' },
    { caso: 'lista dentro da lista de itens', corpo: { items: [[]] }, campo: 'items' },
    { caso: 'objeto no lugar da lista de itens', corpo: { items: {} }, campo: 'items' },
    { caso: 'item nulo', corpo: { items: [null] }, campo: 'items' },
    { caso: 'lista dentro dos pagamentos', corpo: { payments: [[]] }, campo: 'payments' },
    { caso: 'pagamento nulo', corpo: { payments: [null] }, campo: 'payments' },
    { caso: 'desconto nulo', corpo: { discount: null }, campo: 'discount' },
    { caso: 'quantidade zero', corpo: { quantity: 0 }, campo: 'items' },
    { caso: 'fração de produto por unidade', corpo: { quantity: 1500 }, campo: 'items' },
    { caso: 'total acima do limite', corpo: { quantity: 1_000_000_000_000 }, campo: 'items' },
    {
      caso: 'forma de pagamento desconhecida',
      corpo: { payments: [{ method: 'boleto', amount: 8000 }] },
      campo: 'payments',
    },
    {
      caso: 'dois pagamentos em dinheiro',
      corpo: {
        payments: [
          { method: 'cash', amount: 4000 },
          { method: 'cash', amount: 4000 },
        ],
      },
      campo: 'payments',
    },
    {
      caso: 'desconto acima de 100%',
      corpo: { discount: { type: 'percent', value: 101 } },
      campo: 'discount',
    },
    {
      caso: 'desconto maior que o subtotal',
      corpo: { discount: { type: 'amount', value: 8001 } },
      campo: 'discount',
    },
  ])('$caso recebe 400 no campo $campo e nada é gravado', async ({ corpo, campo }) => {
    // Arrange
    const { loja, operador, produto } = await cenario()
    const { quantity = 1000, ...resto } = corpo as { quantity?: number }

    // Act
    const resposta = await vender(operador.token, loja, {
      items: umItem(produto, quantity),
      payments: pix(8000),
      ...resto,
    })

    // Assert
    expect(resposta.status).toBe(400)
    expect(resposta.body.fields).toHaveProperty(campo)
    expect(await vendasDaLoja(loja)).toHaveLength(0)
  })

  it('venda que chega durante o fechamento do caixa espera e é recusada', async () => {
    // Arrange
    const { loja, operador, caixa, produto } = await cenario()

    // Act
    const resposta = await comoAdmin(async (c) => {
      await c.query('BEGIN')
      await c.query(
        `UPDATE cash_sessions SET status = 'closed', closed_at = now(), closed_by = user_id,
           counted_amount = 0, expected_amount = 0, difference = 0 WHERE id = $1`,
        [caixa],
      )
      const venda = vender(operador.token, loja, {
        items: umItem(produto),
        payments: pix(8000),
      }).then((r) => r)
      await esperarTravaNoBanco(c)
      await c.query('COMMIT')
      return venda
    })

    // Assert
    expect(resposta.status).toBe(422)
    expect(resposta.body.message).toBe('Abra o caixa antes de realizar uma venda')
    expect(await vendasDaLoja(loja)).toHaveLength(0)
  })

  it('venda que chega durante uma movimentação do produto espera e parte do saldo novo', async () => {
    // Arrange
    const { loja, operador, produto } = await cenario()

    // Act
    const resposta = await comoAdmin(async (c) => {
      await c.query('BEGIN')
      await c.query(
        'UPDATE product_stocks SET current_stock = 1000 WHERE store_id = $1 AND product_id = $2',
        [loja, produto],
      )
      const venda = vender(operador.token, loja, {
        items: umItem(produto, 2000),
        payments: pix(16000),
      }).then((r) => r)
      await esperarTravaNoBanco(c)
      await c.query('COMMIT')
      return venda
    })

    // Assert
    expect(resposta.status).toBe(422)
    expect(await saldo(loja, produto)).toBe(1000)
  })

  it('venda fracionada que chega durante a troca da unidade para un espera e é recusada', async () => {
    // Arrange
    const { tenantId, loja, operador } = await cenario()
    const queijo = await criarProduto({ tenantId, unidade: 'kg', preco: 1000 })
    await definirSaldo(tenantId, loja, queijo, 5000)

    // Act
    const resposta = await comoAdmin(async (c) => {
      await c.query('BEGIN')
      await c.query(`UPDATE products SET unit = 'un' WHERE id = $1`, [queijo])
      const venda = vender(operador.token, loja, {
        items: umItem(queijo, 1500),
        payments: pix(1500),
      }).then((r) => r)
      await esperarTravaNoBanco(c)
      await c.query('COMMIT')
      return venda
    })

    // Assert
    expect(resposta.status).toBe(400)
    expect(await saldo(loja, queijo)).toBe(5000)
  })

  it('venda de total zero, com 100% de desconto do administrador, dispensa pagamento', async () => {
    // Arrange
    const { tenantId, loja, produto } = await cenario()
    const admin = await pessoa(tenantId, 'admin')
    await abrirCaixa(tenantId, loja, admin.id)

    // Act
    const resposta = await vender(admin.token, loja, {
      items: umItem(produto),
      discount: { type: 'percent', value: 100 },
      payments: [],
    })

    // Assert
    expect(resposta.status).toBe(201)
    expect(resposta.body.total).toBe(0)
  })

  it('SPEC-002 CA-5 · produto com venda recebe 422 ao ser excluído e continua cadastrado', async () => {
    // Arrange
    const { tenantId, loja, operador, produto } = await cenario()
    const admin = await pessoa(tenantId, 'admin')
    await vender(operador.token, loja, { items: umItem(produto), payments: pix(8000) })

    // Act
    const resposta = await request(app.getHttpServer())
      .delete(`/products/${produto}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .set('X-Store-Id', loja)

    // Assert
    expect(resposta.status).toBe(422)
    expect(resposta.body.message).toBe(
      'Produto com movimentações de estoque não pode ser excluído; inative-o',
    )
    expect(await linhas('SELECT 1 FROM products WHERE id = $1', [produto])).toHaveLength(1)
  })

  it('SPEC-005 CA-5 · o resumo do caixa separa PIX e cartões, que não entram no esperado', async () => {
    // Arrange
    const { loja, operador, caixa, produto } = await cenario()
    await vender(operador.token, loja, {
      items: umItem(produto, 2000),
      payments: [
        ...pix(5000),
        { method: 'credit_card', amount: 2000 },
        { method: 'debit_card', amount: 1000 },
        { method: 'cash', amount: 10000 },
      ],
    })

    // Act
    const resposta = await request(app.getHttpServer())
      .get(`/cash-sessions/${caixa}/summary`)
      .set('Authorization', `Bearer ${operador.token}`)
      .set('X-Store-Id', loja)

    // Assert
    expect(resposta.body).toMatchObject({
      pixSales: 5000,
      pixSalesFormatted: 'R$ 50,00',
      creditCardSales: 2000,
      debitCardSales: 1000,
      cashSales: 8000,
      expectedCash: 8000,
    })
  })

  it('SPEC-008 CA-4 · com o limite da loja em 5%, operador recebe 403 ao dar 6% de desconto', async () => {
    // Arrange
    const { loja, operador, produto } = await cenario({ preco: 10000 })
    await configurarLoja(loja, 'operator_max_discount_percent', 5)

    // Act
    const resposta = await vender(operador.token, loja, {
      items: umItem(produto),
      discount: { type: 'percent', value: 6 },
      payments: pix(9400),
    })

    // Assert
    expect(resposta.status).toBe(403)
  })

  it('o banco não mostra vendas, itens nem pagamentos a outra empresa', async () => {
    // Arrange
    const { loja, operador, produto } = await cenario()
    await vender(operador.token, loja, { items: umItem(produto), payments: pix(8000) })
    const outra = await criarTenant('Empresa B')

    // Act
    const visiveis = await comoAdmin(async (c) => {
      await c.query('BEGIN')
      await c.query('SET LOCAL ROLE bottega_api')
      await c.query(`SELECT set_config('app.tenant_id', $1, true)`, [outra])
      const { rows } = await c.query(
        `SELECT (SELECT count(*) FROM sales) + (SELECT count(*) FROM sale_items)
           + (SELECT count(*) FROM sale_payments) AS total`,
      )
      return Number(rows[0].total)
    })

    // Assert
    expect(visiveis).toBe(0)
  })
})
