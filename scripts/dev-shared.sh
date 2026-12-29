#!/usr/bin/env bash
set -euo pipefail
umask 077
status=$(node_modules/.bin/supabase status -o env 2>/dev/null)
COMBOARD_PUBLISHABLE_KEY=$(sed -n 's/^PUBLISHABLE_KEY="\(sb_publishable_[^"]*\)"$/\1/p' <<< "$status")
COMBOARD_SECRET_KEY=$(sed -n 's/^SECRET_KEY="\(sb_secret_[^"]*\)"$/\1/p' <<< "$status")
unset status
test -n "$COMBOARD_PUBLISHABLE_KEY" && test -n "$COMBOARD_SECRET_KEY" || exit 1
dir=$(mktemp -d)
trap 'rm -f "$dir/key.pem" "$dir/cert.pem"; rmdir "$dir"' EXIT
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=127.0.0.1 \
  -addext subjectAltName=IP:127.0.0.1 -keyout "$dir/key.pem" -out "$dir/cert.pem" 2>/dev/null
export COMBOARD_PUBLISHABLE_KEY COMBOARD_SECRET_KEY COMBOARD_LOCAL_SHARED=1
node_modules/.bin/next dev --webpack --hostname 127.0.0.1 --port 3443 --experimental-https \
  --experimental-https-key "$dir/key.pem" --experimental-https-cert "$dir/cert.pem"
