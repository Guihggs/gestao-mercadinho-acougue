import Dexie, { type Table } from 'dexie'
import type { Cliente, Compra, Forma, FormaVenda, Lancamento, Loja, Movimento, Produto, Tabela, Venda } from './tipos'
import { ID_LOJA } from './tipos'
import { arredondar, calcularSaldos, somar } from './regras'

export interface Pendente {
  seq?: number
  tabela: Tabela
  id: string
  erro?: string
}

/** Sem um Supabase configurado, tudo acontece só no navegador, com dados inventados. */
export const modoExemplo = !import.meta.env.VITE_SUPABASE_URL

/** Tudo é lido e gravado aqui, no celular. A internet só entra em sincronia.ts. */
class Banco extends Dexie {
  produtos!: Table<Produto, string>
  compras!: Table<Compra, string>
  movimentos!: Table<Movimento, string>
  clientes!: Table<Cliente, string>
  vendas!: Table<Venda, string>
  lancamentos!: Table<Lancamento, string>
  loja!: Table<Loja, string>
  fila!: Table<Pendente, number>
  config!: Table<{ chave: string; valor: unknown }, string>
  constructor() {
    super(modoExemplo ? 'mercadinho-exemplo' : 'mercadinho')
    this.version(1).stores({
      produtos: 'id, codigo_barras',
      compras: 'id, criado_em',
      movimentos: 'id, produto_id, compra_id',
      fila: '++seq, [tabela+id]',
      config: 'chave',
    })
    this.version(2).stores({
      clientes: 'id',
      vendas: 'id, criado_em',
      lancamentos: 'id, venda_id, cliente_id',
      movimentos: 'id, produto_id, compra_id, venda_id',
    })
    this.version(3).stores({ loja: 'id' })
  }
}
export const banco = new Banco()

const agora = () => new Date().toISOString()

/** Coloca a linha na fila de envio; se já está lá, limpa o erro para tentar de novo. */
async function enfileirar(tabela: Tabela, id: string) {
  const ja = await banco.fila.where('[tabela+id]').equals([tabela, id]).first()
  // Sempre uma entrada nova: se um envio estiver em andamento, ele só apaga a que leu.
  if (ja) await banco.fila.delete(ja.seq!)
  await banco.fila.add({ tabela, id })
}

export async function salvarProduto(p: Omit<Produto, 'atualizado_em'>) {
  await banco.transaction('rw', banco.produtos, banco.fila, async () => {
    await banco.produtos.put({ ...p, atualizado_em: agora() })
    await enfileirar('produtos', p.id)
  })
}

export interface ItemCompra {
  produto_id: string
  quantidade: number
  custo_total: number
}

export async function salvarCompra(dados: { fornecedor: string; data: string; itens: ItemCompra[] }) {
  if (!dados.itens.length) throw new Error('Compra sem itens')
  const compra: Compra = {
    id: crypto.randomUUID(),
    fornecedor: dados.fornecedor.trim() || null,
    data: dados.data,
    cancelada_em: null,
    criado_em: agora(),
    atualizado_em: agora(),
  }
  await banco.transaction('rw', banco.compras, banco.movimentos, banco.fila, async () => {
    await banco.compras.add(compra)
    await enfileirar('compras', compra.id)
    for (const i of dados.itens) {
      const id = crypto.randomUUID()
      await banco.movimentos.add({
        id,
        produto_id: i.produto_id,
        compra_id: compra.id,
        tipo: 'compra',
        quantidade: arredondar(i.quantidade, 3),
        custo_total: arredondar(i.custo_total, 2),
        criado_em: compra.criado_em,
      })
      await enfileirar('movimentos', id)
    }
  })
  return compra.id
}

export async function cancelarCompra(id: string) {
  await banco.transaction('rw', banco.compras, banco.fila, async () => {
    await banco.compras.update(id, { cancelada_em: agora(), atualizado_em: agora() })
    await enfileirar('compras', id)
  })
}

async function saldoDe(produto_id: string) {
  const movimentos = await banco.movimentos.where('produto_id').equals(produto_id).toArray()
  return calcularSaldos(movimentos, await banco.compras.toArray(), await banco.vendas.toArray()).get(produto_id)
}

