export type Unidade = 'un' | 'kg'

export interface Produto {
  id: string
  codigo_barras: string | null
  nome: string
  categoria: string
  unidade: Unidade
  preco_venda: number | null
  estoque_minimo: number | null
  ativo: boolean
  atualizado_em: string
}

export interface Compra {
  id: string
  fornecedor: string | null
  data: string // AAAA-MM-DD, no fuso do celular
  cancelada_em: string | null
  criado_em: string
  atualizado_em: string
}

export interface Movimento {
  id: string
  produto_id: string
  compra_id: string | null
  venda_id?: string | null
  tipo: 'compra' | 'contagem' | 'venda'
  quantidade: number // positiva entra, negativa sai
  /** Na compra, quanto foi pago. Na venda, quanto a mercadoria tinha custado (null se não se sabe). */
  custo_total: number | null
  /** Só na venda: quanto o cliente pagou pelo item. */
  valor_total?: number | null
  criado_em: string
}

export interface Cliente {
  id: string
  nome: string
  telefone: string | null
  ativo: boolean
  atualizado_em: string
}

export interface Venda {
  id: string
  cliente_id: string | null
  total: number
  cancelada_em: string | null
  criado_em: string
  atualizado_em: string
}

export type Forma = 'dinheiro' | 'pix' | 'debito' | 'credito'
export type FormaVenda = Forma | 'fiado'
export const FORMAS: Record<FormaVenda, string> = {
  dinheiro: 'Dinheiro',
  pix: 'Pix',
  debito: 'Cartão de débito',
  credito: 'Cartão de crédito',
  fiado: 'Fiado',
}

/** Uma linha do livro caixa. Fiado é anotado aqui, mas só entra no caixa quando o cliente paga (recebimento). */
export interface Lancamento {
  id: string
  tipo: 'venda' | 'recebimento' | 'entrada' | 'saida'
  forma: FormaVenda
  valor: number
  descricao: string | null
  venda_id: string | null
  cliente_id: string | null
  cancelado_em: string | null
  criado_em: string
  atualizado_em: string
}

export interface Base {
  produtos: Produto[]
  clientes: Cliente[]
  compras: Compra[]
  vendas: Venda[]
  movimentos: Movimento[]
  lancamentos: Lancamento[]
}
export type Tabela = keyof Base | 'loja'

export const ID_LOJA = '00000000-0000-4000-8000-000000000001'
/** Uma linha só, igual em todos os celulares da loja. */
export interface Loja {
  id: string
  pix_chave: string | null
  pix_nome: string | null
  pix_cidade: string | null
  atualizado_em: string
}

export const CATEGORIAS = ['Mercearia', 'Bebidas', 'Carnes', 'Frios e laticínios', 'Hortifruti', 'Padaria', 'Limpeza', 'Higiene', 'Outros']
