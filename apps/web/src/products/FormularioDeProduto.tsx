import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import type { Categoria } from '../categories/api'
import { mensagemDoErro } from '@/shared/api/client'
import { Aviso } from '@/shared/formularios/Aviso'
import { Campo } from '@/shared/formularios/Campo'
import { aplicarErrosDoServidor } from '@/shared/formularios/erros-do-servidor'
import { Button } from '@/shared/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card'
import { Field, FieldGroup } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'
import { NativeSelect, NativeSelectOption } from '@/shared/ui/native-select'

import { alterarProduto, criarProduto, type DadosDoProduto, type Produto } from './api'
import {
  centavosParaTexto,
  milesimosParaTexto,
  paraCentavos,
  paraMilesimos,
} from '@/shared/formatacao/valores'

const UNIDADES = [
  { valor: 'un', nome: 'Unidade (un)' },
  { valor: 'kg', nome: 'Quilo (kg)' },
  { valor: 'L', nome: 'Litro (L)' },
  { valor: 'm', nome: 'Metro (m)' },
] as const

// As mensagens seguem as da API (SPEC-002)
const esquema = z
  .object({
    name: z.string().trim().min(1, 'Informe o nome do produto'),
    sku: z.string(),
    barcode: z.string(),
    unit: z.enum(['un', 'kg', 'L', 'm']),
    salePrice: z
      .string()
      .refine(
        (texto) => paraCentavos(texto) !== null,
        'Informe um preço de venda igual ou maior que zero',
      ),
    categoryId: z.string(),
    minStock: z
      .string()
      .refine(
        (texto) => paraMilesimos(texto) !== null,
        'Informe um estoque mínimo igual ou maior que zero',
      ),
  })
  .refine((dados) => dados.unit !== 'un' || (paraMilesimos(dados.minStock) ?? 0) % 1000 === 0, {
    path: ['minStock'],
    message: 'Informe uma quantidade inteira para produto vendido por unidade',
  })

type Formulario = z.infer<typeof esquema>

function valoresIniciais(produto: Produto | undefined): Formulario {
  if (!produto) {
    return {
      name: '',
      sku: '',
      barcode: '',
      unit: 'un',
      salePrice: '',
      categoryId: '',
      minStock: '',
    }
  }
  return {
    name: produto.name,
    sku: produto.sku,
    barcode: produto.barcode ?? '',
    unit: produto.unit,
    salePrice: centavosParaTexto(produto.salePrice),
    categoryId: produto.category?.id ?? '',
    minStock: milesimosParaTexto(produto.minStock),
  }
}

function paraApi(dados: Formulario): DadosDoProduto {
  return {
    name: dados.name,
    sku: dados.sku.trim() || null,
    barcode: dados.barcode.trim() || null,
    unit: dados.unit,
    salePrice: paraCentavos(dados.salePrice)!,
    categoryId: dados.categoryId || null,
    minStock: paraMilesimos(dados.minStock)!,
  }
}

export function FormularioDeProduto({
  produto,
  categorias,
  aoSalvar,
  aoCancelar,
}: {
  produto?: Produto
  categorias: Categoria[]
  aoSalvar: (produto: Produto) => void
  aoCancelar: () => void
}) {
  const [erro, setErro] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Formulario>({
    resolver: zodResolver(esquema),
    defaultValues: valoresIniciais(produto),
  })

  async function salvar(dados: Formulario) {
    setErro(null)
    try {
      const enviado = paraApi(dados)
      // Na edição, o SKU em branco volta como erro da API ("Informe o SKU"), em vez de ser gerado
      const salvo = produto
        ? await alterarProduto(produto.id, { ...enviado, sku: dados.sku.trim() })
        : await criarProduto(enviado)
      aoSalvar(salvo)
    } catch (falha) {
      if (!aplicarErrosDoServidor(falha, setError)) setErro(mensagemDoErro(falha))
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{produto ? `Editar ${produto.name}` : 'Novo produto'}</h2>
        </CardTitle>
        <CardDescription>
          Nome, catálogo e preço valem para todas as lojas; o estoque mínimo, só para esta.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit(salvar)}>
          <FieldGroup>
            {erro && <Aviso texto={erro} tipo="erro" />}
            <Campo rotulo="Nome" erro={errors.name?.message}>
              <Input {...register('name')} />
            </Campo>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="SKU" erro={errors.sku?.message}>
                <Input placeholder="Gerado automaticamente" {...register('sku')} />
              </Campo>
              <Campo rotulo="Código de barras" erro={errors.barcode?.message}>
                <Input inputMode="numeric" {...register('barcode')} />
              </Campo>
              <Campo rotulo="Unidade" erro={errors.unit?.message}>
                <NativeSelect className="w-full" {...register('unit')}>
                  {UNIDADES.map((unidade) => (
                    <NativeSelectOption key={unidade.valor} value={unidade.valor}>
                      {unidade.nome}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Campo>
              <Campo rotulo="Preço de venda (R$)" erro={errors.salePrice?.message}>
                <Input inputMode="decimal" placeholder="0,00" {...register('salePrice')} />
              </Campo>
              <Campo rotulo="Categoria" erro={errors.categoryId?.message}>
                <NativeSelect className="w-full" {...register('categoryId')}>
                  <NativeSelectOption value="">Sem categoria</NativeSelectOption>
                  {categorias.map((categoria) => (
                    <NativeSelectOption key={categoria.id} value={categoria.id}>
                      {categoria.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Campo>
              <Campo rotulo="Estoque mínimo nesta loja" erro={errors.minStock?.message}>
                <Input inputMode="decimal" placeholder="0" {...register('minStock')} />
              </Campo>
            </div>
            <Field orientation="horizontal">
              <Button type="submit" disabled={isSubmitting}>
                Salvar produto
              </Button>
              <Button type="button" variant="ghost" onClick={aoCancelar}>
                Cancelar
              </Button>
            </Field>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}
