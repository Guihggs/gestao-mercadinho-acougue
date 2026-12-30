import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // Caminhos relativos: funciona na raiz de um domínio ou dentro de uma pasta (GitHub Pages).
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      manifest: {
        name: 'Mercadinho Exemplo: mercado e açougue',
        short_name: 'Mercadinho',
        description: 'Compras, produtos e estoque da loja',
        lang: 'pt-BR',
        start_url: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#64100f',
        theme_color: '#64100f',
        icons: [
          { src: 'icone-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icone-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icone-android-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // O leitor de código de barras (wasm) também fica guardado no celular.
        globPatterns: ['**/*.{js,css,html,png,svg,wasm,woff2}'],
        // Partes do jsPDF que o recibo não usa.
        globIgnores: ['**/html2canvas*', '**/purify*', '**/index.es-*'],
        maximumFileSizeToCacheInBytes: 4_000_000,
        // Vale já na primeira abertura, sem precisar recarregar para usar sem internet.
        clientsClaim: true,
        navigateFallback: 'index.html',
      },
    }),
  ],
})
