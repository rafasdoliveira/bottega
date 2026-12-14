import { ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { isUUID } from 'class-validator'

import { violouUnicidade } from '../common/database/erros-do-banco.js'
import { CategoriesRepository } from './categories.repository.js'

const MENSAGEM_NOME_EM_USO = 'Já existe uma categoria com este nome'

@Injectable()
export class CategoriesService {
  constructor(private readonly categorias: CategoriesRepository) {}

  listar() {
    return this.categorias.listar()
  }

  /** A categoria do tenant da sessão, ou `undefined`: a RLS esconde as dos outros tenants. */
  buscar(id: string) {
    return isUUID(id) ? this.categorias.buscar(id) : Promise.resolve(undefined)
  }

  async criar(tenantId: string, nome: string) {
    try {
      return await this.categorias.criar(tenantId, nome.trim())
    } catch (erro) {
      if (violouUnicidade(erro, 'categories_nome_key'))
        throw new ConflictException(MENSAGEM_NOME_EM_USO)
      throw erro
    }
  }

  async renomear(id: string, nome: string) {
    let categoria
    try {
      categoria = isUUID(id) ? await this.categorias.renomear(id, nome.trim()) : undefined
    } catch (erro) {
      if (violouUnicidade(erro, 'categories_nome_key'))
        throw new ConflictException(MENSAGEM_NOME_EM_USO)
      throw erro
    }
    if (!categoria) throw new NotFoundException('Categoria não encontrada')
    return categoria
  }
}
