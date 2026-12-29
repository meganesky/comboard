// 実際のパスワード照合は行わず、独立した接続から同じ集計枠を取得する。
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'

const status = execFileSync('node_modules/.bin/supabase', ['status', '-o', 'env'], {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'ignore'],
})
const key = status.match(/^SECRET_KEY="(sb_secret_[^"]+)"$/m)?.[1]
assert(key && status.includes('API_URL="http://127.0.0.1:54321"'))
const ip = randomBytes(32).toString('hex')
const id = 1000000000000 + Math.floor(Math.random() * 1000000000)
async function attempt() {
  const response = await fetch('http://127.0.0.1:54321/rest/v1/rpc/consume_rate_limit', {
    method: 'POST',
    redirect: 'error',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_action: 'guest', p_owner_id: id, p_ip_key: ip }),
  })
  assert.equal(response.status, 200)
  return response.json()
}
const results = await Promise.all(Array.from({ length: 20 }, attempt))
assert.equal(results.filter((seconds) => seconds === 0).length, 15)
assert.equal(results.filter((seconds) => seconds > 0 && seconds <= 60).length, 5)
console.log('OK concurrent requests: 15 accepted, 5 limited')
