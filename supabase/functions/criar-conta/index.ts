// Cria a conta de quem tem um convite de uso único. O convite é a autenticação:
// por isso a função não exige login.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const responder = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

async function hash(texto: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto))
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return responder(405, { erro: 'Use POST.' })

  let dados: Record<string, unknown>
  try {
    dados = await req.json()
  } catch {
    return responder(400, { erro: 'Pedido inválido.' })
  }
  const nome = String(dados?.nome ?? '').trim()
  const email = String(dados?.email ?? '').trim().toLowerCase()
  const senha = String(dados?.senha ?? '')
  const convite = String(dados?.convite ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (!nome || nome.length > 80) return responder(400, { erro: 'Informe seu nome.' })
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return responder(400, { erro: 'E-mail inválido.' })
  if (senha.length < 8) return responder(400, { erro: 'A senha precisa ter pelo menos 8 caracteres.' })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
  const convite_hash = await hash(convite)
  const reserva = await admin.rpc('reservar_convite', { p_hash: convite_hash })
  if (reserva.error) return responder(500, { erro: 'Não consegui verificar o convite. Tente de novo.' })
  if (!reserva.data) return responder(403, { erro: 'Convite inválido ou já usado.' })

  const criado = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true })
  if (criado.error || !criado.data.user) {
    await admin.rpc('devolver_convite', { p_hash: convite_hash })
    const existe = criado.error?.code === 'email_exists'
    return responder(existe ? 409 : 400, {
      erro: existe ? 'Já existe uma conta com esse e-mail.' : 'Não consegui criar a conta. Confira o e-mail e use uma senha mais forte.',
    })
  }
  const membro = await admin.from('membros').insert({ user_id: criado.data.user.id, nome })
  if (membro.error) {
    await admin.auth.admin.deleteUser(criado.data.user.id)
    await admin.rpc('devolver_convite', { p_hash: convite_hash })
    return responder(500, { erro: 'Não consegui criar a conta. Tente de novo.' })
  }
  return responder(200, { ok: true })
})
