import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, HandCoins, Package, ShoppingBasket, TrendingUp, Truck } from 'lucide-react'
import logo from '../../marca/logo-clara.svg'
import { irPara } from '../estado'
import { hojeLocal, moeda, resumoCaixa, resumoPorDia, somar } from '../regras'
import { Opcoes, type Dados } from './comum'
import { estaBaixo } from './Produtos'

type Resumo = Pick<ReturnType<typeof resumoCaixa>, 'vendido' | 'lucro' | 'vendidoSemCusto' | 'numeroVendas'>
/** Sem o custo de todos os itens, o lucro seria enganoso: a tela diz isso. */
const textoLucro = (r: Resumo) =>
  r.vendidoSemCusto === 0 ? `${moeda(r.lucro)} de lucro bruto` : r.vendidoSemCusto >= r.vendido ? 'lucro indisponível, falta o custo dos itens' : `${moeda(r.lucro)} de lucro bruto, sem contar itens sem custo`
const textoVendas = (n: number) => `${n} ${n === 1 ? 'venda' : 'vendas'}`

export function Inicio({ dados }: { dados: Dados }) {
  const agora = new Date()
  const iso = hojeLocal(agora)
  const hoje = useMemo(() => resumoCaixa(dados, iso, iso), [dados, iso])
  const devendo = [...dados.dividas.values()].filter((v) => v > 0)
  const baixos = dados.produtos.filter((p) => p.ativo && estaBaixo(p, dados)).length

  return (
    <>
      <section className="faixa">
        <img src={logo} alt="Mercadinho Exemplo" width="402" height="104" />
        <p>{agora.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1>Vendido hoje</h1>
        <strong className="heroi">{moeda(hoje.vendido)}</strong>
        <p>{hoje.numeroVendas === 0 ? 'Nenhuma venda ainda' : `${textoVendas(hoje.numeroVendas)}, ${textoLucro(hoje)}`}</p>
        <button onClick={() => irPara('venda')}><ShoppingBasket aria-hidden /> Vender</button>
      </section>

      {dados.vendas.length > 0 && <Grafico dados={dados} hoje={iso} />}

      <ul className="lista atalhos">
        <li><button onClick={() => irPara('caixa')}><TrendingUp aria-hidden /><span className="nome">Entrou no caixa hoje</span><span className="valor">{moeda(hoje.totalEntradas)}</span><ChevronRight aria-hidden /></button></li>
        <li><button onClick={() => irPara('clientes')}><HandCoins aria-hidden /><span className="nome">Fiado a receber<small>{devendo.length === 0 ? 'Ninguém devendo' : `${devendo.length} ${devendo.length === 1 ? 'cliente' : 'clientes'}`}</small></span><span className="valor">{moeda(somar(devendo))}</span><ChevronRight aria-hidden /></button></li>
        <li><button onClick={() => irPara('produtos')}><Package aria-hidden /><span className="nome">Produtos com estoque baixo</span><span className={baixos ? 'valor baixo' : 'valor'}>{baixos}</span><ChevronRight aria-hidden /></button></li>
        <li><button onClick={() => irPara('comprar')}><Truck aria-hidden /><span className="nome">Registrar compra</span><ChevronRight aria-hidden /></button></li>
      </ul>
    </>
  )
}

function Grafico({ dados, hoje }: { dados: Dados; hoje: string }) {
  const [modo, setModo] = useState<'semana' | 'mes'>('semana')
  const [recuo, setRecuo] = useState(0)
  /** Dia tocado; sem nenhum, a leitura mostra o período inteiro. */
  const [escolhido, setEscolhido] = useState('')
  const dias = useMemo(() => {
    const [a, m, d] = hoje.split('-').map(Number)
    return modo === 'semana' ? resumoPorDia(dados, new Date(a, m - 1, d - 6), new Date(a, m - 1, d)) : resumoPorDia(dados, new Date(a, m - 1 - recuo, 1), new Date(a, m - recuo, 0))
  }, [dados, hoje, modo, recuo])
  const maior = Math.max(...dias.map((d) => d.vendido))
  const dia = dias.find((d) => d.dia === escolhido)
  const lido: Resumo = dia ?? {
    vendido: somar(dias.map((d) => d.vendido)),
    lucro: somar(dias.map((d) => d.lucro)),
    vendidoSemCusto: somar(dias.map((d) => d.vendidoSemCusto)),
    numeroVendas: dias.reduce((t, d) => t + d.numeroVendas, 0),
  }
  const nomeMes = dias[0].data.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  const primeiro = dados.vendas.reduce((t, v) => (v.criado_em < t ? v.criado_em : t), new Date().toISOString())
  const temAntes = hojeLocal(new Date(primeiro)) < dias[0].dia
  const mudarMes = (n: number) => (setRecuo(recuo + n), setEscolhido(''))

  return (
    <section className="cartao">
      <h2>Vendas</h2>
      <Opcoes rotulo="Período das vendas" valor={modo} opcoes={[['semana', 'Últimos 7 dias'], ['mes', 'Mês a mês']]} mudar={(m) => (setModo(m), setRecuo(0), setEscolhido(''))} />
      {modo === 'mes' && (
        <div className="periodo">
          <button className="so-icone" aria-label="Mês anterior" disabled={!temAntes} onClick={() => mudarMes(1)}><ChevronLeft aria-hidden /></button>
          <strong aria-live="polite">{nomeMes}</strong>
          <button className="so-icone" aria-label="Próximo mês" disabled={recuo === 0} onClick={() => mudarMes(-1)}><ChevronRight aria-hidden /></button>
        </div>
      )}
      <p className="leitura" aria-live="polite">
        {dia ? dia.data.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }) : modo === 'semana' ? 'Total dos 7 dias' : 'Total do mês'}
        <strong>{moeda(lido.vendido)}</strong>
        {lido.numeroVendas === 0 ? 'Nenhuma venda' : `${textoVendas(lido.numeroVendas)}, ${textoLucro(lido)}`}
      </p>
      <div className={modo === 'mes' ? 'barras mes' : 'barras'}>
        {dias.map((d, n) => (
          <button
            key={d.dia}
            aria-pressed={d.dia === escolhido}
            aria-label={`${d.data.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric' })}: ${moeda(d.vendido)}`}
            onClick={() => setEscolhido(d.dia === escolhido ? '' : d.dia)}
          >
            <span className="trilho"><span style={{ height: maior ? `${(d.vendido / maior) * 100}%` : 0 }} /></span>
            <span>{modo === 'semana' ? d.data.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '') : n === 0 || (n + 1) % 5 === 0 ? n + 1 : '\u00a0'}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
