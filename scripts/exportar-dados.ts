// Grava os dados fictícios em dados/*.csv. Uso: npm run dados
// A data final é fixa e a semente também: o resultado é sempre o mesmo.
process.env.TZ = 'America/Sao_Paulo'
const { writeFileSync } = await import('node:fs')
const { gerarExemplo } = await import('../src/exemplo.ts')

const base = gerarExemplo(new Date(2026, 11, 27, 20), 120)
const celula = (v: unknown) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v))
for (const [tabela, linhas] of Object.entries(base)) {
  const colunas = Object.keys(linhas[0])
  writeFileSync(`dados/${tabela}.csv`, [colunas.join(','), ...linhas.map((l) => colunas.map((c) => celula((l as unknown as Record<string, unknown>)[c])).join(','))].join('\n') + '\n')
  console.log(tabela, linhas.length)
}
