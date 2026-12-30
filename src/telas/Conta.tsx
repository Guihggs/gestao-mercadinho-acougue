import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { banco } from '../banco'
import { sincronizarAgora, useSituacao } from '../estado'
import { nuvem } from '../nuvem'
import { Topo } from './comum'

const NOMES = { loja: 'Dados do Pix', produtos: 'Produto', compras: 'Compra', movimentos: 'Item de estoque', clientes: 'Cliente', vendas: 'Venda', lancamentos: 'Livro caixa' }

export function Conta() {
  const usuario = useLiveQuery(async () => (await banco.config.get('usuario'))?.valor as { nome: string; email: string } | undefined)
  const ultima = useLiveQuery(async () => (await banco.config.get('ultima_sincronia'))?.valor as string | undefined)
  const fila = useLiveQuery(() => banco.fila.toArray()) ?? []
  const situacao = useSituacao()
  const [saindo, setSaindo] = useState(false)
  const comErro = fila.filter((f) => f.erro)

  const sair = async () => {
    await nuvem.auth.signOut({ scope: 'local' }).catch(() => {})
    await Promise.all(banco.tables.map((t) => t.clear()))
    location.replace('/')
  }

  return (
    <>
      <Topo titulo="Conta" />
      <p className="resumo">{usuario?.nome}<br />{usuario?.email}</p>
      <h2>Envio dos dados</h2>
      <dl className="ficha">
        <div><dt>Falta enviar</dt><dd>{fila.length === 0 ? 'Nada, tudo salvo na internet' : `${fila.length} ${fila.length === 1 ? 'registro' : 'registros'}`}</dd></div>
        <div><dt>Último envio</dt><dd>{ultima ? new Date(ultima).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Ainda não houve'}</dd></div>
      </dl>
      {comErro.length > 0 && (
        <div className="painel">
          <p>Estes registros estão salvos no celular, mas foram recusados pelo servidor:</p>
          <ul>{comErro.map((f) => <li key={f.seq}>{NOMES[f.tabela]}: {f.erro}</li>)}</ul>
        </div>
      )}
      <button className="largo" disabled={situacao === 'enviando'} onClick={sincronizarAgora}>{situacao === 'enviando' ? 'Enviando…' : 'Enviar agora'}</button>
      {saindo ? (
        <div className="painel">
          <p>{fila.length ? `Há ${fila.length} registros que só existem neste celular. Se sair agora, eles serão perdidos.` : 'Os dados deste celular serão apagados. Eles continuam salvos na internet.'}</p>
          <div className="linha">
            <button onClick={() => setSaindo(false)}>Continuar aqui</button>
            <button className="perigo" onClick={sair}>{fila.length ? 'Sair e perder' : 'Sair'}</button>
          </div>
        </div>
      ) : (
        <button className="discreto" onClick={() => setSaindo(true)}>Sair da conta</button>
      )}
    </>
  )
}
