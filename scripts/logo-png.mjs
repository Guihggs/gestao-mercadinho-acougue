// Converte os SVGs de marca/ nos PNGs do aplicativo. Uso: node scripts/logo-png.mjs (depois de logo.py)
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const navegador = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium' })
const pagina = await navegador.newPage()
for (const [svg, png, l, a] of [
  ['icone', 'public/icone-192.png', 192, 192],
  ['icone', 'public/icone-512.png', 512, 512],
  ['icone-android', 'public/icone-android-512.png', 512, 512],
  ['logo', 'src/logo-recibo.png', 1000, null],
]) {
  const texto = readFileSync(`marca/${svg}.svg`, 'utf8')
  const [, , vl, va] = texto.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number)
  const altura = a ?? Math.round((l * va) / vl)
  await pagina.setViewportSize({ width: l, height: altura })
  await pagina.setContent(`<style>body{margin:0;background:#fff}svg{display:block;width:100%;height:100vh}</style>${texto}`)
  await pagina.screenshot({ path: png })
}
await navegador.close()
