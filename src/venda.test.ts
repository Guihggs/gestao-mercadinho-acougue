import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { banco, cancelarLancamento, cancelarVenda, registrarLancamento, registrarRecebimento, salvarCliente, salvarCompra, salvarProduto, salvarVenda } from './banco'
import { calcularSaldos, campoMoeda, hojeLocal, linkWhatsapp, saldosClientes, resumoCaixa, resumoPorDia, textoRecibo } from './regras'
import { gerarExemplo } from './exemplo'

const HOJE = hojeLocal()
const tudo = async () => ({
  produtos: await banco.produtos.toArray(),
  clientes: await banco.clientes.toArray(),
  compras: await banco.compras.toArray(),
  vendas: await banco.vendas.toArray(),
  movimentos: await banco.movimentos.toArray(),
  lancamentos: await banco.lancamentos.toArray(),
})
const estoque = async () => {
  const d = await tudo()
  return calcularSaldos(d.movimentos, d.compras, d.vendas).get('p')
}
const caixa = async () => resumoCaixa(await tudo(), HOJE, HOJE)
const pausa = () => new Promise((r) => setTimeout(r, 3))

beforeEach(async () => {
  await Promise.all(banco.tables.map((t) => t.clear()))
  await salvarProduto({ id: 'p', nome: 'Alcatra', codigo_barras: null, categoria: 'Carnes', unidade: 'kg', preco_venda: 50, estoque_minimo: null, ativo: true })
  await salvarCliente({ id: 'c', nome: 'Maria', telefone: '61999990000', ativo: true })
  await salvarCompra({ fornecedor: '', data: HOJE, itens: [{ produto_id: 'p', quantidade: 10, custo_total: 300 }] })
  await pausa()
})
const vender = (pagamentos: { forma: 'dinheiro' | 'pix' | 'fiado'; valor: number }[], cliente_id: string | null = null) =>
  salvarVenda({ cliente_id, itens: [{ produto_id: 'p', quantidade: 2, valor_total: 100 }], pagamentos })

test('a venda baixa o estoque sem mexer no custo médio', async () => {
  await vender([{ forma: 'pix', valor: 100 }])
  expect(await estoque()).toEqual({ quantidade: 8, custo: 30 })
})

test('a venda guarda o custo da mercadoria naquele momento', async () => {
  await vender([{ forma: 'pix', valor: 100 }])
  await salvarCompra({ fornecedor: '', data: HOJE, itens: [{ produto_id: 'p', quantidade: 8, custo_total: 800 }] })
  expect((await caixa()).lucro).toBe(40)
})

test('recusa venda com pagamento que não fecha com o total', async () => {
  await expect(vender([{ forma: 'pix', valor: 90 }])).rejects.toThrow('não fecha')
  expect(await banco.vendas.count()).toBe(0)
})

test('recusa fiado sem cliente', async () => {
  await expect(vender([{ forma: 'fiado', valor: 100 }])).rejects.toThrow('cliente')
})

test('fiado vira dívida do cliente e não entra no caixa', async () => {
  await vender([{ forma: 'dinheiro', valor: 30 }, { forma: 'fiado', valor: 70 }], 'c')
  const c = await caixa()
  expect([c.vendido, c.totalEntradas, c.entradas.dinheiro, c.fiado]).toEqual([100, 30, 30, 70])
  expect(saldosClientes(await tudo()).get('c')).toBe(70)
})

test('receber fiado diminui a dívida e entra no caixa, sem contar como venda nova', async () => {
  await vender([{ forma: 'fiado', valor: 100 }], 'c')
  await registrarRecebimento('c', 40, 'pix')
  const c = await caixa()
  expect(saldosClientes(await tudo()).get('c')).toBe(60)
  expect([c.vendido, c.totalEntradas, c.entradas.pix]).toEqual([100, 40, 40])
})

test('cancelar a venda devolve o estoque, a dívida e o caixa', async () => {
  const id = await vender([{ forma: 'dinheiro', valor: 30 }, { forma: 'fiado', valor: 70 }], 'c')
  await cancelarVenda(id)
  const c = await caixa()
  expect((await estoque())!.quantidade).toBe(10)
  expect(saldosClientes(await tudo()).get('c') ?? 0).toBe(0)
  expect([c.vendido, c.totalEntradas, c.lucro, c.fiado]).toEqual([0, 0, 0, 0])
})

