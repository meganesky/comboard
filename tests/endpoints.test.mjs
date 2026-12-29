import test from 'node:test'
import assert from 'node:assert/strict'
import { endpoints } from '../src/lib/endpoints.ts'

const site = 'https://board.example.com'
const api = 'https://example.supabase.co'
test('開発時はクラウドの接続先を無視する', () => {
  assert.deepEqual(endpoints(false, site, api), {
    site: 'http://127.0.0.1:3000',
    api: 'http://127.0.0.1:54321',
  })
})
test('本番はサイトとSupabaseのHTTPSオリジンが揃った場合だけ使える', () => {
  assert.deepEqual(endpoints(true, site, api), { site, api })
  for (const invalid of [
    undefined,
    'http://127.0.0.1:3000',
    'https://127.0.0.1',
    site + '/path',
    'bad',
  ]) {
    assert.equal(endpoints(true, invalid, api), null)
  }
  for (const invalid of [
    undefined,
    api + '.example.org',
    api + '?key',
    site,
    'https://user@example.supabase.co',
  ]) {
    assert.equal(endpoints(true, site, invalid), null)
  }
})
