import { useEffect, useState, useSyncExternalStore } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { banco, modoExemplo, type ItemCompra, type ItemVenda } from './banco'
import { gerarExemplo } from './exemplo'
import { nuvem } from './nuvem'
import { calcularSaldos, hojeLocal, saldosClientes } from './regras'
import { ID_LOJA } from './tipos'
import { SemAcesso, SemConexao, sincronizar } from './sincronia'

// ---- Rotas (#/...), para o botão voltar do Android funcionar ----
const ouvir = (f: () => void) => (window.addEventListener('hashchange', f), () => window.removeEventListener('hashchange', f))
export const useRota = () => useSyncExternalStore(ouvir, () => location.hash.slice(2)).split('/').map(decodeURIComponent)
/** Tela nova abre no começo; ao voltar, o navegador devolve a posição em que a lista estava. */
const doInicio = () => requestAnimationFrame(() => scrollTo(0, 0))
export function irPara(rota: string) {
  location.hash = '/' + rota
  doInicio()
}
export function trocarPor(rota: string) {
  location.replace('#/' + rota)
  doInicio()
}
export const voltar = () => history.back()

// ---- Dados ----
export function useEstoque() {
  return useLiveQuery(async () => {
    const [produtos, clientes, compras, vendas, movimentos, lancamentos, loja] = await Promise.all([
      banco.produtos.toArray(), banco.clientes.toArray(), banco.compras.toArray(), banco.vendas.toArray(), banco.movimentos.toArray(), banco.lancamentos.toArray(), banco.loja.get(ID_LOJA),
    ])
    produtos.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    clientes.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    const base = { produtos, clientes, compras, vendas, movimentos, lancamentos }
    return { ...base, loja, saldos: calcularSaldos(movimentos, compras, vendas), dividas: saldosClientes(base) }
  })
}

export interface Rascunho {
  fornecedor: string
  data: string
  itens: ItemCompra[]
}
export const rascunhoVazio = (): Rascunho => ({ fornecedor: '', data: hojeLocal(), itens: [] })
export async function lerRascunho() {
  return ((await banco.config.get('rascunho'))?.valor as Rascunho | undefined) ?? rascunhoVazio()
}
export const gravarRascunho = (r: Rascunho) => banco.config.put({ chave: 'rascunho', valor: r })

/** Cada item guarda o preço combinado, para o + e o - recalcularem o valor. */
export type ItemRascunho = ItemVenda & { preco: number }
export interface RascunhoVenda {
  cliente_id: string | null
  itens: ItemRascunho[]
}
export async function lerVenda() {
  return ((await banco.config.get('venda'))?.valor as RascunhoVenda | undefined) ?? { cliente_id: null, itens: [] }
}
/** Lê e grava numa transação só: toques rápidos não se atropelam. */
export const mudarVenda = (f: (r: RascunhoVenda) => RascunhoVenda) =>
  banco.transaction('rw', banco.config, async () => void (await banco.config.put({ chave: 'venda', valor: f(await lerVenda()) })))
export const porItem = (item: ItemRascunho) =>
  mudarVenda((r) => {
    const outros = r.itens.filter((i) => i.produto_id !== item.produto_id)
    if (item.quantidade <= 0) return { ...r, itens: outros }
    return { ...r, itens: outros.length < r.itens.length ? r.itens.map((i) => (i.produto_id === item.produto_id ? item : i)) : [...r.itens, item] }
  })

// ---- Aviso rápido no pé da tela ----
let recado = ''
let relogioRecado: ReturnType<typeof setTimeout>
const ouvintesRecado = new Set<() => void>()
export function avisar(texto: string) {
  recado = texto
  ouvintesRecado.forEach((f) => f())
  clearTimeout(relogioRecado)
  if (texto) relogioRecado = setTimeout(() => avisar(''), 2000)
}
export const useRecado = () => useSyncExternalStore((f) => (ouvintesRecado.add(f), () => ouvintesRecado.delete(f)), () => recado)

