import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common'

import { Papeis } from '../common/auth/permissoes.js'
import { type Sessao, SessaoAtual } from '../common/auth/sessao.js'
import { RequerLoja } from '../common/tenant/requer-loja.decorator.js'
import { AlterarProdutoDto, CriarProdutoDto, FiltroDeProdutosDto } from './dto/produto.dto.js'
import { ProductsService } from './products.service.js'

// Saldo e estoque mínimo vêm da loja selecionada (X-Store-Id), que o interceptor já conferiu
@Controller('products')
@RequerLoja()
export class ProductsController {
  constructor(private readonly produtos: ProductsService) {}

  @Get()
  listar(@Query() filtro: FiltroDeProdutosDto, @SessaoAtual() sessao: Sessao) {
    return this.produtos.listar(sessao.storeId!, filtro)
  }

  @Get(':id')
  buscar(@Param('id') id: string, @SessaoAtual() sessao: Sessao) {
    return this.produtos.buscar(sessao.storeId!, id)
  }

  @Post()
  @Papeis('admin')
  criar(@Body() dados: CriarProdutoDto, @SessaoAtual() sessao: Sessao) {
    return this.produtos.criar(sessao, sessao.storeId!, dados)
  }

  @Patch(':id')
  @Papeis('admin')
  alterar(
    @Param('id') id: string,
    @Body() dados: AlterarProdutoDto,
    @SessaoAtual() sessao: Sessao,
  ) {
    return this.produtos.alterar(sessao, sessao.storeId!, id, dados)
  }

  @Delete(':id')
  @Papeis('admin')
  @HttpCode(204)
  excluir(@Param('id') id: string) {
    return this.produtos.excluir(id)
  }
}
