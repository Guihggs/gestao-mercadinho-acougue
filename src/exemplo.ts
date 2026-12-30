import { arredondar, hojeLocal, somar } from './regras.ts'
import type { Base, FormaVenda, Unidade } from './tipos.ts'

// nome, categoria, unidade, custo, preço de venda, compra típica, venda típica, estoque mínimo
const PRODUTOS: [string, string, Unidade, number, number, number, number, number][] = [
  ['Picanha', 'Carnes', 'kg', 48, 74.9, 14, 1.2, 4],
  ['Alcatra', 'Carnes', 'kg', 33, 49.9, 30, 1.1, 8],
  ['Contrafilé', 'Carnes', 'kg', 35, 52.9, 26, 1, 8],
  ['Acém', 'Carnes', 'kg', 21, 32.9, 45, 1.5, 10],
  ['Costela bovina', 'Carnes', 'kg', 17, 27.9, 40, 2, 10],
  ['Carne moída de segunda', 'Carnes', 'kg', 19, 29.9, 45, 0.9, 10],
  ['Linguiça toscana', 'Carnes', 'kg', 13.5, 22.9, 28, 0.8, 6],
  ['Coxa e sobrecoxa', 'Carnes', 'kg', 8.4, 14.9, 40, 1.4, 10],
  ['Arroz branco 5 kg', 'Mercearia', 'un', 21.5, 28.9, 40, 1, 8],
  ['Feijão carioca 1 kg', 'Mercearia', 'un', 5.8, 8.49, 50, 1, 12],
  ['Açúcar cristal 2 kg', 'Mercearia', 'un', 6.4, 9.29, 36, 1, 8],
  ['Café torrado 500 g', 'Mercearia', 'un', 22.9, 31.9, 30, 1, 6],
  ['Óleo de soja 900 ml', 'Mercearia', 'un', 6.2, 8.99, 48, 1, 12],
  ['Macarrão espaguete 500 g', 'Mercearia', 'un', 3.1, 4.99, 48, 2, 10],
  ['Farinha de mandioca 1 kg', 'Mercearia', 'un', 5.2, 8.5, 24, 1, 6],
  ['Leite integral 1 L', 'Frios e laticínios', 'un', 4.5, 5.99, 96, 3, 24],
  ['Queijo muçarela', 'Frios e laticínios', 'kg', 33, 49.9, 10, 0.3, 2],
  ['Presunto cozido', 'Frios e laticínios', 'kg', 21, 34.9, 8, 0.3, 2],
  ['Margarina 500 g', 'Frios e laticínios', 'un', 5.1, 7.99, 24, 1, 6],
  ['Refrigerante cola 2 L', 'Bebidas', 'un', 7.2, 10.99, 48, 1, 12],
  ['Cerveja lata 350 ml', 'Bebidas', 'un', 2.9, 4.49, 144, 6, 36],
  ['Água mineral 1,5 L', 'Bebidas', 'un', 1.7, 3.49, 48, 2, 12],
  ['Banana prata', 'Hortifruti', 'kg', 3.4, 6.49, 30, 1, 5],
  ['Tomate', 'Hortifruti', 'kg', 4.2, 7.99, 26, 0.8, 5],
  ['Cebola', 'Hortifruti', 'kg', 2.9, 5.49, 26, 0.7, 5],
  ['Detergente 500 ml', 'Limpeza', 'un', 1.8, 2.99, 48, 2, 12],
  ['Sabão em pó 800 g', 'Limpeza', 'un', 8.9, 13.49, 20, 1, 5],
  ['Papel higiênico 12 rolos', 'Higiene', 'un', 14.2, 20.9, 24, 1, 6],
]
// Peso de cada produto na escolha do cliente, na mesma ordem: poucos itens concentram a venda.
const PESOS = [2, 6, 5, 7, 4, 9, 6, 8, 7, 8, 4, 6, 6, 5, 2, 9, 4, 3, 3, 7, 8, 3, 6, 6, 5, 3, 2, 3]
const CLIENTES = ['Ana Exemplo', 'Bruno Exemplo', 'Carla Exemplo', 'Diego Exemplo', 'Elisa Exemplo', 'Fábio Exemplo']
const FORNECEDORES: Record<string, string> = { Carnes: 'Frigorífico Exemplo', Hortifruti: 'Hortifruti Exemplo' }

