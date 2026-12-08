#!/usr/bin/env bash
# Periodic backup / sync: Supabase public schema -> Neon
# Requires: pg_dump/pg_restore 17+, SUPABASE_DATABASE_URL, DATABASE_URL (Neon direct, not pooler)
set -euo pipefail

if [[ -z "${SUPABASE_DATABASE_URL:-}" || -z "${DATABASE_URL:-}" ]]; then
  echo "Defina SUPABASE_DATABASE_URL e DATABASE_URL (Neon)." >&2
  exit 1
fi

DUMP="${TMPDIR:-/tmp}/raenergetica_public_$(date +%Y%m%d_%H%M%S).dump"
echo "Dumping Supabase public schema -> $DUMP"
pg_dump -Fc --no-owner --no-acl --schema=public -d "$SUPABASE_DATABASE_URL" -f "$DUMP"

echo "Restoring into Neon (clean public objects first is manual / optional)"
echo "For a full replace, drop public tables on Neon before restore, or restore into a fresh branch."
pg_restore --no-owner --no-acl --clean --if-exists -d "$DATABASE_URL" "$DUMP" || true

echo "Done. Dump kept at: $DUMP"
echo
echo "Checklist mínimo de sync periódico:"
echo "  1. Rotacione senhas se foram expostas"
echo "  2. Use connection direta (sem pooler) no Neon para restore"
echo "  3. No Supabase IPv6-only, use Session pooler (porta 5432) com user postgres.<ref>"
echo "  4. Agende este script (cron / GitHub Action) 1x/dia se Neon for só backup"
echo "  5. Se o app já escreve no Neon (VITE_USE_NEON_API=true), NÃO rode sync automático — evita sobrescrever dados novos"
