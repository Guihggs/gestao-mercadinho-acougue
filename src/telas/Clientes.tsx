import { useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { registrarRecebimento, salvarCliente } from '../banco'
import { avisar, irPara, sincronizarLogo, trocarPor, voltar } from '../estado'
import { idsCancelados, lerMoeda, linkWhatsapp, moeda, semAcento, somar, telefoneBr } from '../regras'
import { FORMAS, type Forma } from '../tipos'
import { FORMAS_CAIXA } from './Caixa'
import { QrPix } from './Pix'
import { Campo, Numero, Opcoes, Topo, type Dados } from './comum'

export function ListaClientes({ dados }: { dados: Dados }) {
  const [texto, setTexto] = useState('')
  const deve = (id: string) => dados.dividas.get(id) ?? 0
  const lista = dados.clientes
    .filter((c) => (c.ativo || deve(c.id) !== 0) && semAcento(`${c.nome} ${c.telefone ?? ''}`).includes(semAcento(texto.trim())))
    .sort((a, b) => deve(b.id) - deve(a.id))
  const total = somar([...dados.dividas.values()].filter((v) => v > 0))
  return (
    <>
      <Topo titulo="Clientes e fiado"><button onClick={() => irPara('clientes/novo')}>Novo</button></Topo>
      <section className="cartao"><h2>Fiado a receber</h2><strong className="heroi">{moeda(total)}</strong></section>
      {dados.clientes.length === 0 ? (
        <p className="vazio">Cadastre o primeiro cliente com nome e telefone. Depois, na venda, escolha Fiado e o nome dele.</p>
      ) : (
        <>
          <input type="search" aria-label="Buscar cliente" placeholder="Buscar cliente" value={texto} onChange={(e) => setTexto(e.target.value)} />
          <ul className="lista">
            {lista.map((c) => (
              <li key={c.id}>
                <button onClick={() => irPara('clientes/' + c.id)}>
                  <span className="nome">{c.nome}<small>{c.telefone ? telefoneBr(c.telefone) : 'Sem telefone'}</small></span>
                  <span className={deve(c.id) > 0 ? 'valor fiado' : 'valor'}>{deve(c.id) > 0 ? <>{moeda(deve(c.id))}<small>deve</small></> : deve(c.id) < 0 ? <>{moeda(-deve(c.id))}<small>de crédito</small></> : 'Em dia'}</span>
                </button>
              </li>
            ))}
            {lista.length === 0 && <li className="parado">Nenhum cliente encontrado.</li>}
          </ul>
        </>
      )}
    </>
  )
}

export function FormCliente({ dados, id }: { dados: Dados; id?: string }) {
  const atual = dados.clientes.find((c) => c.id === id)
  const [nome, setNome] = useState(atual?.nome ?? '')
  const [telefone, setTelefone] = useState(atual?.telefone ?? '')
  const [erro, setErro] = useState('')
  const salvar = async () => {
    if (!nome.trim()) return setErro('Informe o nome do cliente.')
    const novoId = atual?.id ?? crypto.randomUUID()
    await salvarCliente({ id: novoId, nome: nome.trim(), telefone: telefone.trim() || null, ativo: true })
    sincronizarLogo()
    avisar('Cliente salvo')
    if (atual) voltar()
    else trocarPor('clientes/' + novoId)
  }
  return (
    <>
      <Topo titulo={atual ? 'Editar cliente' : 'Novo cliente'} />
      <form onSubmit={(e) => (e.preventDefault(), salvar())}>
        <Campo rotulo="Nome" autoFocus maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} />
        <Campo rotulo="Telefone" type="tel" maxLength={30} dica="Com DDD, para enviar o recibo pelo WhatsApp." value={telefone} onChange={(e) => setTelefone(e.target.value)} />
        {erro && <p className="erro" role="alert">{erro}</p>}
        <button className="principal largo">Salvar cliente</button>
      </form>
    </>
  )
}

export function FichaCliente({ dados, id }: { dados: Dados; id: string }) {
  const [valor, setValor] = useState('')
  const [forma, setForma] = useState<Forma>('dinheiro')
  const [erro, setErro] = useState('')
  const c = dados.clientes.find((x) => x.id === id)
  if (!c) return <Topo titulo="Cliente não encontrado" />
  const deve = dados.dividas.get(id) ?? 0
  const canceladas = idsCancelados(dados.vendas)
  const historico = dados.lancamentos
    .filter((l) => l.cliente_id === id && !l.cancelado_em && !canceladas.has(l.venda_id ?? ''))
    .sort((a, b) => Date.parse(b.criado_em) - Date.parse(a.criado_em))
    .slice(0, 50)

  const aReceber = valor.trim() ? lerMoeda(valor) : deve
  const receber = async () => {
    const v = aReceber
    if (!v) return setErro('Informe um valor válido.')
    if (v > deve) return setErro(`A dívida é de ${moeda(deve)}. Receba até esse valor.`)
    await registrarRecebimento(id, v, forma)
    sincronizarLogo()
    avisar(`${moeda(v)} recebidos`)
    setValor('')
    setErro('')
  }
  return (
    <>
      <Topo titulo={c.nome}><button onClick={() => irPara('clientes/editar/' + id)}>Editar</button></Topo>
      <section className="cartao">
        <h2>{deve < 0 ? 'Crédito do cliente' : 'Deve'}</h2>
        <strong className="heroi">{moeda(Math.abs(deve))}</strong>
        <p>{c.telefone ? telefoneBr(c.telefone) : 'Sem telefone'}</p>
      </section>
      {deve > 0 && (
        <>
          <form className="painel" onSubmit={(e) => (e.preventDefault(), receber())}>
            <Numero rotulo="Receber pagamento (R$)" dica={`Em branco recebe tudo: ${moeda(deve)}.`} value={valor} onChange={(e) => setValor(e.target.value)} />
            <Opcoes rotulo="Forma" valor={forma} opcoes={FORMAS_CAIXA} mudar={setForma} />
            {forma === 'pix' && aReceber != null && aReceber > 0 && aReceber <= deve && <QrPix loja={dados.loja} valor={aReceber} />}
            {erro && <p className="erro" role="alert">{erro}</p>}
            <button className="principal largo">{forma === 'pix' ? 'Já caiu na conta, registrar' : 'Receber'}</button>
          </form>
          {c.telefone && (
            <a className="botao largo" target="_blank" rel="noopener" href={linkWhatsapp(c.telefone, `Olá, ${c.nome}! Seu saldo no Mercadinho Exemplo está em ${moeda(deve)}. Pode acertar quando for melhor para você. Obrigado!`)}>
              <MessageCircle aria-hidden /> Lembrar pelo WhatsApp
            </a>
          )}
        </>
      )}
      {historico.length > 0 && <h2>Histórico</h2>}
      <ul className="lista">
        {historico.map((l) => (
          <li key={l.id}>
            <button disabled={!l.venda_id} onClick={() => irPara('vendas/' + l.venda_id)}>
              <span className="nome">{l.tipo === 'recebimento' ? 'Pagou fiado' : 'Comprou'}<small>{new Date(l.criado_em).toLocaleDateString('pt-BR')}, {FORMAS[l.forma]}</small></span>
              <span className={l.forma === 'fiado' ? 'valor fiado' : 'valor'}>{moeda(l.valor)}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
