import { useEffect, useState, type ReactNode } from 'react'
import { House, Menu, NotebookText, Package, ShoppingBasket, type LucideIcon } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { banco, modoExemplo } from './banco'
import { irPara, prepararExemplo, trocarPor, useEstoque, useRecado, useRota, useSincronia, useSituacao, voltar } from './estado'
import { Entrar } from './telas/Entrar'
import { Conta } from './telas/Conta'
import { Ler } from './telas/Ler'
import { FichaProduto, FormProduto, ListaProdutos } from './telas/Produtos'
import { Comprar, FormItem, ListaCompras, VerCompra } from './telas/Compras'
import { Inicio } from './telas/Inicio'
import { ItemVendaForm, ListaVendas, Pagar, Vender, venderProduto, VerVenda } from './telas/Venda'
import { Anotar, Caixa } from './telas/Caixa'
import { FichaCliente, FormCliente, ListaClientes } from './telas/Clientes'
import { FormPix } from './telas/Pix'
import { Mais } from './telas/Mais'

const ABAS: [string, string, LucideIcon][] = [
  ['', 'Início', House],
  ['venda', 'Vender', ShoppingBasket],
  ['caixa', 'Caixa', NotebookText],
  ['produtos', 'Estoque', Package],
  ['mais', 'Mais', Menu],
]

export function App() {
  const usuario = useLiveQuery(async () => ((await banco.config.get('usuario')) ?? null))
  const [pronto, setPronto] = useState(!modoExemplo)
  useEffect(() => {
    if (modoExemplo) prepararExemplo().then(() => setPronto(true))
  }, [])
  const {
    needRefresh: [temVersaoNova],
    updateServiceWorker,
  } = useRegisterSW()
  return (
    <>
      {temVersaoNova && (
        <button className="aviso acao" onClick={() => updateServiceWorker(true)}>
          Há uma versão nova. Toque para atualizar.
        </button>
      )}
      {!pronto || usuario === undefined ? null : usuario ? <Loja /> : <Entrar />}
    </>
  )
}

function Loja() {
  useSincronia()
  useEffect(() => {
    // Pede ao Android para não apagar os dados quando faltar espaço.
    navigator.storage?.persist?.()
  }, [])
  const [a = '', b, c] = useRota()
  const dados = useEstoque()
  if (!dados) return null

  let tela: ReactNode
  if (a === 'venda') {
    if (b === 'ler') tela = <Ler dados={dados} achado={(p) => venderProduto(p, trocarPor, voltar)} novo={(cod) => trocarPor('venda/novo/' + cod)} />
    else if (b === 'item') tela = <ItemVendaForm key={c} dados={dados} id={c} />
    else if (b === 'novo') tela = <FormProduto dados={dados} codigo={c} depois={(id) => `venda/item/${id}`} />
    else if (b === 'pagar') tela = <Pagar dados={dados} />
    else tela = <Vender dados={dados} />
  } else if (a === 'comprar') {
    if (b === 'ler') tela = <Ler dados={dados} achado={(p) => trocarPor('comprar/item/' + p.id)} novo={(cod) => trocarPor('comprar/novo/' + cod)} />
    else if (b === 'item') tela = <FormItem key={c} dados={dados} id={c} />
    else if (b === 'novo') tela = <FormProduto dados={dados} codigo={c} depois={(id) => `comprar/item/${id}`} />
    else tela = <Comprar dados={dados} />
  } else if (a === 'produtos') {
    if (b === 'ler') tela = <Ler dados={dados} achado={(p) => trocarPor('produtos/ficha/' + p.id)} novo={(cod) => trocarPor('produtos/novo/' + cod)} />
    else if (b === 'novo') tela = <FormProduto dados={dados} codigo={c} depois={(id) => `produtos/ficha/${id}`} />
    else if (b === 'editar') tela = <FormProduto key={c} dados={dados} id={c} />
    else if (b === 'ficha') tela = <FichaProduto key={c} dados={dados} id={c} />
    else tela = <ListaProdutos dados={dados} />
  } else if (a === 'clientes') {
    if (b === 'novo') tela = <FormCliente dados={dados} />
    else if (b === 'editar') tela = <FormCliente key={c} dados={dados} id={c} />
    else tela = b ? <FichaCliente key={b} dados={dados} id={b} /> : <ListaClientes dados={dados} />
  } else if (a === 'caixa') tela = b === 'entrada' || b === 'saida' ? <Anotar tipo={b} /> : <Caixa dados={dados} />
  else if (a === 'vendas') tela = b ? <VerVenda dados={dados} id={b} /> : <ListaVendas dados={dados} />
  else if (a === 'compras') tela = b ? <VerCompra dados={dados} id={b} /> : <ListaCompras dados={dados} />
  else if (a === 'mais') tela = <Mais />
  else if (a === 'pix') tela = <FormPix dados={dados} />
  else if (a === 'conta') tela = <Conta />
  else if (a === 'entrar') tela = <Entrar />
  else tela = <Inicio dados={dados} />

  const raiz = !b && ABAS.some(([rota]) => rota === a)
  return (
    <>
      {modoExemplo && raiz && <p className="aviso">Demonstração: os dados são inventados e ficam só neste navegador.</p>}
      {!modoExemplo && raiz && <Conexao />}
      <main className={raiz ? 'com-menu' : ''}>{tela}</main>
      {raiz && (
        <nav className="menu">
          {ABAS.map(([rota, nome, Icone]) => (
            <button key={rota} aria-current={a === rota ? 'page' : undefined} onClick={() => irPara(rota)}>
              <Icone aria-hidden />
              {nome}
            </button>
          ))}
        </nav>
      )}
      <Recado />
    </>
  )
}

function Recado() {
  const texto = useRecado()
  return <div className="recado" role="status">{texto && <p>{texto}</p>}</div>
}

function Conexao() {
  const situacao = useSituacao()
  const fila = useLiveQuery(() => banco.fila.toArray()) ?? []
  const n = fila.length
  const falta = `${n} ${n === 1 ? 'registro' : 'registros'} para enviar`
  if (situacao === 'entrar-de-novo')
    return (
      <button className="aviso acao" onClick={() => irPara('entrar')}>
        Entre de novo para enviar os dados. {n > 0 && falta + '.'}
      </button>
    )
  if (situacao === 'sem-conexao') return <p className="aviso" role="status">Sem conexão. Pode continuar usando. {n > 0 && falta + '.'}</p>
  if (situacao === 'erro' || fila.some((f) => f.erro))
    return (
      <button className="aviso acao" onClick={() => irPara('conta')}>
        Alguns dados não foram enviados. Toque para ver.
      </button>
    )
  return null
}
