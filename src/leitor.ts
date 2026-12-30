import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import urlWasm from 'zxing-wasm/reader/zxing_reader.wasm?url'
import { normalizarCodigo } from './regras'

// O arquivo vem do próprio aplicativo, não de um CDN, para ler códigos sem internet.
prepareZXingModule({ overrides: { locateFile: (nome: string, prefixo: string) => (nome.endsWith('.wasm') ? urlWasm : prefixo + nome) } })

interface DetectorNativo {
  detect(origem: CanvasImageSource): Promise<{ rawValue: string }[]>
}
declare const BarcodeDetector: {
  new (o: { formats: string[] }): DetectorNativo
  getSupportedFormats(): Promise<string[]>
}

async function detectorNativo(): Promise<DetectorNativo | null> {
  try {
    if (!('BarcodeDetector' in window)) return null
    const aceitos = await BarcodeDetector.getSupportedFormats()
    const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'].filter((f) => aceitos.includes(f))
    return formats.includes('ean_13') ? new BarcodeDetector({ formats }) : null
  } catch {
    return null
  }
}

/** Procura códigos no vídeo até achar um. Só aceita depois de duas leituras iguais. Devolve a função que para. */
export function procurarCodigo(video: HTMLVideoElement, achou: (codigo: string) => void): () => void {
  let parado = false
  const tela = document.createElement('canvas')
  const ctx = tela.getContext('2d', { willReadFrequently: true })!

  const lerZxing = async () => {
    const escala = Math.min(1, 1280 / video.videoWidth)
    tela.width = Math.round(video.videoWidth * escala)
    tela.height = Math.round(video.videoHeight * escala)
    ctx.drawImage(video, 0, 0, tela.width, tela.height)
    const r = await readBarcodes(ctx.getImageData(0, 0, tela.width, tela.height), {
      formats: ['EAN13', 'EAN8', 'UPCA', 'UPCE', 'Code128'],
      tryHarder: true,
      maxNumberOfSymbols: 1,
    })
    return r.find((x) => x.isValid)?.text
  }

  ;(async () => {
    const nativo = await detectorNativo()
    let anterior = ''
    for (let n = 0; !parado; n++) {
      if (video.readyState >= 2 && video.videoWidth) {
        try {
          // O leitor do Android é o mais rápido; o embutido entra a cada três quadros, caso ele falhe.
          const lido = nativo && n % 3 !== 2 ? (await nativo.detect(video).catch(() => []))[0]?.rawValue : await lerZxing()
          if (parado) return
          if (lido) {
            const codigo = normalizarCodigo(lido)
            if (codigo === anterior) {
              parado = true
              navigator.vibrate?.(60)
              achou(codigo)
              return
            }
            anterior = codigo
          }
        } catch (e) {
          console.error('Falha ao ler quadro', e)
        }
      }
      await new Promise((r) => setTimeout(r, 80))
    }
  })()
  return () => {
    parado = true
  }
}
