import test from 'node:test'
import assert from 'node:assert/strict'
import { localLimiter } from '../src/lib/server/local-limit.ts'

test('共有編集の連投・対象別・全体制限と期限切れ', () => {
  let time = 0
  const allow = localLimiter(() => time)
  for (let i = 0; i < 6; i++) {
    assert(allow('guest', 1))
    assert(!allow('guest', 1))
    time += 1000
  }
  assert(!allow('guest', 1))
  assert(allow('guest', 2))
  assert(allow('settings', 1))
  for (let i = 0; i < 30; i++) assert(allow('guest'))
  assert(!allow('guest'))
  time += 60000
  assert(allow('guest'))
  assert(allow('guest', 1))
})
