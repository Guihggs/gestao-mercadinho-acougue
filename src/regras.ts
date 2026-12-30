import { FORMAS, type Base, type Compra, type Forma, type Lancamento, type Movimento, type Venda } from './tipos.ts'

/** Lê números como o brasileiro digita: "1.234,56", "12,5" ou "12.5". Vazio ou inválido vira null. */
export function lerNumero(texto: string): number | null {
  let t = texto.replace(/[R$\s]/g, '')
  if (!t) return null
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  if (!/^\d*\.?\d*$/.test(t) || !/\d/.test(t)) return null
  return Number(t)
}

/** Dinheiro: "1.500" é mil e quinhentos (em peso, 1.500 é um quilo e meio). */
export function lerMoeda(texto: string): number | null {
  const t = texto.replace(/[R$\s]/g, '')
  return /^\d{1,3}(\.\d{3})+$/.test(t) ? Number(t.replace(/\./g, '')) : lerNumero(t)
}

export const arredondar = (n: number, casas: number) => {
  const f = 10 ** casas
  return Math.round((n + Math.sign(n) * Number.EPSILON) * f) / f
}

const fmtMoeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const moeda = (n: number) => fmtMoeda.format(n)

export const quantidade = (n: number, unidade: string) =>
  `${n.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} ${unidade}`

/** Texto de um número para preencher um campo, sem separador de milhar. */
export const paraCampo = (n: number | null) => (n == null ? '' : String(n).replace('.', ','))

export const campoMoeda = (n: number | null) => (n == null ? '' : n.toFixed(2).replace('.', ','))

/** UPC-A (12 dígitos) é um EAN-13 com zero à esquerda; leitores devolvem um ou outro. */
export function normalizarCodigo(codigo: string): string {
  const c = codigo.trim().replace(/\s/g, '')
  return /^\d{12}$/.test(c) ? '0' + c : c
}

export const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function hojeLocal(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const dataBr = (iso: string) => iso.split('-').reverse().join('/')

export const idsCancelados = (...listas: { id: string; cancelada_em: string | null }[][]) =>
  new Set(listas.flat().filter((x) => x.cancelada_em).map((x) => x.id))

export interface Saldo {
  quantidade: number
  /** Custo médio por unidade ou quilo; null enquanto não houver entrada com custo. */
  custo: number | null
}

/**
 * Estoque e custo médio de cada produto, refeitos a partir dos movimentos em ordem.
 * Movimentos de compras e vendas canceladas não contam.
 */
export function calcularSaldos(movimentos: Movimento[], compras: Compra[], vendas: Venda[]): Map<string, Saldo> {
  const canceladas = idsCancelados(compras, vendas)
  const saldos = new Map<string, Saldo>()
  const ordenados = [...movimentos].sort(
    (a, b) => Date.parse(a.criado_em) - Date.parse(b.criado_em) || (a.id < b.id ? -1 : 1),
  )
  for (const m of ordenados) {
    if (canceladas.has(m.compra_id ?? m.venda_id ?? '')) continue
    const s = saldos.get(m.produto_id) ?? { quantidade: 0, custo: null }
    if (m.quantidade > 0 && m.custo_total != null) {
      const custoNovo = m.custo_total / m.quantidade
      const antes = Math.max(s.quantidade, 0)
      s.custo = s.custo == null ? custoNovo : (antes * s.custo + m.custo_total) / (antes + m.quantidade)
    }
    s.quantidade = arredondar(s.quantidade + m.quantidade, 3)
    saldos.set(m.produto_id, s)
  }
  return saldos
}

/** Id fixo para cada código de barras: dois celulares sem sinal que cadastrem o mesmo produto geram uma linha só. */
export async function idDoCodigo(codigo: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('mercadinho:produto:' + codigo))).slice(0, 16)
  bytes[6] = (bytes[6] & 0x0f) | 0x80
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const h = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** Soma em centavos, para não acumular erro de casa decimal. */
export const somar = (valores: number[]) => valores.reduce((t, v) => t + Math.round(v * 100), 0) / 100

const lancamentosValidos = (d: Pick<Base, 'lancamentos' | 'vendas'>) => {
  const canceladas = idsCancelados(d.vendas)
  return d.lancamentos.filter((l) => !l.cancelado_em && !canceladas.has(l.venda_id ?? ''))
}

/** Quanto cada cliente deve. */
export function saldosClientes(d: Pick<Base, 'lancamentos' | 'vendas'>): Map<string, number> {
  const saldos = new Map<string, number>()
  for (const l of lancamentosValidos(d)) {
    if (!l.cliente_id) continue
    const v = l.tipo === 'recebimento' ? -l.valor : l.forma === 'fiado' ? l.valor : 0
    if (v) saldos.set(l.cliente_id, somar([saldos.get(l.cliente_id) ?? 0, v]))
  }
  return saldos
}

export interface LinhaCaixa {
  id: string
  tipo: Lancamento['tipo'] | 'compra'
  sentido: 'entra' | 'sai' | 'fiado'
  valor: number
  criado_em: string
  lancamento?: Lancamento
  compra?: Compra
}

