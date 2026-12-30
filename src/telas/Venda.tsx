import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { CircleCheck, FileText, Minus, Plus, X } from 'lucide-react'
import { cancelarVenda, salvarCliente, salvarProduto, salvarVenda, type Pagamento } from '../banco'
import { avisar, irPara, lerVenda, mudarVenda, porItem, sincronizarLogo, trocarPor, voltar, type ItemRascunho } from '../estado'
import logoRecibo from '../logo-recibo.png?inline'
import { enviarRecibo, gerarRecibo } from '../recibo'
import { arredondar, campoMoeda, lerMoeda, lerNumero, linkWhatsapp, moeda, paraCampo, quantidade, somar, textoRecibo } from '../regras'
import { FORMAS, type FormaVenda, type Produto } from '../tipos'
import { Campo, ICONES, IconeCodigo, Numero, Opcoes, Topo, type Dados } from './comum'
import { QrPix } from './Pix'
import { buscar } from './Produtos'

/** Produto por unidade e com preço entra direto; o resto pede peso ou preço. */
export async function venderProduto(p: Produto, ir: (rota: string) => void, pronto: () => void) {
  if (p.unidade !== 'un' || p.preco_venda == null) return ir('venda/item/' + p.id)
  const ja = (await lerVenda()).itens.find((i) => i.produto_id === p.id)
  const q = (ja?.quantidade ?? 0) + 1
  const preco = ja?.preco ?? p.preco_venda
  await porItem({ produto_id: p.id, quantidade: q, preco, valor_total: arredondar(preco * q, 2) })
  avisar(`${p.nome}: ${q} na venda`)
  pronto()
}

export function Vender({ dados }: { dados: Dados }) {
  const r = useLiveQuery(lerVenda)
  const [texto, setTexto] = useState('')
  if (!r) return null
  const total = somar(r.itens.map((i) => i.valor_total))
  const achados = texto.trim() ? buscar(dados.produtos.filter((p) => p.ativo), texto).slice(0, 8) : []
  const passo = (i: ItemRascunho, d: number) => {
    const q = i.quantidade + d
    porItem({ ...i, quantidade: q, valor_total: arredondar(i.preco * q, 2) })
  }
  return (
    <div className={r.itens.length ? 'com-barra' : ''}>
      <h1 className="titulo">Vender</h1>
      <button className="principal largo grande" onClick={() => irPara('venda/ler')}><IconeCodigo /> Ler código de barras</button>
      <input type="search" aria-label="Buscar produto pelo nome" placeholder="Ou busque pelo nome" value={texto} onChange={(e) => setTexto(e.target.value)} />
      {texto.trim() && (
        <ul className="lista">
          {achados.map((p) => (
            <li key={p.id}>
              <button onClick={() => venderProduto(p, irPara, () => setTexto(''))}>
                <span className="nome">{p.nome}<small>{quantidade(dados.saldos.get(p.id)?.quantidade ?? 0, p.unidade)} em estoque</small></span>
                <span className="valor">{p.preco_venda != null ? `${moeda(p.preco_venda)} / ${p.unidade}` : 'Sem preço'}</span>
              </button>
            </li>
          ))}
          {achados.length === 0 && <li className="parado">Nenhum produto com esse nome.</li>}
        </ul>
      )}
      {r.itens.length === 0 ? (
        !texto.trim() && <p className="vazio">A venda está vazia. Leia um código ou busque a carne pelo nome.</p>
      ) : (
        <>
          <h2>Itens</h2>
          <ul className="lista">
            {r.itens.map((i) => {
              const p = dados.produtos.find((x) => x.id === i.produto_id)
              const sobra = dados.saldos.get(i.produto_id)?.quantidade ?? 0
              return (
                <li key={i.produto_id} className="item">
                  <button className="nome" onClick={() => irPara('venda/item/' + i.produto_id)}>
                    {p?.nome ?? 'Produto'}
                    <small>{p?.unidade === 'kg' ? `${quantidade(i.quantidade, 'kg')} a ${moeda(i.preco)}` : `${moeda(i.preco)} cada`}</small>
                    {i.quantidade > sobra && <small className="baixo">O estoque mostra só {quantidade(Math.max(sobra, 0), p?.unidade ?? '')}</small>}
                  </button>
                  {p?.unidade === 'un' ? (
                    <span className="passos">
                      <button aria-label={`Tirar um ${p.nome}`} onClick={() => passo(i, -1)}><Minus aria-hidden /></button>
                      <span>{i.quantidade}</span>
                      <button aria-label={`Mais um ${p.nome}`} onClick={() => passo(i, 1)}><Plus aria-hidden /></button>
                    </span>
                  ) : (
                    <button className="so-icone" aria-label={`Tirar ${p?.nome}`} onClick={() => porItem({ ...i, quantidade: 0 })}><X aria-hidden /></button>
                  )}
                  <span className="valor">{moeda(i.valor_total)}</span>
                </li>
              )
            })}
          </ul>
          <div className="barra">
            <span>Total<strong>{moeda(total)}</strong></span>
            <button className="principal" onClick={() => irPara('venda/pagar')}>Receber</button>
          </div>
        </>
      )}
    </div>
  )
}

