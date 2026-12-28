import test from 'node:test'
import assert from 'node:assert/strict'
import { editFields, InvalidInput } from '../src/lib/edits.ts'

function fields(overrides = {}) {
  const form = new FormData()
  for (const [key, value] of Object.entries({
    title: '下書き',
    command: '',
    description: '',
    damage: '',
    ...overrides,
  }))
    form.set(key, value)
  return editFields(form)
}

test('空のコマンドは維持し、未入力ダメージとゼロを区別', () => {
  assert.deepEqual(fields().combo(), {
    p_title: '下書き',
    p_combo_text: '',
    p_description: null,
    p_damage: null,
  })
  assert.equal(fields({ damage: '0' }).combo().p_damage, 0)
})
test('ダメージ範囲とタイトルを検証', () => {
  for (const damage of ['-1', '1.5', '3e2', '2147483648'])
    assert.throws(() => fields({ damage }).combo(), InvalidInput)
  for (const title of ['　', '', 'a'.repeat(101)])
    assert.throws(() => fields({ title }).combo(), InvalidInput)
})
test('競合検査用の時刻のマイクロ秒を維持し、不正な日時とIDを拒否', () => {
  const version = '2026-12-28T13:15:10.123456+00:00'
  assert.equal(fields({ version }).version().p_updated_at, version)
  assert.throws(() => fields({ version: 'invalid' }).version(), InvalidInput)
  assert.throws(() => fields({ id: '-1' }).id('id'), InvalidInput)
})
