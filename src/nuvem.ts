import { createClient } from '@supabase/supabase-js'

// Chave pública por definição: quem protege os dados são as regras de acesso do banco.
// Sem as variáveis (modo de exemplo) o endereço é inválido de propósito: nada pode ser enviado.
export const URL_NUVEM: string = import.meta.env.VITE_SUPABASE_URL ?? 'https://exemplo.invalid'
export const CHAVE_PUBLICA: string = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? 'exemplo'

export const nuvem = createClient(URL_NUVEM, CHAVE_PUBLICA, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  // Quem decide quando tentar de novo é estado.ts; a insistência da biblioteca prendia o envio após a volta do sinal.
  db: { retry: false },
  // Com sinal fraco, desiste em 20 s em vez de ficar esperando para sempre.
  global: { fetch: (alvo, o) => fetch(alvo, { ...o, signal: o?.signal ?? AbortSignal.timeout(20_000) }) },
})