export function ItemVendaForm({ dados, id }: { dados: Dados; id: string }) {
  const r = useLiveQuery(lerVenda)
  const p = dados.produtos.find((x) => x.id === id)
  if (!r) return null
  if (!p) return <Topo titulo="Produto não encontrado" />
  return <ItemPronto p={p} ja={r.itens.find((i) => i.produto_id === id)} sobra={dados.saldos.get(id)?.quantidade ?? 0} />
}

function ItemPronto({ p, ja, sobra }: { p: Produto; ja?: ItemRascunho; sobra: number }) {
  const [modo, setModo] = useState<'peso' | 'valor'>('peso')
  const [q, setQ] = useState(paraCampo(ja?.quantidade ?? null))
  const [valor, setValor] = useState('')
  const [preco, setPreco] = useState(campoMoeda(ja?.preco ?? p.preco_venda))
  const [erro, setErro] = useState('')
  const pr = lerMoeda(preco)
  const v = lerMoeda(valor)
  const porValor = p.unidade === 'kg' && modo === 'valor'
  const qtd = porValor ? (v != null && pr ? arredondar(v / pr, 3) : null) : lerNumero(q)
  const total = porValor ? v : qtd != null && pr != null ? arredondar(qtd * pr, 2) : null

  const salvar = async () => {
    if (!pr) return setErro('Informe o preço.')
    if (!qtd || arredondar(qtd, 3) <= 0 || total == null || (p.unidade === 'un' && !Number.isInteger(qtd))) return setErro(porValor ? 'Informe quantos reais o cliente quer levar.' : p.unidade === 'kg' ? 'Informe o peso em quilos.' : 'Informe a quantidade em número inteiro.')
    if (p.preco_venda == null) {
      await salvarProduto({ ...p, preco_venda: pr })
      sincronizarLogo()
    }
    await porItem({ produto_id: p.id, quantidade: arredondar(qtd, 3), preco: pr, valor_total: arredondar(total, 2) })
    voltar()
  }
  return (
    <>
      <Topo titulo={p.nome} />
      <form onSubmit={(e) => (e.preventDefault(), salvar())}>
        <p className="dica">{quantidade(sobra, p.unidade)} em estoque</p>
        {p.unidade === 'kg' && <Opcoes rotulo="O cliente pediu por" valor={modo} opcoes={[['peso', 'Peso'], ['valor', 'Valor em reais']]} mudar={setModo} />}
        {porValor ? (
          <Numero key="v" autoFocus rotulo="Quantos reais (R$)" value={valor} onChange={(e) => setValor(e.target.value)} />
        ) : (
          <Numero key="q" autoFocus rotulo={p.unidade === 'kg' ? 'Peso (kg)' : 'Quantidade'} dica={p.unidade === 'kg' ? 'Exemplo: 1,250 para um quilo e duzentos e cinquenta.' : undefined} value={q} onChange={(e) => setQ(e.target.value)} />
        )}
        <Numero rotulo={`Preço por ${p.unidade} (R$)`} dica={p.preco_venda == null ? 'Este preço fica salvo no produto.' : 'Mudar aqui vale só para esta venda.'} value={preco} onChange={(e) => setPreco(e.target.value)} />
        {!!qtd && total != null && <p className="conta" aria-live="polite">{quantidade(qtd, p.unidade)} por <strong>{moeda(total)}</strong></p>}
        {erro && <p className="erro" role="alert">{erro}</p>}
        <button className="principal largo">{ja ? 'Salvar item' : 'Colocar na venda'}</button>
      </form>
    </>
  )
}

