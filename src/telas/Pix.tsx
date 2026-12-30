import { useMemo, useState } from 'react'
import { Copy } from 'lucide-react'
import { renderSVG } from 'uqr'
import { modoExemplo, salvarPix } from '../banco'
import { avisar, irPara, sincronizarLogo, voltar } from '../estado'
import { codigoPix, mostrarChave, normalizarChave, tipoDaChave, TIPOS_CHAVE, type TipoChave } from '../pix'
import { moeda } from '../regras'
import type { Loja } from '../tipos'
import { Campo, Topo, type Dados } from './comum'

export function QrPix({ loja, valor }: { loja?: Loja; valor: number }) {
  const codigo = loja?.pix_chave ? codigoPix({ chave: loja.pix_chave, nome: loja.pix_nome ?? '', cidade: loja.pix_cidade ?? '', valor }) : ''
  const svg = useMemo(() => codigo && renderSVG(codigo, { ecc: 'M', border: 4 }), [codigo])
  if (!codigo)
    return (
      <div className="painel">
        <p>Cadastre a chave Pix da loja para mostrar o QR code ao cliente.</p>
        <button type="button" className="largo" onClick={() => irPara('pix')}>Cadastrar chave Pix</button>
      </div>
    )
  return (
    <section className="cartao qr" aria-label="QR code do Pix">
      <p>{modoExemplo ? 'QR code de exemplo, não paga de verdade' : 'O cliente aponta a câmera do banco'}</p>
      <div role="img" aria-label={`QR code para pagar ${moeda(valor)}`} dangerouslySetInnerHTML={{ __html: svg }} />
      <strong>{moeda(valor)}</strong>
      <button type="button" onClick={() => navigator.clipboard.writeText(codigo).then(() => avisar('Código Pix copiado'), () => avisar('Não consegui copiar'))}><Copy aria-hidden /> Copiar código Pix</button>
      <small>O aplicativo não sabe se o Pix caiu. Confira no seu banco antes de concluir.</small>
    </section>
  )
}

export function FormPix({ dados }: { dados: Dados }) {
  const atual = dados.loja
  const [tipo, setTipo] = useState<TipoChave>(atual?.pix_chave ? tipoDaChave(atual.pix_chave) : 'cpf')
  const [chave, setChave] = useState(atual?.pix_chave ? mostrarChave(atual.pix_chave) : '')
  const [nome, setNome] = useState(atual?.pix_nome ?? '')
  const [cidade, setCidade] = useState(atual?.pix_cidade ?? '')
  const [erro, setErro] = useState('')
  const salvar = async () => {
    const pix_chave = normalizarChave(tipo, chave)
    if (!pix_chave) return setErro(`Confira a chave: ela não é ${{ cpf: 'um CPF válido', cnpj: 'um CNPJ válido', telefone: 'um telefone com DDD', email: 'um e-mail válido', aleatoria: 'uma chave aleatória válida' }[tipo]}.`)
    await salvarPix({ pix_chave, pix_nome: nome.trim() || null, pix_cidade: cidade.trim() || null })
    sincronizarLogo()
    avisar('Chave Pix salva')
    voltar()
  }
  return (
    <>
      <Topo titulo="Receber por Pix" />
      <form onSubmit={(e) => (e.preventDefault(), salvar())}>
        <label className="campo">
          <span>Tipo de chave</span>
          <select value={tipo} onChange={(e) => (setTipo(e.target.value as TipoChave), setErro(''))}>
            {Object.entries(TIPOS_CHAVE).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          </select>
        </label>
        <Campo rotulo="Chave" inputMode={tipo === 'cpf' || tipo === 'cnpj' ? 'numeric' : tipo === 'telefone' ? 'tel' : undefined} maxLength={77} autoCapitalize="none" value={chave} onChange={(e) => setChave(e.target.value)} />
        <Campo rotulo="Nome de quem recebe" dica="Em branco, o código leva o nome Mercadinho Exemplo." maxLength={60} value={nome} onChange={(e) => setNome(e.target.value)} />
        <Campo rotulo="Cidade" maxLength={60} value={cidade} onChange={(e) => setCidade(e.target.value)} />
        <p className="dica">Quem pagar vê o nome e parte do documento ligados à chave, como em qualquer Pix.</p>
        {erro && <p className="erro" role="alert">{erro}</p>}
        <button className="principal largo">Salvar chave</button>
      </form>
    </>
  )
}
