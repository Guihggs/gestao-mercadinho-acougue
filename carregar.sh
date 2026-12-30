#!/usr/bin/env bash
# Cria o esquema em um banco vazio, carrega dados/*.csv e roda as verificações.
# Uso: DATABASE_URL=postgresql://postgres@localhost:5432/mercadinho bash carregar.sh
set -euo pipefail
cd "$(dirname "$0")"
: "${DATABASE_URL:?Defina DATABASE_URL}"
export DATABASE_URL PGOPTIONS='-c client_min_messages=notice'
rodar() { psql "$DATABASE_URL" -X -q -v ON_ERROR_STOP=1 "$@"; }

rodar -f testes/00_ambiente_local.sql
for f in supabase/migrations/*.sql; do rodar -f "$f"; done
for t in produtos clientes compras vendas movimentos lancamentos; do
  rodar -c "\\copy public.$t ($(head -n 1 "dados/$t.csv")) from 'dados/$t.csv' csv header"
done
rodar -c 'analyze'
rodar -o /dev/null -f testes/testes.sql
node testes/conferir.ts