// ---- Dados de exemplo ----
/** Recria os dados inventados uma vez por dia, para "hoje" sempre ter movimento. */
export async function prepararExemplo() {
  const hoje = hojeLocal()
  if ((await banco.config.get('exemplo_de'))?.valor === hoje) return
  const base = gerarExemplo(new Date())
  await banco.transaction('rw', banco.tables, async () => {
    await Promise.all(banco.tables.map((t) => t.clear()))
    for (const [tabela, linhas] of Object.entries(base)) await banco.table(tabela).bulkAdd(linhas)
    // Chave que não existe: ninguém consegue pagar por engano no exemplo.
    await banco.loja.put({ id: ID_LOJA, pix_chave: '00000000-0000-0000-0000-000000000000', pix_nome: 'LOJA DE EXEMPLO', pix_cidade: 'BRASIL', atualizado_em: new Date().toISOString() })
    await banco.config.bulkPut([{ chave: 'exemplo_de', valor: hoje }, { chave: 'usuario', valor: { nome: 'Loja de exemplo', email: '' } }])
  })
}

// ---- Sincronia ----
export type Situacao = 'ok' | 'enviando' | 'sem-conexao' | 'entrar-de-novo' | 'erro'
let situacao: Situacao = 'enviando'
const ouvintes = new Set<() => void>()
const mudar = (s: Situacao) => {
  situacao = s
  ouvintes.forEach((f) => f())
}
export const useSituacao = () =>
  useSyncExternalStore((f) => (ouvintes.add(f), () => ouvintes.delete(f)), () => situacao)

let rodando = false
let deNovo = false
/** Um pedido feito durante um envio não se perde: roda outra vez logo depois. */
export async function sincronizarAgora() {
  if (modoExemplo) return
  if (rodando) {
    deNovo = true
    return
  }
  rodando = true
  try {
    do {
      deNovo = false
      await umaVez()
    } while (deNovo)
  } finally {
    rodando = false
  }
}

async function umaVez() {
  if (!(await banco.config.get('usuario'))) return
  if (!navigator.onLine) return mudar('sem-conexao')
  mudar('enviando')
  try {
    const { data, error } = await nuvem.auth.getSession()
    if (!data.session) throw error && error.status !== 400 ? new SemConexao(error.message) : new SemAcesso('Sessão encerrada')
    await sincronizar(nuvem)
    mudar('ok')
  } catch (e) {
    if (!(e instanceof SemConexao || e instanceof SemAcesso)) console.error('Falha na sincronia', e)
    mudar(e instanceof SemConexao ? 'sem-conexao' : e instanceof SemAcesso ? 'entrar-de-novo' : 'erro')
  }
}

let espera: ReturnType<typeof setTimeout>
export function sincronizarLogo() {
  clearTimeout(espera)
  espera = setTimeout(sincronizarAgora, 400)
}

export function useSincronia() {
  useEffect(() => {
    sincronizarAgora()
    const aoVoltar = () => document.visibilityState === 'visible' && sincronizarAgora()
    const caiu = () => mudar('sem-conexao')
    const relogio = setInterval(aoVoltar, 60_000)
    window.addEventListener('online', sincronizarAgora)
    window.addEventListener('offline', caiu)
    document.addEventListener('visibilitychange', aoVoltar)
    return () => {
      clearInterval(relogio)
      window.removeEventListener('online', sincronizarAgora)
      window.removeEventListener('offline', caiu)
      document.removeEventListener('visibilitychange', aoVoltar)
    }
  }, [])
}

// ---- Instalação no celular ----
interface PedidoInstalar extends Event {
  prompt(): Promise<void>
}
let pedido: PedidoInstalar | null = null
const ouvintesInstalar = new Set<() => void>()
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  pedido = e as PedidoInstalar
  ouvintesInstalar.forEach((f) => f())
})
let instalado = matchMedia('(display-mode: standalone)').matches
window.addEventListener('appinstalled', () => {
  instalado = true
  pedido = null
  ouvintesInstalar.forEach((f) => f())
})
/** Devolve null com o aplicativo já instalado. `instalar` responde false quando o navegador não oferece a instalação. */
export function useInstalar() {
  const [, atualizar] = useState(0)
  useEffect(() => {
    const f = () => atualizar((n) => n + 1)
    ouvintesInstalar.add(f)
    return () => void ouvintesInstalar.delete(f)
  }, [])
  if (instalado) return null
  return async () => {
    if (!pedido) return false
    const p = pedido
    pedido = null // o navegador só aceita usar cada pedido uma vez
    await p.prompt()
    return true
  }
}
