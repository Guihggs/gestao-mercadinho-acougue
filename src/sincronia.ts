import type { SupabaseClient } from '@supabase/supabase-js'
import { banco, type Pendente } from './banco'
import type { Tabela } from './tipos'

const TABELAS: Tabela[] = ['loja', 'clientes', 'produtos', 'compras', 'vendas', 'movimentos', 'lancamentos'] // ordem das dependências
const COLUNAS: Record<Tabela, string> = {
  produtos: 'id,codigo_barras,nome,categoria,unidade,preco_venda,estoque_minimo,ativo,atualizado_em,servidor_em',
  compras: 'id,fornecedor,data,cancelada_em,criado_em,atualizado_em,servidor_em',
  movimentos: 'id,produto_id,compra_id,venda_id,tipo,quantidade,custo_total,valor_total,criado_em,servidor_em',
  loja: 'id,pix_chave,pix_nome,pix_cidade,atualizado_em,servidor_em',
  clientes: 'id,nome,telefone,ativo,atualizado_em,servidor_em',
  vendas: 'id,cliente_id,total,cancelada_em,criado_em,atualizado_em,servidor_em',
  lancamentos: 'id,tipo,forma,valor,descricao,venda_id,cliente_id,cancelado_em,criado_em,atualizado_em,servidor_em',
}
const LOTE = 200
const PAGINA = 1000
// Relê os últimos minutos: uma gravação lenta de outro celular pode aparecer com hora um pouco antiga.
const FOLGA_MS = 5 * 60_000

export class SemConexao extends Error {}
export class SemAcesso extends Error {}

function classificar(status: number, mensagem: string): Error | null {
  if (status === 401) return new SemAcesso(mensagem)
  // 0 = não chegou ao servidor; 5xx e 429 = tentar mais tarde. Nada disso é defeito da linha.
  if (status === 0 || status === 408 || status === 429 || status >= 500) return new SemConexao(mensagem)
  return null
}

async function gravar(nuvem: SupabaseClient, tabela: Tabela, linhas: object[]): Promise<string | null> {
  const { error, status } = await nuvem
    .from(tabela)
    .upsert(linhas, { onConflict: 'id', ignoreDuplicates: tabela === 'movimentos' })
  if (!error) return null
  const grave = classificar(status, error.message)
  if (grave) throw grave
  return error.message
}

async function enviar(nuvem: SupabaseClient) {
  const fila = await banco.fila.orderBy('seq').toArray()
  for (const tabela of TABELAS) {
    const pendentes = fila.filter((f) => f.tabela === tabela)
    for (let i = 0; i < pendentes.length; i += LOTE) {
      const lote = pendentes.slice(i, i + LOTE)
      const linhas = await banco.table(tabela).bulkGet(lote.map((f) => f.id))
      const pares = lote.map((f, n) => [f, linhas[n]] as [Pendente, object | undefined]).filter(([, l]) => l) as [Pendente, object][]
      if (!pares.length) continue
      if (!(await gravar(nuvem, tabela, pares.map(([, l]) => l)))) {
        await banco.fila.bulkDelete(pares.map(([f]) => f.seq!))
        continue
      }
      // O servidor recusou o lote: envia uma a uma para que só a linha com defeito fique parada.
      for (const [f, linha] of pares) {
        const erro = await gravar(nuvem, tabela, [linha])
        if (erro) await banco.fila.update(f.seq!, { erro })
        else await banco.fila.delete(f.seq!)
      }
    }
  }
}

async function receber(nuvem: SupabaseClient) {
  for (const tabela of TABELAS) {
    const chave = 'cursor:' + tabela
    const cursor = (await banco.config.get(chave))?.valor as string | undefined
    const desde = cursor ? new Date(Date.parse(cursor) - FOLGA_MS).toISOString() : '1970-01-01T00:00:00Z'
    let maior = cursor
    for (let inicio = 0; ; inicio += PAGINA) {
      const { data, error, status } = await nuvem
        .from(tabela)
        .select(COLUNAS[tabela])
        .gte('servidor_em', desde)
        .order('servidor_em')
        .order('id')
        .range(inicio, inicio + PAGINA - 1)
      if (error) throw classificar(status, error.message) ?? new Error(error.message)
      const linhas = data as unknown as { id: string; servidor_em: string }[]
      if (linhas.length) {
        maior = linhas[linhas.length - 1].servidor_em
        await banco.transaction('rw', banco.table(tabela), banco.fila, async () => {
          // Uma edição feita aqui e ainda não enviada vale mais do que a cópia do servidor.
          const pendentes = new Set((await banco.fila.toArray()).filter((f) => f.tabela === tabela).map((f) => f.id))
          await banco.table(tabela).bulkPut(linhas.filter((l) => !pendentes.has(l.id)).map(({ servidor_em: _, ...l }) => l))
        })
      }
      if (linhas.length < PAGINA) break
    }
    // Só avança depois de baixar tudo, para uma queda no meio não pular linhas.
    if (maior) await banco.config.put({ chave, valor: maior })
  }
}

let emCurso: Promise<void> | null = null
export function sincronizar(nuvem: SupabaseClient): Promise<void> {
  emCurso ??= (async () => {
    await enviar(nuvem)
    await receber(nuvem)
    await banco.config.put({ chave: 'ultima_sincronia', valor: new Date().toISOString() })
  })().finally(() => (emCurso = null))
  return emCurso
}
