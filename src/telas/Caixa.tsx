import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, HandCoins } from 'lucide-react'
import { cancelarLancamento, registrarLancamento } from '../banco'
import { avisar, irPara, sincronizarLogo, voltar } from '../estado'
import { hojeLocal, lerMoeda, moeda, resumoCaixa, somar, type LinhaCaixa } from '../regras'
import { FORMAS, type Forma } from '../tipos'
import { Campo, ICONES, Numero, Opcoes, Topo, type Dados } from './comum'

export const FORMAS_CAIXA: [Forma, string][] = [['dinheiro', 'Dinheiro'], ['pix', 'Pix'], ['debito', 'Débito'], ['credito', 'Crédito']]

export function Caixa({ dados }: { dados: Dados }) {
  const [modo, setModo] = useState<'dia' | 'mes'>('dia')
  const [recuo, setRecuo] = useState(0)
  const [quantas, setQuantas] = useState(40)
  const [aberta, setAberta] = useState('')
  const h = new Date()
  const de = modo === 'dia' ? new Date(h.getFullYear(), h.getMonth(), h.getDate() - recuo) : new Date(h.getFullYear(), h.getMonth() - recuo, 1)
  const ate = modo === 'dia' ? de : new Date(de.getFullYear(), de.getMonth() + 1, 0)
  const [ini, fim] = [hojeLocal(de), hojeLocal(ate)]
  const c = useMemo(() => resumoCaixa(dados, ini, fim), [dados, ini, fim])
  const nome = modo === 'mes' ? de.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) : recuo === 0 ? 'Hoje' : recuo === 1 ? 'Ontem' : de.toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' })
  const devendo = somar([...dados.dividas.values()].filter((v) => v > 0))
  const mudar = (n: number) => (setRecuo(recuo + n), setQuantas(40))

  const titulo = (l: LinhaCaixa) => {
    const cliente = dados.clientes.find((x) => x.id === l.lancamento?.cliente_id)?.nome
    if (l.tipo === 'compra') return l.compra?.fornecedor ? `Compra de ${l.compra.fornecedor}` : 'Compra de mercadoria'
    if (l.tipo === 'venda') return cliente ? `Venda para ${cliente}` : 'Venda'
    if (l.tipo === 'recebimento') return `${cliente ?? 'Cliente'} pagou fiado`
    return l.lancamento?.descricao || (l.tipo === 'saida' ? 'Saída' : 'Entrada')
  }
  const abrir = (l: LinhaCaixa) => {
    if (l.tipo === 'venda') irPara('vendas/' + l.lancamento!.venda_id)
    else if (l.tipo === 'compra') irPara('compras/' + l.id)
    else setAberta(aberta === l.id ? '' : l.id)
  }

  return (
    <>
      <h1 className="titulo">Livro caixa</h1>
      <Opcoes rotulo="Período" valor={modo} opcoes={[['dia', 'Dia'], ['mes', 'Mês']]} mudar={(m) => (setModo(m), setRecuo(0))} />
      <div className="periodo">
        <button className="so-icone" aria-label="Período anterior" onClick={() => mudar(1)}><ChevronLeft aria-hidden /></button>
        <strong aria-live="polite">{nome}</strong>
        <button className="so-icone" aria-label="Próximo período" disabled={recuo === 0} onClick={() => mudar(-1)}><ChevronRight aria-hidden /></button>
      </div>
      <section className="cartao">
        <h2>Saldo do período</h2>
        <strong className={c.saldo < 0 ? 'heroi baixo' : 'heroi'}>{moeda(c.saldo)}</strong>
        <dl className="ficha">
          {FORMAS_CAIXA.map(([f]) => {
            const Icone = ICONES[f]
            return <div key={f}><dt><Icone aria-hidden />{FORMAS[f]}</dt><dd>{moeda(c.entradas[f])}</dd></div>
          })}
          <div className="soma"><dt>Entrou</dt><dd className="entra">{moeda(c.totalEntradas)}</dd></div>
          <div className="soma"><dt>Saiu</dt><dd>{moeda(c.totalSaidas)}</dd></div>
        </dl>
      </section>
      <section className="cartao">
        <dl className="ficha">
          <div><dt>Vendido</dt><dd>{moeda(c.vendido)}</dd></div>
          <div><dt>Vendido fiado<small>Ainda não entrou no caixa</small></dt><dd className="fiado">{moeda(c.fiado)}</dd></div>
          <div><dt>Lucro bruto<small>Venda menos custo da mercadoria{c.vendidoSemCusto > 0 && `. Faltam ${moeda(c.vendidoSemCusto)} em itens sem custo cadastrado`}</small></dt><dd>{moeda(c.lucro)}</dd></div>
        </dl>
      </section>
      <ul className="lista atalhos">
        <li><button onClick={() => irPara('clientes')}><HandCoins aria-hidden /><span className="nome">Fiado a receber</span><span className="valor">{moeda(devendo)}</span><ChevronRight aria-hidden /></button></li>
      </ul>
      <div className="linha">
        <button onClick={() => irPara('caixa/entrada')}>Anotar entrada</button>
        <button onClick={() => irPara('caixa/saida')}>Anotar saída</button>
      </div>
      <h2>Lançamentos</h2>
      {c.linhas.length === 0 && <p className="vazio">Nada anotado neste período.</p>}
      <ul className="lista">
        {c.linhas.slice(0, quantas).map((l) => (
          <li key={l.id}>
            <button onClick={() => abrir(l)} aria-expanded={l.tipo === 'venda' || l.tipo === 'compra' ? undefined : aberta === l.id}>
              <span className="nome">{titulo(l)}<small>{new Date(l.criado_em).toLocaleString('pt-BR', modo === 'dia' ? { timeStyle: 'short' } : { dateStyle: 'short', timeStyle: 'short' })}{l.lancamento && `, ${FORMAS[l.lancamento.forma]}`}</small></span>
              <span className={`valor ${l.sentido === 'entra' ? 'entra' : l.sentido === 'fiado' ? 'fiado' : ''}`}>{l.sentido === 'entra' ? '+ ' : l.sentido === 'sai' ? '− ' : ''}{moeda(l.valor)}</span>
            </button>
            {aberta === l.id && (
              <div className="linha confirma">
                <button onClick={() => setAberta('')}>Fechar</button>
                <button className="perigo" onClick={async () => { await cancelarLancamento(l.id); sincronizarLogo(); avisar('Lançamento apagado') }}>Apagar lançamento</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {c.linhas.length > quantas && <button className="largo" onClick={() => setQuantas(quantas + 40)}>Mostrar mais</button>}
    </>
  )
}

export function Anotar({ tipo }: { tipo: 'entrada' | 'saida' }) {
  const [valor, setValor] = useState('')
  const [descricao, setDescricao] = useState('')
  const [forma, setForma] = useState<Forma>('dinheiro')
  const [erro, setErro] = useState('')
  const salvar = async () => {
    const v = lerMoeda(valor)
    if (!v) return setErro('Informe o valor.')
    if (!descricao.trim()) return setErro(tipo === 'saida' ? 'Diga com o que foi o gasto.' : 'Diga de onde veio o dinheiro.')
    await registrarLancamento({ tipo, forma, valor: v, descricao: descricao.trim() })
    sincronizarLogo()
    avisar(tipo === 'saida' ? 'Saída anotada' : 'Entrada anotada')
    voltar()
  }
  return (
    <>
      <Topo titulo={tipo === 'saida' ? 'Anotar saída' : 'Anotar entrada'} />
      <form onSubmit={(e) => (e.preventDefault(), salvar())}>
        <p className="dica">{tipo === 'saida' ? 'Para luz, aluguel, retirada e outros gastos. Compra de mercadoria já entra sozinha.' : 'Para troco inicial e outros valores. Venda e fiado pago já entram sozinhos.'}</p>
        <Numero autoFocus rotulo="Valor (R$)" value={valor} onChange={(e) => setValor(e.target.value)} />
        <Campo rotulo="Descrição" maxLength={200} placeholder={tipo === 'saida' ? 'Conta de luz' : 'Troco inicial'} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        <Opcoes rotulo="Forma" valor={forma} opcoes={FORMAS_CAIXA} mudar={setForma} />
        {erro && <p className="erro" role="alert">{erro}</p>}
        <button className="principal largo">Salvar</button>
      </form>
    </>
  )
}
