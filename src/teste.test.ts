import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { banco, cancelarCompra, registrarContagem, salvarCompra, salvarProduto } from './banco'
import { calcularSaldos, idDoCodigo, lerMoeda, lerNumero, normalizarCodigo } from './regras'
import { SemConexao, sincronizar } from './sincronia'

const produto = (id: string, nome = 'Arroz') => ({ id, nome, codigo_barras: null, categoria: 'Mercearia', unidade: 'un' as const, preco_venda: 5, estoque_minimo: null, ativo: true })
const saldo = async (id: string) => calcularSaldos(await banco.movimentos.toArray(), await banco.compras.toArray(), []).get(id)

/** Servidor de mentira com o mesmo contrato que usamos do Supabase. */
function servidor() {
  const tabelas: Record<string, Map<string, any>> = { loja: new Map(), clientes: new Map(), produtos: new Map(), compras: new Map(), vendas: new Map(), movimentos: new Map(), lancamentos: new Map() }
  let relogio = Date.parse('2026-01-01T00:00:00Z')
  const s = { tabelas, fora: false, recusar: new Set<string>(), aoGravar: async () => {} }
  const nuvem = {
    from: (t: string) => ({
      async upsert(linhas: any[], o: { ignoreDuplicates: boolean }) {
        if (s.fora) return { error: { message: 'fetch failed' }, status: 0 }
        if (linhas.some((l) => s.recusar.has(l.id))) return { error: { message: 'recusado' }, status: 400 }
        for (const l of linhas) if (!(o.ignoreDuplicates && tabelas[t].has(l.id))) tabelas[t].set(l.id, { ...l, servidor_em: new Date((relogio += 1000)).toISOString() })
        await s.aoGravar()
        return { error: null, status: 201 }
      },
      select: () => {
        let desde = ''
        const q = {
          gte: (_: string, v: string) => ((desde = v), q),
          order: () => q,
          range: async (a: number, b: number) =>
            s.fora ? { error: { message: 'x' }, status: 0 } : { data: [...tabelas[t].values()].filter((l) => l.servidor_em >= desde).sort((x, y) => (x.servidor_em < y.servidor_em ? -1 : 1)).slice(a, b + 1), error: null, status: 200 },
        }
        return q
      },
    }),
  } as unknown as SupabaseClient
  return Object.assign(s, { nuvem })
}

beforeEach(() => Promise.all(banco.tables.map((t) => t.clear())))

test('números digitados à brasileira', () => {
  expect([lerNumero('1.234,56'), lerNumero('12,5'), lerNumero('1.500'), lerNumero(''), lerNumero('abc'), lerNumero('-3'), lerNumero('.')]).toEqual([1234.56, 12.5, 1.5, null, null, null, null])
  expect([lerMoeda('R$ 1.500'), lerMoeda('1.500,90'), lerMoeda('4.99')]).toEqual([1500, 1500.9, 4.99])
})

test('UPC-A e EAN-13 são o mesmo produto', async () => {
  expect(normalizarCodigo('012345678905')).toBe('0012345678905')
  expect(await idDoCodigo('7891000100103')).toBe(await idDoCodigo('7891000100103'))
  expect(await idDoCodigo('7891000100103')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
})

test('custo médio, contagem e compra cancelada', async () => {
  await salvarProduto(produto('p'))
  await salvarCompra({ fornecedor: '', data: '2026-01-01', itens: [{ produto_id: 'p', quantidade: 10, custo_total: 20 }] })
  await new Promise((r) => setTimeout(r, 5))
  const segunda = await salvarCompra({ fornecedor: '', data: '2026-01-02', itens: [{ produto_id: 'p', quantidade: 10, custo_total: 40 }] })
  expect(await saldo('p')).toEqual({ quantidade: 20, custo: 3 })
  await new Promise((r) => setTimeout(r, 5))
  await registrarContagem('p', 18, 3)
  expect(await saldo('p')).toEqual({ quantidade: 18, custo: 3 })
  await cancelarCompra(segunda)
  expect(await saldo('p')).toEqual({ quantidade: 8, custo: 2 })
})

test('sem conexão nada se perde, e tudo sobe quando volta', async () => {
  const s = servidor()
  s.fora = true
  await salvarProduto(produto('p'))
  await salvarCompra({ fornecedor: 'Atacado', data: '2026-01-01', itens: [{ produto_id: 'p', quantidade: 2, custo_total: 9 }] })
  await expect(sincronizar(s.nuvem)).rejects.toBeInstanceOf(SemConexao)
  expect(await banco.fila.count()).toBe(3)
  s.fora = false
  await sincronizar(s.nuvem)
  expect(await banco.fila.count()).toBe(0)
  expect(s.tabelas.movimentos.size).toBe(1)
  // Celular novo: baixa tudo e chega ao mesmo estoque.
  await Promise.all(banco.tables.map((t) => t.clear()))
  await sincronizar(s.nuvem)
  expect(await saldo('p')).toEqual({ quantidade: 2, custo: 4.5 })
})

test('edição feita durante o envio não é perdida nem sobrescrita', async () => {
  const s = servidor()
  await salvarProduto(produto('p', 'Antes'))
  s.aoGravar = async () => {
    s.aoGravar = async () => {}
    await salvarProduto(produto('p', 'Depois'))
  }
  await sincronizar(s.nuvem)
  expect((await banco.produtos.get('p'))!.nome).toBe('Depois')
  expect(await banco.fila.count()).toBe(1)
  await sincronizar(s.nuvem)
  expect(s.tabelas.produtos.get('p').nome).toBe('Depois')
})

test('uma linha recusada não segura as outras', async () => {
  const s = servidor()
  s.recusar.add('ruim')
  await salvarProduto(produto('ruim'))
  await salvarProduto(produto('boa'))
  await sincronizar(s.nuvem)
  expect(s.tabelas.produtos.has('boa')).toBe(true)
  expect((await banco.fila.toArray()).map((f) => [f.id, f.erro])).toEqual([['ruim', 'recusado']])
  expect(await banco.produtos.count()).toBe(2)
})

test('baixa mais de uma página', async () => {
  const s = servidor()
  await s.nuvem.from('produtos').upsert(Array.from({ length: 2300 }, (_, i) => ({ ...produto('p' + i), atualizado_em: 'x' })), { ignoreDuplicates: false } as never)
  await sincronizar(s.nuvem)
  expect(await banco.produtos.count()).toBe(2300)
})
