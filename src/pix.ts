import { telefoneBr } from './regras'

export type TipoChave = 'cpf' | 'cnpj' | 'telefone' | 'email' | 'aleatoria'
export const TIPOS_CHAVE: Record<TipoChave, string> = { cpf: 'CPF', cnpj: 'CNPJ', telefone: 'Telefone', email: 'E-mail', aleatoria: 'Chave aleatória' }

const digitoOk = (n: string, pesos: number[]) => {
  const r = pesos.reduce((t, p, i) => t + p * Number(n[i]), 0) % 11
  return Number(n[pesos.length]) === (r < 2 ? 0 : 11 - r)
}
const cpfOk = (n: string) => /^\d{11}$/.test(n) && !/^(\d)\1+$/.test(n) && digitoOk(n, [10, 9, 8, 7, 6, 5, 4, 3, 2]) && digitoOk(n, [11, 10, 9, 8, 7, 6, 5, 4, 3, 2])
const cnpjOk = (n: string) => /^\d{14}$/.test(n) && !/^(\d)\1+$/.test(n) && digitoOk(n, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) && digitoOk(n, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])

/** Devolve a chave no formato que os bancos esperam, ou null se estiver errada. */
export function normalizarChave(tipo: TipoChave, chave: string): string | null {
  const t = chave.trim()
  const n = t.replace(/\D/g, '')
  if (tipo === 'cpf') return cpfOk(n) ? n : null
  if (tipo === 'cnpj') return cnpjOk(n) ? n : null
  if (tipo === 'telefone') return /^(55)?\d{10,11}$/.test(n) ? '+' + (n.length > 11 ? n : '55' + n) : null
  if (tipo === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) && t.length <= 77 ? t.toLowerCase() : null
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(t) ? t.toLowerCase() : null
}

export const tipoDaChave = (c: string): TipoChave => (c.includes('@') ? 'email' : c.startsWith('+') ? 'telefone' : /^\d{11}$/.test(c) ? 'cpf' : /^\d{14}$/.test(c) ? 'cnpj' : 'aleatoria')

export function mostrarChave(c: string): string {
  const tipo = tipoDaChave(c)
  if (tipo === 'cpf') return c.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
  if (tipo === 'cnpj') return c.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5')
  return tipo === 'telefone' ? telefoneBr(c.slice(3)) : c
}

const campo = (id: string, valor: string) => id + String(valor.length).padStart(2, '0') + valor
const simples = (t: string, max: number) => t.normalize('NFD').replace(/[^\x20-\x7e]/g, '').trim().slice(0, max).trim()

function crc16(t: string): string {
  let crc = 0xffff
  for (const c of t) {
    crc ^= c.charCodeAt(0) << 8
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

/** Pix estático (BR Code): o texto do "copia e cola", que também vai dentro do QR code. */
export function codigoPix({ chave, nome, cidade, valor }: { chave: string; nome: string; cidade: string; valor?: number }): string {
  const corpo =
    campo('00', '01') +
    campo('26', campo('00', 'br.gov.bcb.pix') + campo('01', chave)) +
    campo('52', '0000') +
    campo('53', '986') +
    (valor ? campo('54', valor.toFixed(2)) : '') +
    campo('58', 'BR') +
    campo('59', simples(nome, 25) || 'MERCADINHO EXEMPLO') +
    campo('60', simples(cidade, 15) || 'BRASIL') +
    campo('62', campo('05', '***')) +
    '6304'
  return corpo + crc16(corpo)
}