test('saídas: compra de mercadoria e despesa; o que foi cancelado não conta', async () => {
  await registrarLancamento({ tipo: 'saida', forma: 'dinheiro', valor: 25, descricao: 'Gelo' })
  await registrarLancamento({ tipo: 'entrada', forma: 'dinheiro', valor: 50, descricao: 'Troco inicial' })
  const errado = await registrarLancamento({ tipo: 'saida', forma: 'pix', valor: 999, descricao: 'Engano' })
  await cancelarLancamento(errado)
  const c = await caixa()
  expect([c.totalEntradas, c.totalSaidas, c.saldo]).toEqual([50, 325, -275])
})

test('o caixa separa os dias', async () => {
  await vender([{ forma: 'pix', valor: 100 }])
  const c = resumoCaixa(await tudo(), '2020-01-01', '2020-01-31')
  expect([c.vendido, c.totalSaidas, c.linhas.length]).toEqual([0, 0, 0])
})

test('resumo diário de um mês soma o mesmo que o mês inteiro', () => {
  const d = gerarExemplo(new Date(2026, 11, 29, 15))
  const dias = resumoPorDia(d, new Date(2026, 11, 1), new Date(2026, 11, 31))
  expect(dias.length).toBe(31)
  expect(dias[0].dia).toBe('2026-12-01')
  expect(dias.reduce((t, x) => t + Math.round(x.vendido * 100), 0)).toBe(Math.round(resumoCaixa(d, '2026-12-01', '2026-12-31').vendido * 100))
  expect(dias[30].vendido).toBe(0)
})

test('avisa quando há venda sem custo conhecido', async () => {
  await salvarProduto({ id: 'q', nome: 'Pão', codigo_barras: null, categoria: 'Padaria', unidade: 'un', preco_venda: 1, estoque_minimo: null, ativo: true })
  await salvarVenda({ cliente_id: null, itens: [{ produto_id: 'q', quantidade: 5, valor_total: 5 }], pagamentos: [{ forma: 'pix', valor: 5 }] })
  const c = await caixa()
  expect([c.lucro, c.vendidoSemCusto]).toEqual([0, 5])
})

test('preço aparece no campo com centavos', () => {
  expect([campoMoeda(49.9), campoMoeda(1234.5), campoMoeda(null)]).toEqual(['49,90', '1234,50', ''])
})

test('link do WhatsApp com e sem telefone', () => {
  expect(linkWhatsapp('(61) 99999-0000', 'Oi & tchau')).toBe('https://wa.me/5561999990000?text=Oi%20%26%20tchau')
  expect(linkWhatsapp('+55 61 99999-0000', 'x')).toBe('https://wa.me/5561999990000?text=x')
  expect(linkWhatsapp(null, 'x')).toBe('https://wa.me/?text=x')
})

test('recibo traz itens, total, pagamentos e aviso de que não é fiscal', async () => {
  const id = await vender([{ forma: 'dinheiro', valor: 30 }, { forma: 'fiado', valor: 70 }], 'c')
  const t = textoRecibo(await tudo(), id).replace(/\u00a0/g, ' ')
  for (const parte of ['Alcatra', '2 kg', 'R$ 100,00', 'Dinheiro: R$ 30,00', 'Fiado: R$ 70,00', 'Maria', 'sem valor fiscal']) expect(t).toContain(parte)
})

test('os dados de exemplo são coerentes', () => {
  const d = gerarExemplo(new Date(2026, 11, 29, 15))
  const saldos = calcularSaldos(d.movimentos, d.compras, d.vendas)
  expect(d.produtos.length).toBeGreaterThan(20)
  expect([...saldos.values()].every((s) => s.quantidade >= 0 && s.custo != null)).toBe(true)
  for (const v of d.vendas) {
    const itens = d.movimentos.filter((m) => m.venda_id === v.id).reduce((t, m) => t + Math.round(m.valor_total! * 100), 0)
    const pagos = d.lancamentos.filter((l) => l.venda_id === v.id).reduce((t, l) => t + Math.round(l.valor * 100), 0)
    expect([itens, pagos]).toEqual([Math.round(v.total * 100), Math.round(v.total * 100)])
  }
  expect(Math.max(...[...d.vendas, ...d.lancamentos, ...d.movimentos].map((x) => Date.parse(x.criado_em)))).toBeLessThanOrEqual(new Date(2026, 11, 29, 15).getTime())
  expect([...saldosClientes(d).values()].some((x) => x > 0)).toBe(true)
  expect(resumoCaixa(d, '2026-12-29', '2026-12-29').vendido).toBeGreaterThan(0)
  expect(resumoCaixa(d, '2026-12-01', '2026-12-29').lucro).toBeGreaterThan(0)
})
