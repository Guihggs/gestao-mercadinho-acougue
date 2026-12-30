import { useState } from 'react'
import { QrCode, ChevronRight, Download, Receipt, Truck, UserRound, Users, ClipboardList, type LucideIcon } from 'lucide-react'
import { modoExemplo } from '../banco'
import { irPara, useInstalar } from '../estado'

const Linha = ({ Icone, nome, sub, ir }: { Icone: LucideIcon; nome: string; sub?: string; ir: () => void }) => (
  <li><button onClick={ir}><Icone aria-hidden /><span className="nome">{nome}{sub && <small>{sub}</small>}</span><ChevronRight aria-hidden /></button></li>
)

function Instalar() {
  const instalar = useInstalar()
  const [passos, setPassos] = useState(false)
  if (!instalar) return null
  return (
    <>
      <ul className="lista atalhos">
        <Linha Icone={Download} nome="Instalar app no celular" sub="Abre pelo ícone, em tela cheia" ir={async () => setPassos(!(await instalar()))} />
      </ul>
      {passos && (
        <div className="painel" role="status">
          <p>Toque nos três pontos do Chrome, no alto da tela, e escolha "Instalar app" ou "Adicionar à tela inicial".</p>
          <p>Se o app já estiver instalado, abra pelo ícone do mercadinho na tela do celular.</p>
        </div>
      )}
    </>
  )
}

export const Mais = () => (
  <>
    <h1 className="titulo">Mais</h1>
    <Instalar />
    <ul className="lista atalhos">
      <Linha Icone={Users} nome="Clientes e fiado" ir={() => irPara('clientes')} />
      <Linha Icone={Receipt} nome="Vendas" sub="Ver, enviar recibo ou cancelar" ir={() => irPara('vendas')} />
    </ul>
    <ul className="lista atalhos">
      <Linha Icone={Truck} nome="Registrar compra" sub="Mercadoria que chegou" ir={() => irPara('comprar')} />
      <Linha Icone={ClipboardList} nome="Compras anteriores" ir={() => irPara('compras')} />
    </ul>
    <ul className="lista atalhos">
      <Linha Icone={QrCode} nome="Receber por Pix" sub="Chave que aparece no QR code" ir={() => irPara('pix')} />
      {!modoExemplo && <Linha Icone={UserRound} nome="Conta e envio dos dados" ir={() => irPara('conta')} />}
    </ul>
  </>
)
