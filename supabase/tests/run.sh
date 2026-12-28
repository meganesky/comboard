#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
# コンテナ内のローカルソケットだけを使用。外部接続設定を読まない。
sed '/^\\ir /{
r supabase/seed.sql
d
}' supabase/tests/db.sql | docker exec -i supabase_db_combo-memo psql -Xq -U postgres -d postgres -v ON_ERROR_STOP=1