/** Livro caixa de um período, com datas AAAA-MM-DD incluídas. */
export function resumoCaixa(d: Base, de: string, ate: string) {
  const noPeriodo = (dia: string) => dia >= de && dia <= ate
  const diaDe = (iso: string) => hojeLocal(new Date(iso))
  const linhas: LinhaCaixa[] = lancamentosValidos(d)
    .filter((l) => noPeriodo(diaDe(l.criado_em)))
    .map((l) => ({ id: l.id, tipo: l.tipo, sentido: l.forma === 'fiado' ? 'fiado' : l.tipo === 'saida' ? 'sai' : 'entra', valor: l.valor, criado_em: l.criado_em, lancamento: l }))
  for (const c of d.compras) {
    if (c.cancelada_em || !noPeriodo(c.data)) continue
    const valor = somar(d.movimentos.filter((m) => m.compra_id === c.id).map((m) => m.custo_total ?? 0))
    if (valor) linhas.push({ id: c.id, tipo: 'compra', sentido: 'sai', valor, criado_em: c.criado_em, compra: c })
  }
  linhas.sort((a, b) => Date.parse(b.criado_em) - Date.parse(a.criado_em))

  const total = (f: (l: LinhaCaixa) => boolean) => somar(linhas.filter(f).map((l) => l.valor))
  const entrou = (forma: Forma) => total((l) => l.sentido === 'entra' && l.lancamento?.forma === forma)
  const vendas = new Set(d.vendas.filter((v) => !v.cancelada_em && noPeriodo(diaDe(v.criado_em))).map((v) => v.id))
  const itens = d.movimentos.filter((m) => m.venda_id && vendas.has(m.venda_id))
  const comCusto = itens.filter((m) => m.custo_total != null)
  const totalEntradas = total((l) => l.sentido === 'entra')
  const totalSaidas = total((l) => l.sentido === 'sai')
  return {
    linhas,
    entradas: { dinheiro: entrou('dinheiro'), pix: entrou('pix'), debito: entrou('debito'), credito: entrou('credito') } satisfies Record<Forma, number>,
    totalEntradas,
    totalSaidas,
    saldo: somar([totalEntradas, -totalSaidas]),
    fiado: total((l) => l.sentido === 'fiado'),
    vendido: total((l) => l.tipo === 'venda'),
    numeroVendas: vendas.size,
    /** Venda menos custo da mercadoria; não desconta despesas da loja. */
    lucro: somar(comCusto.flatMap((m) => [m.valor_total ?? 0, -m.custo_total!])),
    vendidoSemCusto: somar(itens.filter((m) => m.custo_total == null).map((m) => m.valor_total ?? 0)),
  }
}

/** Venda e lucro de cada dia do período, numa passada só. */
export function resumoPorDia(d: Base, de: Date, ate: Date) {
  const dias = new Map<string, { dia: string; data: Date; vendido: number; lucro: number; vendidoSemCusto: number; numeroVendas: number }>()
  for (let x = new Date(de.getFullYear(), de.getMonth(), de.getDate()); x <= ate; x = new Date(x.getFullYear(), x.getMonth(), x.getDate() + 1)) {
    const dia = hojeLocal(x)
    dias.set(dia, { dia, data: x, vendido: 0, lucro: 0, vendidoSemCusto: 0, numeroVendas: 0 })
  }
  const diaDaVenda = new Map<string, NonNullable<ReturnType<typeof dias.get>>>()
  for (const v of d.vendas) {
    const r = v.cancelada_em ? undefined : dias.get(hojeLocal(new Date(v.criado_em)))
    if (!r) continue
    diaDaVenda.set(v.id, r)
    r.vendido = somar([r.vendido, v.total])
    r.numeroVendas++
  }
  for (const m of d.movimentos) {
    const r = m.venda_id ? diaDaVenda.get(m.venda_id) : undefined
    if (!r) continue
    if (m.custo_total == null) r.vendidoSemCusto = somar([r.vendidoSemCusto, m.valor_total ?? 0])
    else r.lucro = somar([r.lucro, m.valor_total ?? 0, -m.custo_total])
  }
  return [...dias.values()]
}

export function linkWhatsapp(telefone: string | null, texto: string): string {
  let n = (telefone ?? '').replace(/\D/g, '')
  if (n.length === 10 || n.length === 11) n = '55' + n
  return `https://wa.me/${n}?text=${encodeURIComponent(texto)}`
}

export const telefoneBr = (t: string) => {
  const n = t.replace(/\D/g, '')
  return n.length === 11 ? `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}` : n.length === 10 ? `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}` : t
}

export function textoRecibo(d: Base, venda_id: string): string {
  const v = d.vendas.find((x) => x.id === venda_id)!
  const cliente = d.clientes.find((c) => c.id === v.cliente_id)
  const itens = d.movimentos.filter((m) => m.venda_id === venda_id)
  const pagos = d.lancamentos.filter((l) => l.venda_id === venda_id)
  return [
    '*Mercadinho Exemplo*',
    new Date(v.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }),
    ...(cliente ? [`Cliente: ${cliente.nome}`] : []),
    '',
    ...itens.map((m) => {
      const p = d.produtos.find((x) => x.id === m.produto_id)
      return `${p?.nome ?? 'Produto'}, ${quantidade(-m.quantidade, p?.unidade ?? '')}: ${moeda(m.valor_total ?? 0)}`
    }),
    '',
    `*Total: ${moeda(v.total)}*`,
    ...pagos.map((l) => `${FORMAS[l.forma]}: ${moeda(l.valor)}`),
    '',
    'Recibo sem valor fiscal. Obrigado pela preferência!',
  ].join('\n')
}
