import { useEffect, useRef, useState } from 'react'
import { procurarCodigo } from '../leitor'
import { normalizarCodigo } from '../regras'
import type { Produto } from '../tipos'
import { Campo, Topo, type Dados } from './comum'

const MOTIVOS: Record<string, string> = {
  NotAllowedError: 'A câmera está bloqueada para este aplicativo. Libere a câmera nas permissões do site ou digite o código abaixo.',
  NotFoundError: 'Não encontrei uma câmera neste aparelho. Digite o código abaixo.',
  NotReadableError: 'Outro aplicativo está usando a câmera. Feche-o e tente de novo, ou digite o código abaixo.',
}

export function Ler({ dados, achado, novo }: { dados: Dados; achado: (p: Produto) => void; novo: (codigo: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [erro, setErro] = useState('')
  const [trilha, setTrilha] = useState<MediaStreamTrack | null>(null)
  const [luz, setLuz] = useState(false)
  const [digitado, setDigitado] = useState('')

  const seguir = useRef((_: string) => {})
  seguir.current = (codigo) => {
    const iguais = dados.produtos.filter((p) => p.codigo_barras === codigo)
    const p = iguais.find((x) => x.ativo) ?? iguais[0]
    if (p) achado(p)
    else novo(encodeURIComponent(codigo))
  }

  useEffect(() => {
    let fechado = false
    let fluxo: MediaStream | undefined
    let parar = () => {}
    ;(async () => {
      try {
        if (!navigator.mediaDevices) throw new DOMException('', 'NotFoundError')
        fluxo = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        })
        if (fechado) return fluxo.getTracks().forEach((t) => t.stop())
        const v = video.current!
        v.srcObject = fluxo
        await v.play()
        const t = fluxo.getVideoTracks()[0]
        t.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => {})
        if ((t.getCapabilities?.() as { torch?: boolean } | undefined)?.torch) setTrilha(t)
        parar = procurarCodigo(v, (c) => seguir.current(c))
      } catch (e) {
        if (!fechado) setErro(MOTIVOS[(e as DOMException).name] ?? 'Não consegui abrir a câmera. Digite o código abaixo.')
      }
    })()
    return () => {
      fechado = true
      parar()
      fluxo?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  return (
    <div className="ler">
      <Topo titulo="Ler código de barras">
        {trilha && (
          <button
            aria-pressed={luz}
            onClick={() => trilha.applyConstraints({ advanced: [{ torch: !luz } as MediaTrackConstraintSet] }).then(() => setLuz(!luz)).catch(() => {})}
          >
            {luz ? 'Apagar luz' : 'Acender luz'}
          </button>
        )}
      </Topo>
      {erro ? (
        <p className="erro" role="alert">{erro}</p>
      ) : (
        <div className="visor">
          <video ref={video} playsInline muted />
          <p>Aponte para o código de barras</p>
        </div>
      )}
      <form
        className="linha"
        onSubmit={(e) => {
          e.preventDefault()
          const c = normalizarCodigo(digitado)
          if (/^\d{3,48}$/.test(c)) seguir.current(c)
        }}
      >
        <Campo rotulo="Ou digite o número do código" inputMode="numeric" value={digitado} onChange={(e) => setDigitado(e.target.value.replace(/\D/g, ''))} />
        <button className="principal" disabled={digitado.length < 3}>Buscar</button>
      </form>
    </div>
  )
}