/** Semanas inventadas, mas que fecham: estoque nunca negativo, pagamentos iguais às vendas. O custo de cada venda é o custo médio do momento, como no aplicativo. */
export function gerarExemplo(agora: Date, DIAS = 30): Base {
  let semente = 20261229
  const sorte = () => {
    semente = (semente + 0x6d2b79f5) | 0
    let t = Math.imul(semente ^ (semente >>> 15), 1 | semente)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const somaPesos = PESOS.reduce((t, p) => t + p, 0)
  const sortearProduto = () => {
    let r = sorte() * somaPesos
    return Math.max(0, PESOS.findIndex((p) => (r -= p) < 0))
  }
  const um = <T,>(l: T[]) => l[Math.floor(sorte() * l.length)]
  let n = 0
  const id = () => `e0000000-0000-4000-8000-${String(++n).padStart(12, '0')}`
  const inicio = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - DIAS, 6).toISOString()

  const base: Base = { produtos: [], clientes: [], compras: [], vendas: [], movimentos: [], lancamentos: [] }
  base.produtos = PRODUTOS.map(([nome, categoria, unidade, , preco_venda, , , estoque_minimo], i) => ({
    id: id(), nome, categoria, unidade, preco_venda, estoque_minimo, ativo: true, atualizado_em: inicio,
    codigo_barras: unidade === 'un' ? '2' + String(100 + i).padStart(12, '0') : null,
  }))
  base.clientes = CLIENTES.map((nome) => ({ id: id(), nome, telefone: null, ativo: true, atualizado_em: inicio }))
  const estoque = PRODUTOS.map(() => 0)
  const custoMedio = PRODUTOS.map(() => 0)
  const divida = new Map(base.clientes.map((c) => [c.id, 0]))
  const lancar = (l: Partial<Base['lancamentos'][0]> & { tipo: 'venda' | 'recebimento' | 'entrada' | 'saida'; forma: FormaVenda; valor: number; criado_em: string }) =>
    base.lancamentos.push({ id: id(), descricao: null, venda_id: null, cliente_id: null, cancelado_em: null, atualizado_em: l.criado_em, ...l })

  for (let d = DIAS; d >= 0; d--) {
    const dia = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - d)
    const fim = d === 0 ? Math.min(agora.getTime(), dia.getTime() + 19 * 3600e3) : dia.getTime() + 19 * 3600e3
    const abre = Math.max(dia.getTime(), Math.min(dia.getTime() + 7 * 3600e3, fim - 4 * 3600e3))
    const hora = (f: number) => new Date(abre + (fim - abre) * f).toISOString()

    // Repõe de manhã o que está no fim; nos últimos dias não, para aparecer estoque baixo.
    const faltando = PRODUTOS.map((_, i) => i).filter((i) => estoque[i] < PRODUTOS[i][7] * 1.6)
    if (d === DIAS || (faltando.length && d > 2)) {
      for (const f of new Set(faltando.map((i) => FORNECEDORES[PRODUTOS[i][1]] ?? 'Atacado Exemplo'))) {
        const compra = { id: id(), fornecedor: f, data: hojeLocal(dia), cancelada_em: null, criado_em: hora(0), atualizado_em: hora(0) }
        base.compras.push(compra)
        for (const i of faltando.filter((i) => (FORNECEDORES[PRODUTOS[i][1]] ?? 'Atacado Exemplo') === f)) {
          const [, , , custo, , q] = PRODUTOS[i]
          const pago = arredondar(custo * q * (0.96 + sorte() * 0.08), 2)
          custoMedio[i] = (estoque[i] * custoMedio[i] + pago) / (estoque[i] + q)
          estoque[i] = arredondar(estoque[i] + q, 3)
          base.movimentos.push({ id: id(), produto_id: base.produtos[i].id, compra_id: compra.id, venda_id: null, tipo: 'compra', quantidade: q, custo_total: pago, valor_total: null, criado_em: compra.criado_em })
        }
      }
    }

    const fimDeSemana = [0, 5, 6].includes(dia.getDay())
    const vendas = Math.round((fimDeSemana ? 19 : 12) + sorte() * 6)
    for (let v = 0; v < vendas; v++) {
      const quando = hora((v + 0.3 + sorte() * 0.6) / vendas)
      const itens = [...new Set(Array.from({ length: 1 + Math.floor(sorte() * 5) }, sortearProduto))]
      const venda_id = id()
      const valores: number[] = []
      for (const i of itens) {
        const [, , unidade, , preco, , tipica] = PRODUTOS[i]
        const q = unidade === 'kg' ? arredondar(tipica * (0.5 + sorte()), 3) : Math.max(1, Math.round(tipica * (0.4 + sorte() * 1.2)))
        if (estoque[i] < q) continue
        estoque[i] = arredondar(estoque[i] - q, 3)
        const valor = arredondar(preco * q, 2)
        valores.push(valor)
        base.movimentos.push({ id: id(), produto_id: base.produtos[i].id, compra_id: null, venda_id, tipo: 'venda', quantidade: -q, custo_total: arredondar(custoMedio[i] * q, 2), valor_total: valor, criado_em: quando })
      }
      if (!valores.length) continue
      const total = somar(valores)
      const fiado = sorte() < 0.1
      const cliente = fiado ? um(base.clientes) : null
      base.vendas.push({ id: venda_id, cliente_id: cliente?.id ?? null, total, cancelada_em: null, criado_em: quando, atualizado_em: quando })
      const forma: FormaVenda = fiado ? 'fiado' : um(['pix', 'pix', 'pix', 'dinheiro', 'dinheiro', 'debito', 'debito', 'credito'])
      lancar({ tipo: 'venda', forma, valor: total, venda_id, cliente_id: cliente?.id ?? null, criado_em: quando })
      if (cliente) divida.set(cliente.id, somar([divida.get(cliente.id)!, total]))
    }

    if (d % 6 === 3) {
      const [cliente_id, deve] = [...divida].sort((a, b) => b[1] - a[1])[0]
      const valor = arredondar(deve * 0.7, 2)
      if (valor > 0) {
        lancar({ tipo: 'recebimento', forma: um(['pix', 'dinheiro']), valor, cliente_id, criado_em: hora(0.8) })
        divida.set(cliente_id, somar([deve, -valor]))
      }
    }
    if (d % 5 === 0) lancar({ tipo: 'saida', forma: 'dinheiro', valor: 35, descricao: 'Sacolas e bandejas', criado_em: hora(0.1) })
    if (d === 12) lancar({ tipo: 'saida', forma: 'pix', valor: 412.7, descricao: 'Conta de luz', criado_em: hora(0.5) })
  }
  return base
}
