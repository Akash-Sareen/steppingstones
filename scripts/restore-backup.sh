#!/usr/bin/env bash
# Restore test: load a downloaded backup into an EMPTY Supabase project (or a local Postgres).
# 1) Apply the migrations to the empty project first:  supabase db push
# 2) Decrypt and restore:
#      ./scripts/restore-backup.sh steppingstones-2026-12-20.dump.gpg "postgresql://..."
set -euo pipefail
file="${1:?backup file (.dump.gpg)}"; url="${2:?target database URL}"
read -r -s -p "Backup passphrase: " pass; echo
gpg --batch --yes --pinentry-mode loopback --passphrase "$pass" --decrypt --output restore.dump "$file"
# the gem balance check expects rows in the order they happened, so pause it while loading
psql "$url" -c "alter table public.gem_ledger disable trigger gem_balance_guard;"
pg_restore --data-only --no-owner --dbname "$url" restore.dump
psql "$url" -c "alter table public.gem_ledger enable trigger gem_balance_guard;"
rm restore.dump
echo "Restored. Sign in and check your streak, then delete this test project if it was a trial."
