#!/usr/bin/env bash
set -euo pipefail
# ローカル公開キーだけを子プロセスに渡す。ファイルには書き込まない。
key=$(node_modules/.bin/supabase status -o env | sed -n 's/^PUBLISHABLE_KEY="\(sb_publishable_[^"]*\)"$/\1/p')
test -n "$key" || { echo 'ローカルSupabaseの公開キーが取得できません。' >&2; exit 1; }
export COMBOARD_PUBLISHABLE_KEY="$key"
exec node_modules/.bin/next dev --webpack --hostname 127.0.0.1