export function Pagar({ dados }: { dados: Dados }) {
  const r = useLiveQuery(lerVenda)
  const [pagos, setPagos] = useState<Pagamento[]>([])
  const [valor, setValor] = useState('')
  const [troco, setTroco] = useState(0)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const [novo, setNovo] = useState<{ nome: string; telefone: string } | null>(null)
  if (!r) return null
  if (!r.itens.length) return <Topo titulo="A venda está vazia" />
  const total = somar(r.itens.map((i) => i.valor_total))
  const falta = somar([total, ...pagos.map((p) => -p.valor)])
  const cliente = dados.clientes.find((c) => c.id === r.cliente_id)
  const temFiado = pagos.some((p) => p.forma === 'fiado')

  const pagar = (forma: FormaVenda) => {
    const v = valor.trim() ? lerMoeda(valor) : falta
    if (!v) return setErro('Informe um valor válido.')
    if (v > falta && forma !== 'dinheiro') return setErro(`Faltam só ${moeda(falta)}. Só dinheiro pode passar do valor, para dar troco.`)
    setErro('')
    setTroco(Math.max(somar([v, -falta]), 0))
    const pago = Math.min(v, falta)
    setPagos(pagos.some((p) => p.forma === forma) ? pagos.map((p) => (p.forma === forma ? { forma, valor: somar([p.valor, pago]) } : p)) : [...pagos, { forma, valor: pago }])
    setValor('')
  }
  const concluir = async () => {
    if (temFiado && !cliente) return setErro('Escolha o cliente que vai ficar devendo.')
    if (salvando) return
    setSalvando(true)
    try {
      const id = await salvarVenda({ cliente_id: r.cliente_id, itens: r.itens, pagamentos: pagos })
      await mudarVenda(() => ({ cliente_id: null, itens: [] }))
      sincronizarLogo()
      trocarPor('vendas/' + id)
    } catch {
      setErro('Não consegui salvar a venda. Tente de novo.')
      setSalvando(false)
    }
  }

  return (
    <>
      <Topo titulo="Receber" />
      <p className="heroi">{moeda(total)}</p>
      <h2>Forma de pagamento</h2>
      {falta > 0 ? (
        <>
          <Numero rotulo={pagos.length ? `Faltam ${moeda(falta)}` : 'Valor recebido (R$)'} dica="Em branco vale o total. Preencha para dividir o pagamento ou calcular o troco." value={valor} onChange={(e) => setValor(e.target.value)} />
          <div className="formas">
            {(Object.keys(FORMAS) as FormaVenda[]).map((f) => {
              const Icone = ICONES[f]
              return <button key={f} onClick={() => pagar(f)}><Icone aria-hidden />{FORMAS[f]}</button>
            })}
          </div>
        </>
      ) : (
        <p className="conta">{troco > 0 ? <>Troco: <strong>{moeda(troco)}</strong></> : 'Pagamento completo.'}</p>
      )}
      {pagos.length > 0 && (
        <ul className="lista">
          {pagos.map((p) => (
            <li key={p.forma} className="parado">
              <span className="nome">{FORMAS[p.forma]}</span><span className="valor">{moeda(p.valor)}</span>
              <button className="so-icone" aria-label={`Tirar ${FORMAS[p.forma]}`} onClick={() => (setPagos(pagos.filter((x) => x !== p)), setTroco(0))}><X aria-hidden /></button>
            </li>
          ))}
        </ul>
      )}

      {pagos.filter((p) => p.forma === 'pix').map((p) => <QrPix key="qr" loja={dados.loja} valor={p.valor} />)}

      <h2>Cliente {!temFiado && <small className="ao-lado">opcional</small>}</h2>
      {novo ? (
        <form
          className="painel"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!novo.nome.trim()) return
            const id = crypto.randomUUID()
            await salvarCliente({ id, nome: novo.nome.trim(), telefone: novo.telefone.trim() || null, ativo: true })
            await mudarVenda((x) => ({ ...x, cliente_id: id }))
            sincronizarLogo()
            setNovo(null)
            setErro('')
          }}
        >
          <Campo rotulo="Nome" autoFocus required maxLength={120} value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} />
          <Campo rotulo="Telefone" type="tel" maxLength={30} value={novo.telefone} onChange={(e) => setNovo({ ...novo, telefone: e.target.value })} />
          <div className="linha">
            <button type="button" onClick={() => setNovo(null)}>Desistir</button>
            <button className="principal">Salvar cliente</button>
          </div>
        </form>
      ) : (
        <div className="linha">
          <select aria-label="Cliente" value={r.cliente_id ?? ''} onChange={(e) => {
            // Lido já: a gravação é assíncrona e, até lá, o React devolve o campo ao valor antigo.
            const cliente_id = e.target.value || null
            mudarVenda((x) => ({ ...x, cliente_id }))
            setErro('')
          }}>
            <option value="">Sem cliente</option>
            {dados.clientes.filter((c) => c.ativo).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
          <button className="fixo" onClick={() => setNovo({ nome: '', telefone: '' })}>Novo</button>
        </div>
      )}
      {cliente && (dados.dividas.get(cliente.id) ?? 0) > 0 && <p className="dica fiado">{cliente.nome} já deve {moeda(dados.dividas.get(cliente.id)!)}.</p>}
      {erro && <p className="erro" role="alert">{erro}</p>}
      <button className="principal largo grande" disabled={falta > 0 || salvando || !!novo} onClick={concluir}>Concluir venda</button>
    </>
  )
}

