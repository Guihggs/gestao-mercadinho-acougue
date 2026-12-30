import { useState } from 'react'
import { registrarContagem, salvarProduto } from '../banco'
import { irPara, sincronizarLogo, trocarPor, voltar } from '../estado'
import { campoMoeda, idDoCodigo, idsCancelados, lerMoeda, lerNumero, moeda, paraCampo, quantidade, semAcento } from '../regras'
import { CATEGORIAS, type Produto, type Unidade } from '../tipos'
import { Campo, IconeCodigo, Numero, Opcoes, Topo, type Dados } from './comum'

export const buscar = (produtos: Produto[], texto: string) => {
  const partes = semAcento(texto).split(/\s+/).filter(Boolean)
  return produtos.filter((p) => {
    const alvo = semAcento(`${p.nome} ${p.categoria} ${p.codigo_barras ?? ''}`)
    return partes.every((x) => alvo.includes(x))
  })
}

export const estaBaixo = (p: Produto, dados: Pick<Dados, 'saldos'>) =>
  p.estoque_minimo != null && (dados.saldos.get(p.id)?.quantidade ?? 0) <= p.estoque_minimo

export function ListaProdutos({ dados }: { dados: Dados }) {
  const [texto, setTexto] = useState('')
  const [soBaixos, setSoBaixos] = useState(false)
  const ativos = dados.produtos.filter((p) => p.ativo)
  const baixos = ativos.filter((p) => estaBaixo(p, dados))
  const lista = buscar(soBaixos ? baixos : ativos, texto)
  const valor = ativos.reduce((t, p) => {
    const s = dados.saldos.get(p.id)
    return t + Math.max(s?.quantidade ?? 0, 0) * (s?.custo ?? 0)
  }, 0)
  return (
    <>
      <h1 className="titulo">Estoque</h1>
      {ativos.length > 0 && <p className="resumo">{moeda(valor)} em mercadoria, a preço de custo</p>}
      <div className="linha">
        <input type="search" aria-label="Buscar produto" placeholder="Buscar produto" value={texto} onChange={(e) => setTexto(e.target.value)} />
        <button className="quadrado" aria-label="Ler código de barras" onClick={() => irPara('produtos/ler')}><IconeCodigo /></button>
      </div>
      {(baixos.length > 0 || soBaixos) && (
        <button className="filtro" aria-pressed={soBaixos} onClick={() => setSoBaixos(!soBaixos)}>
          Estoque baixo: {baixos.length}
        </button>
      )}
      {ativos.length === 0 ? (
        <div className="vazio">
          <p>Nenhum produto cadastrado ainda.</p>
          <p>Leia o código de barras do primeiro produto, ou cadastre pelo nome o que não tem código.</p>
        </div>
      ) : lista.length === 0 ? (
        <p className="vazio">Nenhum produto encontrado.</p>
      ) : (
        <ul className="lista">
          {lista.map((p) => {
            const s = dados.saldos.get(p.id)
            return (
              <li key={p.id}>
                <button onClick={() => irPara('produtos/ficha/' + p.id)}>
                  <span className="nome">{p.nome}<small>{p.preco_venda != null ? `${moeda(p.preco_venda)} / ${p.unidade}` : 'Sem preço de venda'}</small></span>
                  <span className={estaBaixo(p, dados) ? 'valor baixo' : 'valor'}>
                    {quantidade(s?.quantidade ?? 0, p.unidade)}
                    {estaBaixo(p, dados) && <small>baixo</small>}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <button className="principal largo" onClick={() => irPara('produtos/novo')}>Cadastrar produto sem código</button>
    </>
  )
}

export function FormProduto({ dados, codigo, id, depois }: { dados: Dados; codigo?: string; id?: string; depois?: (id: string) => string }) {
  const atual = id ? dados.produtos.find((p) => p.id === id) : undefined
  const cod = atual?.codigo_barras ?? codigo ?? null
  const [nome, setNome] = useState(atual?.nome ?? '')
  const [categoria, setCategoria] = useState(atual?.categoria ?? CATEGORIAS[0])
  const [unidade, setUnidade] = useState<Unidade>(atual?.unidade ?? 'un')
  const [preco, setPreco] = useState(campoMoeda(atual?.preco_venda ?? null))
  const [minimo, setMinimo] = useState(paraCampo(atual?.estoque_minimo ?? null))
  const [erro, setErro] = useState('')
  if (id && !atual) return <Topo titulo="Produto não encontrado" />
  const temMovimento = !!atual && dados.movimentos.some((m) => m.produto_id === atual.id)

  const salvar = async () => {
    const n = nome.trim()
    if (!n) return setErro('Informe o nome do produto.')
    if (preco.trim() && lerMoeda(preco) == null) return setErro('O preço de venda não é um número válido.')
    if (minimo.trim() && lerNumero(minimo) == null) return setErro('O estoque mínimo não é um número válido.')
    if (!cod && dados.produtos.some((p) => p.ativo && p.id !== id && semAcento(p.nome) === semAcento(n))) return setErro('Já existe um produto com esse nome.')
    const novoId = atual?.id ?? (cod ? await idDoCodigo(cod) : crypto.randomUUID())
    await salvarProduto({
      id: novoId,
      codigo_barras: cod,
      nome: n,
      categoria,
      unidade,
      preco_venda: lerMoeda(preco),
      estoque_minimo: lerNumero(minimo),
      ativo: true,
    })
    sincronizarLogo()
    if (depois) trocarPor(depois(novoId))
    else voltar()
  }

  return (
    <>
      <Topo titulo={atual ? 'Editar produto' : 'Novo produto'} />
      <form onSubmit={(e) => (e.preventDefault(), salvar())}>
        {cod && <p className="codigo">Código {cod}</p>}
        <Campo rotulo="Nome" autoFocus={!atual} maxLength={120} value={nome} onChange={(e) => setNome(e.target.value)} />
        {temMovimento ? (
          <p className="dica">Vendido por {unidade === 'kg' ? 'quilo' : 'unidade'}. Não dá para mudar porque já há estoque registrado.</p>
        ) : (
          <Opcoes rotulo="Vendido por" valor={unidade} opcoes={[['un', 'Unidade'], ['kg', 'Quilo']]} mudar={setUnidade} />
        )}
        <label className="campo">
          <span>Categoria</span>
          <select value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            {CATEGORIAS.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <Numero rotulo={`Preço de venda por ${unidade} (R$)`} dica="Pode deixar em branco e preencher depois." value={preco} onChange={(e) => setPreco(e.target.value)} />
        <Numero rotulo={`Avisar quando o estoque chegar a (${unidade})`} dica="Opcional." value={minimo} onChange={(e) => setMinimo(e.target.value)} />
        {erro && <p className="erro" role="alert">{erro}</p>}
        <button className="principal largo">Salvar produto</button>
      </form>
    </>
  )
}

export function FichaProduto({ dados, id }: { dados: Dados; id: string }) {
  const p = dados.produtos.find((x) => x.id === id)
  const [contando, setContando] = useState(false)
  const [contado, setContado] = useState('')
  const [custo, setCusto] = useState('')
  const [erro, setErro] = useState('')
  if (!p) return <Topo titulo="Produto não encontrado" />
  const s = dados.saldos.get(id)
  const canceladas = idsCancelados(dados.compras, dados.vendas)
  const historico = dados.movimentos
    .filter((m) => m.produto_id === id && !canceladas.has(m.compra_id ?? m.venda_id ?? ''))
    .sort((a, b) => Date.parse(b.criado_em) - Date.parse(a.criado_em))
    .slice(0, 30)
  const lucro = p.preco_venda != null && s?.custo != null ? p.preco_venda - s.custo : null

  const salvarContagem = async () => {
    const q = lerNumero(contado)
    const c = custo.trim() ? lerMoeda(custo) : (s?.custo ?? null)
    if (q == null || (p.unidade === 'un' && !Number.isInteger(q))) return setErro(p.unidade === 'un' ? 'Informe um número inteiro.' : 'Informe o peso em quilos.')
    if (custo.trim() && c == null) return setErro('O custo não é um número válido.')
    await registrarContagem(id, q, c)
    sincronizarLogo()
    setContando(false)
    setContado('')
    setCusto('')
    setErro('')
  }

  return (
    <>
      <Topo titulo={p.nome}>
        <button onClick={() => irPara('produtos/editar/' + id)}>Editar</button>
      </Topo>
      {!p.ativo && <p className="aviso">Produto fora de uso.</p>}
      <dl className="ficha">
        <div className="destaque"><dt>Em estoque</dt><dd>{quantidade(s?.quantidade ?? 0, p.unidade)}</dd></div>
        <div><dt>Custo médio</dt><dd>{s?.custo != null ? `${moeda(s.custo)} / ${p.unidade}` : 'Ainda sem custo'}</dd></div>
        <div><dt>Preço de venda</dt><dd>{p.preco_venda != null ? `${moeda(p.preco_venda)} / ${p.unidade}` : 'Não informado'}</dd></div>
        {lucro != null && <div><dt>Ganho por {p.unidade}</dt><dd className={lucro < 0 ? 'baixo' : ''}>{moeda(lucro)}</dd></div>}
        <div><dt>Categoria</dt><dd>{p.categoria}</dd></div>
        {p.codigo_barras && <div><dt>Código</dt><dd>{p.codigo_barras}</dd></div>}
      </dl>
      {contando ? (
        <form className="painel" onSubmit={(e) => (e.preventDefault(), salvarContagem())}>
          <Numero autoFocus rotulo={`Quanto há na loja agora (${p.unidade})`} value={contado} onChange={(e) => setContado(e.target.value)} />
          {s?.custo == null && <Numero rotulo={`Quanto custou cada ${p.unidade} (R$)`} dica="Se não souber, deixe em branco." value={custo} onChange={(e) => setCusto(e.target.value)} />}
          {erro && <p className="erro" role="alert">{erro}</p>}
          <div className="linha">
            <button type="button" onClick={() => setContando(false)}>Desistir</button>
            <button className="principal">Salvar contagem</button>
          </div>
        </form>
      ) : (
        <button className="principal largo" onClick={() => setContando(true)}>Contar estoque</button>
      )}
      {historico.length > 0 && <h2>Histórico</h2>}
      <ul className="lista">
        {historico.map((m) => (
          <li key={m.id} className="parado">
            <span className="nome">{{ compra: 'Compra', contagem: 'Contagem', venda: 'Venda' }[m.tipo]}<small>{new Date(m.criado_em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</small></span>
            <span className="valor">{m.quantidade > 0 ? '+' : ''}{quantidade(m.quantidade, p.unidade)}{(m.valor_total ?? m.custo_total) != null && <small>{moeda((m.valor_total ?? m.custo_total)!)}</small>}</span>
          </li>
        ))}
      </ul>
      <button
        className="discreto"
        onClick={async () => {
          await salvarProduto({ ...p, ativo: !p.ativo })
          sincronizarLogo()
        }}
      >
        {p.ativo ? 'Tirar produto de uso' : 'Voltar a usar este produto'}
      </button>
    </>
  )
}
