import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { cancelarCompra, salvarCompra } from '../banco'
import { avisar, gravarRascunho, irPara, lerRascunho, rascunhoVazio, sincronizarLogo, trocarPor, voltar } from '../estado'
import { arredondar, campoMoeda, dataBr, lerMoeda, lerNumero, moeda, paraCampo, quantidade } from '../regras'
import { Campo, IconeCodigo, Numero, Opcoes, Topo, type Dados } from './comum'
import { buscar } from './Produtos'

export function Comprar({ dados }: { dados: Dados }) {
  const r = useLiveQuery(lerRascunho)
  const [texto, setTexto] = useState('')
  const [salvando, setSalvando] = useState(false)
  if (!r) return null
  const total = r.itens.reduce((t, i) => t + i.custo_total, 0)
  const fornecedores = [...new Set(dados.compras.map((c) => c.fornecedor).filter((f): f is string => !!f))]
  const achados = texto.trim() ? buscar(dados.produtos.filter((p) => p.ativo), texto).slice(0, 8) : []

  const concluir = async () => {
    if (salvando) return
    setSalvando(true)
    try {
      const id = await salvarCompra(await lerRascunho())
      await gravarRascunho(rascunhoVazio())
      sincronizarLogo()
      avisar('Compra registrada')
      trocarPor('compras/' + id)
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <Topo titulo="Nova compra" />
      <button className="principal largo grande" onClick={() => irPara('comprar/ler')}><IconeCodigo /> Ler código de barras</button>
      <input type="search" aria-label="Buscar pelo nome" placeholder="Ou busque pelo nome" value={texto} onChange={(e) => setTexto(e.target.value)} />
      {texto.trim() && (
        <ul className="lista">
          {achados.map((p) => (
            <li key={p.id}><button onClick={() => irPara('comprar/item/' + p.id)}><span className="nome">{p.nome}</span></button></li>
          ))}
          <li><button onClick={() => irPara('comprar/novo')}><span className="nome">Cadastrar produto sem código</span></button></li>
        </ul>
      )}
      {r.itens.length === 0 ? (
        <p className="vazio">Leia o primeiro produto que chegou. Se ele ainda não existir, o cadastro abre na hora.</p>
      ) : (
        <>
          <h2>Itens desta compra</h2>
          <ul className="lista">
            {r.itens.map((i) => {
              const p = dados.produtos.find((x) => x.id === i.produto_id)
              return (
                <li key={i.produto_id}>
                  <button onClick={() => irPara('comprar/item/' + i.produto_id)}>
                    <span className="nome">{p?.nome ?? 'Produto'}<small>{quantidade(i.quantidade, p?.unidade ?? '')}</small></span>
                    <span className="valor">{moeda(i.custo_total)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="total"><span>Total</span><strong>{moeda(total)}</strong></p>
          <CampoFornecedor inicial={r.fornecedor} gravar={(fornecedor) => gravarRascunho({ ...r, fornecedor })} />
          <datalist id="fornecedores">{fornecedores.map((f) => <option key={f} value={f} />)}</datalist>
          <Campo rotulo="Data da compra" type="date" value={r.data} onChange={(e) => e.target.value && gravarRascunho({ ...r, data: e.target.value })} />
          <button className="principal largo" disabled={salvando} onClick={concluir}>Concluir compra</button>
        </>
      )}
    </>
  )
}

/** Guarda o texto aqui e grava por trás: esperar o banco a cada tecla perderia letras. */
function CampoFornecedor({ inicial, gravar }: { inicial: string; gravar: (v: string) => void }) {
  const [v, setV] = useState(inicial)
  return <Campo rotulo="Fornecedor" dica="Opcional." list="fornecedores" maxLength={120} value={v} onChange={(e) => (setV(e.target.value), gravar(e.target.value))} />
}

export function FormItem({ dados, id }: { dados: Dados; id: string }) {
  const r = useLiveQuery(lerRascunho)
  if (!r) return null
  return <FormItemPronto dados={dados} id={id} rascunho={r} />
}

function FormItemPronto({ dados, id, rascunho }: { dados: Dados; id: string; rascunho: Awaited<ReturnType<typeof lerRascunho>> }) {
  const p = dados.produtos.find((x) => x.id === id)
  const ja = rascunho.itens.find((i) => i.produto_id === id)
  const [qtd, setQtd] = useState(paraCampo(ja?.quantidade ?? null))
  const [modo, setModo] = useState<'total' | 'cada'>('total')
  const [valor, setValor] = useState(campoMoeda(ja?.custo_total ?? null))
  const [erro, setErro] = useState('')
  if (!p) return <Topo titulo="Produto não encontrado" />

  const q = lerNumero(qtd)
  const v = lerMoeda(valor)
  const total = q && v != null ? arredondar(modo === 'total' ? v : v * q, 2) : null
  const cada = total != null && q ? total / q : null

  const salvar = async () => {
    if (!q || arredondar(q, 3) <= 0 || (p.unidade === 'un' && !Number.isInteger(q))) return setErro(p.unidade === 'un' ? 'Informe quantas unidades chegaram, em número inteiro.' : 'Informe quantos quilos chegaram.')
    if (total == null) return setErro('Informe quanto você pagou.')
    const item = { produto_id: id, quantidade: arredondar(q, 3), custo_total: total }
    await gravarRascunho({ ...rascunho, itens: ja ? rascunho.itens.map((i) => (i.produto_id === id ? item : i)) : [...rascunho.itens, item] })
    voltar()
  }

  return (
    <>
      <Topo titulo={p.nome} />
      <form onSubmit={(e) => (e.preventDefault(), salvar())}>
        {!p.ativo && <p className="aviso">Este produto está fora de uso. Você pode reativá-lo na ficha dele.</p>}
        {ja && <p className="dica">Já está nesta compra. O que você salvar aqui substitui o que estava.</p>}
        <Numero autoFocus rotulo={p.unidade === 'kg' ? 'Quantos quilos chegaram' : 'Quantas unidades chegaram'} dica={p.unidade === 'un' ? 'Se veio em caixa ou fardo, conte as unidades de dentro.' : undefined} value={qtd} onChange={(e) => setQtd(e.target.value)} />
        <Opcoes rotulo="Vou informar" valor={modo} opcoes={[['total', 'Valor total'], ['cada', p.unidade === 'kg' ? 'Valor do quilo' : 'Valor de cada']]} mudar={setModo} />
        <Numero rotulo={modo === 'total' ? 'Quanto pagou no total (R$)' : `Quanto pagou por ${p.unidade} (R$)`} value={valor} onChange={(e) => setValor(e.target.value)} />
        {cada != null && total != null && (
          <p className="conta" aria-live="polite">
            {modo === 'total' ? `Custo de ${moeda(cada)} por ${p.unidade}.` : `Total de ${moeda(total)}.`}{' '}
            {p.preco_venda != null && (p.preco_venda > cada
              ? `Vendendo a ${moeda(p.preco_venda)}, sobram ${moeda(p.preco_venda - cada)}.`
              : <strong className="baixo">Atenção: o preço de venda é {moeda(p.preco_venda)}, sem ganho.</strong>)}
          </p>
        )}
        {erro && <p className="erro" role="alert">{erro}</p>}
        <button className="principal largo">{ja ? 'Salvar item' : 'Adicionar à compra'}</button>
        {ja && (
          <button
            type="button"
            className="discreto"
            onClick={async () => {
              await gravarRascunho({ ...rascunho, itens: rascunho.itens.filter((i) => i.produto_id !== id) })
              voltar()
            }}
          >
            Tirar da compra
          </button>
        )}
      </form>
    </>
  )
}

const totalDe = (dados: Dados, id: string) => dados.movimentos.reduce((t, m) => (m.compra_id === id ? t + (m.custo_total ?? 0) : t), 0)

export function ListaCompras({ dados }: { dados: Dados }) {
  const lista = [...dados.compras].sort((a, b) => b.data.localeCompare(a.data) || Date.parse(b.criado_em) - Date.parse(a.criado_em))
  return (
    <>
      <Topo titulo="Compras"><button onClick={() => irPara('comprar')}>Nova</button></Topo>
      {lista.length === 0 && <p className="vazio">As compras que você concluir aparecem aqui.</p>}
      <ul className="lista">
        {lista.map((c) => (
          <li key={c.id}>
            <button onClick={() => irPara('compras/' + c.id)}>
              <span className="nome">{c.fornecedor ?? 'Sem fornecedor'}<small>{dataBr(c.data)}{c.cancelada_em && ', cancelada'}</small></span>
              <span className={c.cancelada_em ? 'valor riscado' : 'valor'}>{moeda(totalDe(dados, c.id))}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

export function VerCompra({ dados, id }: { dados: Dados; id: string }) {
  const [confirmar, setConfirmar] = useState(false)
  const c = dados.compras.find((x) => x.id === id)
  if (!c) return <Topo titulo="Compra não encontrada" />
  return (
    <>
      <Topo titulo={c.fornecedor ?? 'Compra'} />
      <p className="resumo">{dataBr(c.data)}</p>
      {c.cancelada_em && <p className="aviso">Compra cancelada. Ela não conta no estoque nem no custo.</p>}
      <ul className="lista">
        {dados.movimentos.filter((m) => m.compra_id === id).map((m) => {
          const p = dados.produtos.find((x) => x.id === m.produto_id)
          return (
            <li key={m.id}>
              <button onClick={() => irPara('produtos/ficha/' + m.produto_id)}>
                <span className="nome">{p?.nome ?? 'Produto'}<small>{quantidade(m.quantidade, p?.unidade ?? '')}</small></span>
                <span className="valor">{moeda(m.custo_total ?? 0)}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="total"><span>Total</span><strong>{moeda(totalDe(dados, id))}</strong></p>
      <button className="principal largo" onClick={() => trocarPor('comprar')}>Registrar outra compra</button>
      {!c.cancelada_em &&
        (confirmar ? (
          <div className="painel">
            <p>Os itens desta compra saem do estoque. Isso não pode ser desfeito.</p>
            <div className="linha">
              <button onClick={() => setConfirmar(false)}>Manter compra</button>
              <button className="perigo" onClick={async () => { await cancelarCompra(id); sincronizarLogo(); setConfirmar(false) }}>Cancelar compra</button>
            </div>
          </div>
        ) : (
          <button className="discreto" onClick={() => setConfirmar(true)}>Cancelar compra</button>
        ))}
    </>
  )
}
