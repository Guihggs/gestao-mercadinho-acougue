import { useState } from 'react'
import { banco } from '../banco'
import { irPara, sincronizarAgora } from '../estado'
import { CHAVE_PUBLICA, nuvem, URL_NUVEM } from '../nuvem'
import logo from '../../marca/logo.svg'
import { Campo } from './comum'

export function Entrar() {
  const [criando, setCriando] = useState(false)
  const [f, setF] = useState({ nome: '', email: '', senha: '', convite: '' })
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const campo = (nome: keyof typeof f) => ({ name: nome, value: f[nome], onChange: (e: { target: { value: string } }) => setF({ ...f, [nome]: e.target.value }) })

  const entrar = async () => {
    if (criando) {
      const r = await fetch(`${URL_NUVEM}/functions/v1/criar-conta`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: CHAVE_PUBLICA },
        body: JSON.stringify(f),
      })
      if (!r.ok) return setErro((await r.json().catch(() => null))?.erro ?? 'Não consegui criar a conta. Tente de novo.')
      setCriando(false) // a conta já existe: se algo falhar daqui em diante, é só entrar
    }
    const { data, error } = await nuvem.auth.signInWithPassword({ email: f.email.trim(), password: f.senha })
    if (error) return setErro(error.code === 'invalid_credentials' ? 'E-mail ou senha incorretos.' : 'Não consegui entrar. Confira a internet e tente de novo.')
    const membro = await nuvem.from('membros').select('nome').eq('user_id', data.user.id).maybeSingle()
    if (membro.error) return setErro('Não consegui entrar. Confira a internet e tente de novo.')
    if (!membro.data) {
      await nuvem.auth.signOut()
      return setErro('Esta conta não tem acesso à loja.')
    }
    await banco.config.put({ chave: 'usuario', valor: { nome: membro.data.nome, email: data.user.email } })
    irPara('')
    sincronizarAgora()
  }

  return (
    <main className="entrar">
      <img className="marca" src={logo} alt="Mercadinho Exemplo" width="402" height="104" />
      <h1>{criando ? 'Criar conta' : 'Entrar'}</h1>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          setErro('')
          setOcupado(true)
          try {
            await entrar()
          } catch {
            setErro('Sem conexão. A internet só é necessária para entrar; depois o aplicativo funciona sem ela.')
          } finally {
            setOcupado(false)
          }
        }}
      >
        {criando && <Campo rotulo="Seu nome" required maxLength={80} autoComplete="name" {...campo('nome')} />}
        <Campo rotulo="E-mail" type="email" required autoComplete="email" {...campo('email')} />
        <Campo rotulo="Senha" type="password" required minLength={criando ? 8 : undefined} autoComplete={criando ? 'new-password' : 'current-password'} dica={criando ? 'Pelo menos 8 caracteres.' : undefined} {...campo('senha')} />
        {criando && <Campo rotulo="Código de convite" required autoCapitalize="characters" {...campo('convite')} />}
        {erro && <p className="erro" role="alert">{erro}</p>}
        <button className="principal largo" disabled={ocupado}>{ocupado ? 'Aguarde…' : criando ? 'Criar conta' : 'Entrar'}</button>
      </form>
      <button className="discreto" onClick={() => (setCriando(!criando), setErro(''))}>
        {criando ? 'Já tenho conta' : 'Tenho um código de convite'}
      </button>
    </main>
  )
}
