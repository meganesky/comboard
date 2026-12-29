import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { authorName, dictionary, expandShortcut, inherit, makeTree, pageId, parse } from '../src/lib/board.ts'
import { demo } from '../src/lib/demo.ts'

const tree = makeTree(demo.nodes, demo.combos)
const dict = dictionary(demo.entries)

test('祖先から順に連結し、区切りを空の要素に付けない', () => {
  assert.equal(inherit(tree.path(4), '[hp]'), '[9][hk] > [2][2][pp] > [hp]')
  assert.equal(inherit(tree.path(4), ''), '[9][hk] > [2][2][pp]')
  assert.equal(inherit(tree.path(1), ' '), '')
})
test('継承を切ったノード自身のコマンドは残す', () => {
  const cut = { inherit_command: false, common_combo_text: '[6]' }
  assert.equal(inherit([...tree.path(4), cut], '[lp]'), '[6] > [lp]')
  assert.equal(inherit(tree.path(13), '[lp]'), '[lp]')
})
test('移動後は移動先のパスを使う', () => {
  const moved = makeTree(
    demo.nodes.map((n) => (n.node_id === 4 ? { ...n, parent_id: 1 } : n)),
    demo.combos,
  )
  assert.equal(inherit(moved.path(4), ''), '[2][2][pp]')
})
test('優先度降順、同値はID昇順', () => {
  const changed = demo.combos
    .slice(0, 3)
    .reverse()
    .map((c) => ({ ...c, priority: c.combo_id === 3 ? 1 : 0 }))
  assert.deepEqual(
    makeTree(demo.nodes, changed)
      .items.get(4)
      .map((c) => c.combo_id),
    [3, 1, 2],
  )
})
test('循環と孤立を拒否', () => {
  for (const parent_id of [4, 999])
    assert.throws(() =>
      makeTree(
        demo.nodes.map((n) => (n.node_id === 2 ? { ...n, parent_id } : n)),
        [],
      ),
    )
})
test('同時押し、連続方向、自由記述、技名', () => {
  assert.deepEqual(parse('[2][2][lp+lk] >\nディレイ([hadou][hp],波動拳)', dict), [
    { keys: ['2'] },
    { keys: ['2'] },
    { keys: ['lp', 'lk'] },
    ' ',
    { separator: true },
    '\nディレイ',
    { name: '波動拳', inner: [{ keys: ['hadou'] }, { keys: ['hp'] }] },
  ])
})
test('技名付きコマンド内の自由記述を残し、既知のキーを画像化する', () => {
  assert.deepEqual(parse('([hadou][lp] or [mp] or [hp], 疾駆け)', dict), [
    {
      name: ' 疾駆け',
      inner: [{ keys: ['hadou'] }, { keys: ['lp'] }, ' or ', { keys: ['mp'] }, ' or ', { keys: ['hp'] }],
    },
  ])
  assert.deepEqual(parse('([hp] 長押し,技名)', dict), [
    { name: '技名', inner: [{ keys: ['hp'] }, ' 長押し'] },
  ])
  assert.deepEqual(parse('([2][mk] キャンセル [bad][p],技名)', dict), [
    { name: '技名', inner: [{ keys: ['2'] }, { keys: ['mk'] }, ' キャンセル [bad]', { keys: ['p'] }] },
  ])
})
test('未知・欠けた記法を保持', () => {
  for (const s of [
    '[unknown]',
    '[lp+bad]',
    '[',
    '[lp',
    '([bad],技名)',
    '([lp],技名',
    '[lp+]',
    '(少し待つ)',
  ])
    assert.deepEqual(parse(s, dict), [s])
})
test('ユーザー辞書で上書きし、画像なしでも表示文字を保持', () => {
  const entry = { ...dict.get('lp'), dest_image: null, dest_word: '弱パンチ' }
  assert.deepEqual(dictionary([...demo.entries, entry]).get('lp'), entry)
})
test('UIDは安全な正整数に限定', () => {
  assert.equal(pageId('123'), 123)
  for (const id of ['1e5', '-1', '0', '9007199254740992', ['1', '2']]) assert.equal(pageId(id), null)
})
test('同梱コマンド画像は全30件と区切りのPNG', () => {
  assert.equal(dict.size, 30)
  for (const src of [
    ...demo.entries.map((e) => e.dest_image),
    '/images/commands/common/separator.png',
  ]) {
    const file = readFileSync('public' + src)
    assert.equal(file.toString('ascii', 1, 4), 'PNG')
    assert.equal(file.readUInt32BE(20), 96)
  }
})

test('作成者名が未設定のときだけ公開UIDで補う', () => {
  assert.equal(authorName(null, 123), 'NoName123')
  assert.equal(authorName('プレイヤー', 123), 'プレイヤー')
  assert.equal(authorName(null, null), null)
})

test('ショートカットのボタン名を全箇所に一度だけ展開する', () => {
  assert.equal(expandShortcut('([hadou][lp],{name})', '弱波動拳'), '([hadou][lp],弱波動拳)')
  assert.equal(expandShortcut('{name}/{name}', '$&{name}'), '$&{name}/$&{name}')
  assert.equal(expandShortcut('[hp]', '強'), '[hp]')
})