/** O dono conta o que há na prateleira; gravamos só a diferença para o que o sistema achava. */
export async function registrarContagem(produto_id: string, contado: number, custoUnitario: number | null) {
  await banco.transaction('rw', banco.compras, banco.vendas, banco.movimentos, banco.fila, async () => {
    const atual = (await saldoDe(produto_id))?.quantidade ?? 0
    const diferenca = arredondar(contado - atual, 3)
    if (diferenca === 0) return
    const id = crypto.randomUUID()
    await banco.movimentos.add({
      id,
      produto_id,
      compra_id: null,
      tipo: 'contagem',
      quantidade: diferenca,
      custo_total: diferenca > 0 && custoUnitario != null ? arredondar(custoUnitario * diferenca, 2) : null,
      criado_em: agora(),
    })
    await enfileirar('movimentos', id)
  })
}

export async function salvarCliente(c: Omit<Cliente, 'atualizado_em'>) {
  await banco.transaction('rw', banco.clientes, banco.fila, async () => {
    await banco.clientes.put({ ...c, atualizado_em: agora() })
    await enfileirar('clientes', c.id)
  })
}

export async function salvarPix(p: Pick<Loja, 'pix_chave' | 'pix_nome' | 'pix_cidade'>) {
  await banco.transaction('rw', banco.loja, banco.fila, async () => {
    await banco.loja.put({ id: ID_LOJA, ...p, atualizado_em: agora() })
    await enfileirar('loja', ID_LOJA)
  })
}

export interface ItemVenda {
  produto_id: string
  quantidade: number
  valor_total: number
}
export interface Pagamento {
  forma: FormaVenda
  valor: number
}

async function lancar(l: Pick<Lancamento, 'tipo' | 'forma' | 'valor'> & Partial<Lancamento>) {
  const id = crypto.randomUUID()
  const quando = l.criado_em ?? agora()
  await banco.lancamentos.add({ descricao: null, venda_id: null, cliente_id: null, cancelado_em: null, ...l, id, valor: arredondar(l.valor, 2), criado_em: quando, atualizado_em: quando })
  await enfileirar('lancamentos', id)
  return id
}

export async function salvarVenda(dados: { cliente_id: string | null; itens: ItemVenda[]; pagamentos: Pagamento[] }) {
  const total = somar(dados.itens.map((i) => i.valor_total))
  if (!dados.itens.length) throw new Error('Venda sem itens')
  if (somar(dados.pagamentos.map((p) => p.valor)) !== total) throw new Error('O pagamento não fecha com o total')
  if (dados.pagamentos.some((p) => p.forma === 'fiado') && !dados.cliente_id) throw new Error('Fiado precisa de um cliente')
  const quando = agora()
  const venda: Venda = { id: crypto.randomUUID(), cliente_id: dados.cliente_id, total, cancelada_em: null, criado_em: quando, atualizado_em: quando }
  await banco.transaction('rw', [banco.vendas, banco.compras, banco.movimentos, banco.lancamentos, banco.fila], async () => {
    // Os custos são lidos antes de gravar qualquer item desta venda.
    const custos = await Promise.all(dados.itens.map(async (i) => (await saldoDe(i.produto_id))?.custo ?? null))
    await banco.vendas.add(venda)
    await enfileirar('vendas', venda.id)
    for (const [n, i] of dados.itens.entries()) {
      const id = crypto.randomUUID()
      const custo = custos[n]
      const q = arredondar(i.quantidade, 3)
      await banco.movimentos.add({
        id,
        produto_id: i.produto_id,
        compra_id: null,
        venda_id: venda.id,
        tipo: 'venda',
        quantidade: -q,
        custo_total: custo == null ? null : arredondar(custo * q, 2),
        valor_total: arredondar(i.valor_total, 2),
        criado_em: quando,
      })
      await enfileirar('movimentos', id)
    }
    for (const p of dados.pagamentos) await lancar({ tipo: 'venda', ...p, venda_id: venda.id, cliente_id: dados.cliente_id, criado_em: quando })
  })
  return venda.id
}

export async function cancelarVenda(id: string) {
  await banco.transaction('rw', banco.vendas, banco.fila, async () => {
    await banco.vendas.update(id, { cancelada_em: agora(), atualizado_em: agora() })
    await enfileirar('vendas', id)
  })
}

export const registrarRecebimento = (cliente_id: string, valor: number, forma: Forma) =>
  banco.transaction('rw', banco.lancamentos, banco.fila, () => lancar({ tipo: 'recebimento', forma, valor, cliente_id }))

export const registrarLancamento = (l: { tipo: 'entrada' | 'saida'; forma: Forma; valor: number; descricao: string }) =>
  banco.transaction('rw', banco.lancamentos, banco.fila, () => lancar(l))

export async function cancelarLancamento(id: string) {
  await banco.transaction('rw', banco.lancamentos, banco.fila, async () => {
    await banco.lancamentos.update(id, { cancelado_em: agora(), atualizado_em: agora() })
    await enfileirar('lancamentos', id)
  })
}
