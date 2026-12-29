import test from 'node:test'
import assert from 'node:assert/strict'
import { ipKey, limitResponse } from '../src/lib/server/rate-limit.ts'

test('転送ヘッダーはVercel直結時のみ使用し、IP不明時には拒否する', () => {
  const secret = crypto.randomUUID()
  const headers = new Headers({ 'x-forwarded-for': '192.0.2.1' })
  assert.throws(() => ipKey(headers, false, secret))
  const local = ipKey(headers, true, secret)
  headers.set('x-vercel-forwarded-for', '2001:db8::1')
  const key = ipKey(headers, false, secret)
  assert(key.length === 64 && !key.includes(':'))
  assert(local === ipKey(headers, true, secret))
  headers.set('x-vercel-forwarded-for', '2001:db8:0:0:0:0:0:1')
  assert(key === ipKey(headers, false, secret))
  assert(key !== ipKey(headers, false, crypto.randomUUID()))
  headers.set('x-vercel-forwarded-for', '192.0.2.1, 192.0.2.2')
  assert.throws(() => ipKey(headers, false, secret))
})

test('DBの明示的な許可のみ通し、制限時に残り秒数を通知する', async () => {
  assert.equal(limitResponse(0, false), null)
  for (const invalid of [null, -1, NaN, undefined]) assert.throws(() => limitResponse(invalid, false))
  assert.throws(() => limitResponse(0, true))
  const response = limitResponse(23, false)
  assert.equal(response.status, 429)
  assert.equal(response.headers.get('Retry-After'), '23')
  assert.match((await response.json()).error, /23秒/)
})
