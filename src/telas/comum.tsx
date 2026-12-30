import type { InputHTMLAttributes, ReactNode } from 'react'
import { Banknote, ChevronLeft, CreditCard, NotebookPen, QrCode, ScanBarcode, type LucideIcon } from 'lucide-react'
import { voltar, type useEstoque } from '../estado'
import type { FormaVenda } from '../tipos'

export type Dados = NonNullable<ReturnType<typeof useEstoque>>

export const Topo = ({ titulo, children }: { titulo: string; children?: ReactNode }) => (
  <header className="topo">
    <button className="voltar" onClick={voltar} aria-label="Voltar">
      <ChevronLeft aria-hidden />
    </button>
    <h1>{titulo}</h1>
    {children}
  </header>
)

export const Campo = ({ rotulo, dica, ...resto }: { rotulo: string; dica?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) => (
  <label className="campo">
    <span>{rotulo}</span>
    <input autoComplete="off" {...resto} />
    {dica && <small>{dica}</small>}
  </label>
)

export const Numero = (p: Parameters<typeof Campo>[0]) => <Campo inputMode="decimal" {...p} />

export function Opcoes<T extends string>({ rotulo, valor, opcoes, mudar }: { rotulo: string; valor: T; opcoes: [T, string][]; mudar: (v: T) => void }) {
  return (
    <fieldset className="opcoes">
      <legend>{rotulo}</legend>
      {opcoes.map(([v, nome]) => (
        <label key={v}>
          <input type="radio" name={rotulo} checked={v === valor} onChange={() => mudar(v)} />
          <span>{nome}</span>
        </label>
      ))}
    </fieldset>
  )
}

export const IconeCodigo = () => <ScanBarcode aria-hidden />

export const ICONES: Record<FormaVenda, LucideIcon> = { dinheiro: Banknote, pix: QrCode, debito: CreditCard, credito: CreditCard, fiado: NotebookPen }
