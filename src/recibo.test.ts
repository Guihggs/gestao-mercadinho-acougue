import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { gerarRecibo } from './recibo'
import type { Base } from './tipos'

const LOGO = 'data:image/png;base64,' + readFileSync('src/logo-recibo.png').toString('base64')
const base = (itens: [nome: string, unidade: string, quantidade: number, valor: number][], cliente: string | null = 'Conceição Araújo') =>
  ({
    vendas: [{ id: 'v', cliente_id: cliente && 'c', total: itens.reduce((s, i) => s + i[3], 0), criado_em: '2026-12-29T18:30:00Z', cancelada_em: null }],
    clientes: cliente ? [{ id: 'c', nome: cliente }] : [],
    produtos: itens.map(([nome, unidade], i) => ({ id: 'p' + i, nome, unidade })),
    movimentos: itens.map(([, , q, valor], i) => ({ id: 'm' + i, venda_id: 'v', produto_id: 'p' + i, quantidade: -q, valor_total: valor })),
    lancamentos: [{ id: 'l', venda_id: 'v', forma: 'pix', valor: 100 }],
    compras: [],
  }) as unknown as Base

const abrir = async (d: Base) => {
  const f = await gerarRecibo(d, 'v', LOGO)
  const bruto = new TextDecoder('latin1').decode(await f.arrayBuffer())
  // O texto fica em (…) Tj, com parênteses e barras escapados.
  const texto = [...bruto.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map((m) => m[1].replace(/\\(.)/g, '$1')).join('\n')
  const [, largura, altura] = bruto.match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/)!.map(Number)
  return { f, bruto, texto, largura, altura }
}

test('o recibo é um PDF com cliente, itens, total e pagamento', async () => {
  const { f, bruto, texto } = await abrir(base([['Picanha', 'kg', 1.25, 87.5], ['Açúcar (1 kg)', 'un', 2, 12.5]]))
  expect(f.type).toBe('application/pdf')
  expect(f.name).toMatch(/^recibo-mercadinho-2026-12-29.*\.pdf$/)
  expect(bruto.startsWith('%PDF-')).toBe(true)
  for (const t of ['Conceição Araújo', 'Picanha', '1,25 kg', 'R$ 87,50', 'Açúcar (1 kg)', 'R$ 100,00', 'Pix', 'Recibo sem valor fiscal']) expect(texto).toContain(t)
})

test('o recibo leva a logo e fica leve para mandar pelo celular', async () => {
  const { f, bruto } = await abrir(base([['Picanha', 'kg', 1, 100]]))
  expect(bruto).toContain('/Subtype /Image')
  expect(f.size).toBeLessThan(150_000)
})

test('venda grande continua em uma página só, de 80 mm, mais comprida', async () => {
  const curto = await abrir(base([['Picanha', 'kg', 1, 100]]))
  const longo = await abrir(base(Array.from({ length: 60 }, (_, i) => ['Produto ' + i, 'un', 1, 1])))
  expect(longo.altura).toBeGreaterThan(curto.altura + 400)
  expect(longo.largura).toBeCloseTo(80 * (72 / 25.4), 0)
  expect(longo.bruto.match(/\/Type \/Page\b/g)).toHaveLength(1)
  expect(longo.texto).toContain('Produto 59')
})

test('nome comprido quebra em linhas e caractere sem suporte some', async () => {
  const { texto } = await abrir(base([['Linguiça toscana apimentada artesanal da casa com queijo coalho e ervas 🔥', 'kg', 1, 100]], null))
  const linhas = texto.split('\n')
  expect(linhas.some((l) => l.startsWith('Linguiça toscana'))).toBe(true)
  expect(linhas.every((l) => l.length < 50)).toBe(true)
  expect(texto).toContain('ervas')
  expect(texto).not.toContain('Cliente')
  expect(texto).not.toMatch(/[Ø=Ý]/)
})
