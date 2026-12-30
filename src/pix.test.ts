import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { encode } from 'uqr'
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import { codigoPix, normalizarChave } from './pix'

const EVP = '123e4567-e12b-12d1-a456-426655440000'

test('gera o mesmo código do manual do Banco Central', () => {
  expect(codigoPix({ chave: EVP, nome: 'Fulano de Tal', cidade: 'BRASILIA' })).toBe(
    '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D',
  )
})

test('leva o valor com centavos e ponto', () => {
  expect(codigoPix({ chave: EVP, nome: 'Loja', cidade: 'Goiania', valor: 1234.5 })).toContain('530398654071234.505802BR')
})

test('tira acentos e corta nome e cidade no limite', () => {
  const c = codigoPix({ chave: EVP, nome: 'Açougue São José do Mercadinho Modelo', cidade: 'São José dos Campos' })
  expect(c).toContain('5925Acougue Sao Jose do Merca')
  expect(c).toContain('6015Sao Jose dos Ca')
})

test('confere e normaliza cada tipo de chave', () => {
  expect(normalizarChave('cpf', '529.982.247-25')).toBe('52998224725')
  expect(normalizarChave('cpf', '529.982.247-24')).toBeNull()
  expect(normalizarChave('cpf', '111.111.111-11')).toBeNull()
  expect(normalizarChave('cnpj', '11.222.333/0001-81')).toBe('11222333000181')
  expect(normalizarChave('cnpj', '11.222.333/0001-80')).toBeNull()
  expect(normalizarChave('telefone', '(61) 99999-0000')).toBe('+5561999990000')
  expect(normalizarChave('telefone', '99999')).toBeNull()
  expect(normalizarChave('email', ' Loja@Exemplo.com ')).toBe('loja@exemplo.com')
  expect(normalizarChave('aleatoria', EVP.toUpperCase())).toBe(EVP)
  expect(normalizarChave('aleatoria', 'abc')).toBeNull()
})

test('o QR code desenhado é lido de volta igual', async () => {
  prepareZXingModule({ overrides: { wasmBinary: readFileSync('node_modules/zxing-wasm/dist/reader/zxing_reader.wasm').buffer as ArrayBuffer } })
  const codigo = codigoPix({ chave: EVP, nome: 'Loja', cidade: 'BRASIL', valor: 37.97 })
  const { data, size } = encode(codigo, { ecc: 'M', border: 4 })
  const e = 4
  const img = { width: size * e, height: size * e, data: new Uint8ClampedArray(size * e * size * e * 4).fill(255) }
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (data[Math.floor(y / e)][Math.floor(x / e)]) img.data.fill(0, (y * img.width + x) * 4, (y * img.width + x) * 4 + 3)
  expect((await readBarcodes(img as ImageData, { formats: ['QRCode'] }))[0]?.text).toBe(codigo)
})
