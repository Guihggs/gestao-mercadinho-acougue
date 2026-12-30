// O aplicativo (TypeScript) e o banco (SQL) calculam estoque, custo, fiado e caixa cada um do seu jeito.
// Aqui os dois partem dos mesmos dados e precisam chegar ao mesmo resultado.
process.env.TZ = 'America/Sao_Paulo'
import { execFileSync } from 'node:child_process'
const { gerarExemplo } = await import('../src/exemplo.ts')
const { calcularSaldos, resumoCaixa, saldosClientes } = await import('../src/regras.ts')

const consultar = (sql: string) =>
  execFileSync('psql', [process.env.DATABASE_URL!, '-XAtF', '|', '-c', sql], { encoding: 'utf8' }).trim().split('\n').map((l) => l.split('|'))
const base = gerarExemplo(new Date(2026, 11, 27, 20), 120)
let falhas = 0
const igual = (nome: string, a: number, b: number, folga = 0.005) => {
  if (!(Math.abs(a - b) < folga)) (falhas++, console.error('DIFERENTE', nome, a, b))
}

const saldos = calcularSaldos(base.movimentos, base.compras, base.vendas)
const estoque = consultar('select produto_id, quantidade, custo_medio from v_estoque')
igual('produtos', estoque.length, saldos.size)
for (const [id, q, custo] of estoque) {
  igual('estoque ' + id, saldos.get(id)!.quantidade, Number(q))
  igual('custo ' + id, saldos.get(id)!.custo!, Number(custo), 1e-6)
}
const dividas = [...saldosClientes(base)].filter(([, v]) => v > 0)
const fiado = consultar('select cliente_id, sum(em_aberto) from v_fiado_aberto group by 1')
igual('clientes devendo', fiado.length, dividas.length)
for (const [id, v] of dividas) igual('fiado ' + id, v, Number(fiado.find(([c]) => c === id)?.[1]))

const caixa = resumoCaixa(base, '2026-01-01', '2026-12-31')
const [[entrou, saiu]] = consultar('select sum(entrou), sum(saiu) from v_caixa_por_dia')
const [[receita, lucro]] = consultar('select sum(receita), sum(lucro) from v_vendas_por_dia')
igual('entradas', caixa.totalEntradas, Number(entrou))
igual('saídas', caixa.totalSaidas, Number(saiu))
igual('receita', caixa.vendido, Number(receita))
igual('lucro', caixa.lucro, Number(lucro))
console.log(falhas ? `${falhas} diferenças` : `Aplicativo e banco concordam: ${estoque.length} produtos, ${fiado.length} clientes com fiado, caixa, receita e lucro.`)
process.exit(falhas ? 1 : 0)