export function VerVenda({ dados, id }: { dados: Dados; id: string }) {
  const [confirmar, setConfirmar] = useState(false)
  const v = dados.vendas.find((x) => x.id === id)
  const [pdf, setPdf] = useState<File | 'erro'>()
  // Fica pronto antes do toque: o celular só abre o "Compartilhar" logo depois dele.
  useEffect(() => {
    let vale = true
    setPdf(undefined)
    if (v && !v.cancelada_em) gerarRecibo(dados, id, logoRecibo).then((f) => vale && setPdf(f), () => vale && setPdf('erro'))
    return () => { vale = false }
  }, [dados, id, v])
  if (!v) return <Topo titulo="Venda não encontrada" />
  const cliente = dados.clientes.find((c) => c.id === v.cliente_id)
  return (
    <>
      <Topo titulo="Venda" />
      <section className="cartao recibo">
        {v.cancelada_em ? <p className="aviso">Venda cancelada</p> : <p className="feito"><CircleCheck aria-hidden /> Venda registrada</p>}
        <strong className="heroi">{moeda(v.total)}</strong>
        <p>{new Date(v.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}{cliente && `, ${cliente.nome}`}</p>
        <dl className="ficha">
          {dados.movimentos.filter((m) => m.venda_id === id).map((m) => {
            const p = dados.produtos.find((x) => x.id === m.produto_id)
            return <div key={m.id}><dt>{p?.nome}<small>{quantidade(-m.quantidade, p?.unidade ?? '')}</small></dt><dd>{moeda(m.valor_total ?? 0)}</dd></div>
          })}
        </dl>
        <dl className="ficha">
          {dados.lancamentos.filter((l) => l.venda_id === id).map((l) => <div key={l.id}><dt>{FORMAS[l.forma]}</dt><dd>{moeda(l.valor)}</dd></div>)}
        </dl>
        <small>Recibo sem valor fiscal</small>
      </section>
      {!v.cancelada_em && (
        <>
          {pdf === 'erro' ? (
            <p className="erro" role="alert">Não consegui montar o PDF. Envie o recibo em texto.</p>
          ) : (
            <button className="largo" disabled={!pdf} onClick={async () => { if (pdf && (await enviarRecibo(pdf)) === 'baixado') avisar('Recibo salvo nos downloads') }}><FileText aria-hidden /> Enviar recibo em PDF</button>
          )}
          <a className="discreto" href={linkWhatsapp(cliente?.telefone ?? null, textoRecibo(dados, id))} target="_blank" rel="noopener">Enviar só o texto pelo WhatsApp</a>
        </>
      )}
      <button className="principal largo" onClick={() => trocarPor('venda')}>Nova venda</button>
      {!v.cancelada_em &&
        (confirmar ? (
          <div className="painel">
            <p>Os itens voltam para o estoque, e o valor sai do caixa e do fiado. Isso não pode ser desfeito.</p>
            <div className="linha">
              <button onClick={() => setConfirmar(false)}>Manter venda</button>
              <button className="perigo" onClick={async () => { await cancelarVenda(id); sincronizarLogo(); setConfirmar(false) }}>Cancelar venda</button>
            </div>
          </div>
        ) : (
          <button className="discreto" onClick={() => setConfirmar(true)}>Cancelar venda</button>
        ))}
    </>
  )
}

export function ListaVendas({ dados }: { dados: Dados }) {
  const [quantas, setQuantas] = useState(50)
  const lista = [...dados.vendas].sort((a, b) => Date.parse(b.criado_em) - Date.parse(a.criado_em))
  return (
    <>
      <Topo titulo="Vendas" />
      {lista.length === 0 && <p className="vazio">As vendas que você concluir aparecem aqui.</p>}
      <ul className="lista">
        {lista.slice(0, quantas).map((v) => (
          <li key={v.id}>
            <button onClick={() => irPara('vendas/' + v.id)}>
              <span className="nome">{dados.clientes.find((c) => c.id === v.cliente_id)?.nome ?? 'Venda'}<small>{new Date(v.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}{v.cancelada_em && ', cancelada'}</small></span>
              <span className={v.cancelada_em ? 'valor riscado' : 'valor'}>{moeda(v.total)}</span>
            </button>
          </li>
        ))}
      </ul>
      {lista.length > quantas && <button className="largo" onClick={() => setQuantas(quantas + 50)}>Mostrar mais</button>}
    </>
  )
}
