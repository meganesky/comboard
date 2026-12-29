import test from 'node:test'
import assert from 'node:assert/strict'
import { encodeShortcuts, decodeShortcuts, previewShortcuts } from '../src/lib/shortcut-file.ts'

const item = { group_name: '必殺技', title: '波動拳', word: '([hadou][lp],{name})' }

test('表示順とテンプレートを保持し、内部IDや更新日時を出力しない', () => {
  const file = encodeShortcuts(1, [
    { ...item, shortcut_id: 10, updated_at: 'time' },
    { ...item, title: '弱' },
  ])
  assert.deepEqual(JSON.parse(file), {
    version: 1,
    game_id: 1,
    shortcuts: [item, { ...item, title: '弱' }],
  })
  assert.deepEqual(decodeShortcuts(file, 1), JSON.parse(file).shortcuts)
  assert.throws(() => decodeShortcuts(file, 2), /ゲーム/)
})

test('不正なファイルは全体を拒否する', () => {
  for (const bad of [
    { title: '　' },
    { group_name: 'a'.repeat(51) },
    { word: 42 },
    { word: '\0' },
    { word: '\ud800' },
    { word: 'あ'.repeat(4001) },
  ])
    assert.throws(() => decodeShortcuts(encodeShortcuts(1, [item, { ...item, ...bad }]), 1), /2件目/)
  for (const file of [
    '{',
    'null',
    '{}',
    encodeShortcuts(1, []),
    encodeShortcuts(1, Array(1001).fill(item)),
  ])
    assert.throws(() => decodeShortcuts(file, 1))
})

test('グループと名前の完全一致で判定し、同一内容は自動除外する', () => {
  const changed = { ...item, word: '[mp]' }
  const another = { ...item, group_name: '共通' }
  const renamed = { ...item, title: '強波動拳' }
  const result = previewShortcuts([changed, another, renamed, renamed], [item, another])
  assert.equal(result.identical, 2)
  assert.deepEqual(result.additions, [renamed])
  assert.deepEqual(result.conflicts, [{ item: changed, previous: item }])
  assert.deepEqual(
    [...result.groups],
    [
      ['必殺技', 3],
      ['共通', 1],
    ],
  )
})

test('既存とファイル内の同名候補が複数ならその名前だけ除外', () => {
  const existing = [item, { ...item, word: '[mp]' }]
  const ambiguous = [{ ...item, word: '[hp]' }, ...existing.map((i) => ({ ...i, title: '別名' }))]
  const unique = { ...item, group_name: '通常技' }
  const plan = previewShortcuts([...ambiguous, unique], existing)
  assert.deepEqual(plan.ambiguous, ambiguous)
  assert.deepEqual(plan.additions, [unique])
  assert.deepEqual(plan.conflicts, [])
})
