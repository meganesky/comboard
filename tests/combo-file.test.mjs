import test from 'node:test'
import assert from 'node:assert/strict'
import { makeTree } from '../src/lib/board.ts'
import { demo } from '../src/lib/demo.ts'
import { comboPrompt, exportCombos, readCombos, maxBytes } from '../src/lib/combo-file.ts'
import { planCombos } from '../src/lib/combo-import.ts'

const tree = makeTree(demo.nodes, demo.combos)
const data = (node) => JSON.stringify({ version: 1, game: 'sf6', nodes: [{ title: '元', ...node }] })
const combo = { title: '同名', command: '[p]' }
const read = (s) => readCombos(s, demo.game)
test('出力は直下・全階層・単体の表示順と継承、個人情報を含めない', () => {
  const one = JSON.parse(exportCombos(tree, 4, demo.game, false, true))
  assert.equal(one.nodes[0].base, '[9][hk] > [2][2][pp]')
  assert.equal(one.nodes[0].inherit, false)
  assert.deepEqual(
    one.nodes[0].combos.map((c) => c.title),
    tree.items.get(4).map((c) => c.title),
  )
  assert.equal(JSON.parse(exportCombos(tree, 4, demo.game, false, false)).nodes[0].base, '[2][2][pp]')
  assert.deepEqual(JSON.parse(exportCombos(tree, 3, demo.game, false, true)).nodes[0].children, [])
  const full = exportCombos(tree, 3, demo.game, true, true)
  assert.deepEqual(
    JSON.parse(full).nodes[0].children.map((c) => c.title),
    tree.children.get(3).map((n) => n.title),
  )
  assert.doesNotMatch(full, /node_id|combo_id|user_name|updated_at|comment|owner|author/)
  const single = JSON.parse(exportCombos(tree, 4, demo.game, false, true, tree.items.get(4)[0]))
  assert.equal(single.nodes[0].combos.length, 1)
  assert.equal(single.nodes[0].base, '')
  assert.match(single.nodes[0].combos[0].command, /^\[9\]\[hk\] > \[2\]\[2\]\[pp\] > /)
  assert.match(comboPrompt(demo), /\[ppp\] PPP/)
})
test('ベース結合、子の継承切断、同一ファイル内の完全一致だけ除外', () => {
  const p = planCombos(
    demo,
    3,
    data({
      base: '[mp]',
      combos: [combo, combo, { ...combo, damage: 0 }, { ...combo, description: '別' }],
      children: [
        { title: '新規', base: '[bad]', combos: [combo] },
        { title: '切断', inherit: false, base: '[mk]' },
      ],
    }),
  )
  assert.deepEqual(p.errors, [])
  assert.equal(p.preview.duplicates, 1)
  assert.equal(p.preview.added, 4)
  assert.equal(p.targets[0].combos[0].command, '[mp] > [p]')
  assert.equal(p.preview.sections[1].prefix, '[9][hk] > [mp] > [bad]')
  assert.equal(p.preview.sections[2].prefix, '[mk]')
  assert.match(p.preview.warnings.join(), /未登録/)
})
test('既存の同名項目は既存設定優先、候補が複数なら配下ごと除外', () => {
  const input = data({
    children: [
      { title: '爆弾あり', base: '[mp]', combos: [combo], children: [{ title: '孫', combos: [combo] }] },
      { title: '別', combos: [combo] },
    ],
  })
  const p = planCombos(demo, 3, input)
  assert.equal(p.preview.merged, 1)
  assert.equal(p.preview.sections[1].prefix, '[9][hk] > [2][2][pp]')
  assert.match(p.preview.warnings.join(), /優先/)
  const ambiguous = planCombos(
    { ...demo, nodes: [...demo.nodes, { ...demo.nodes[3], node_id: 999 }] },
    3,
    input,
  )
  assert.equal(ambiguous.preview.skipped, 1)
  assert.equal(ambiguous.preview.added, 1)
  assert.match(ambiguous.preview.warnings.join(), /複数/)
})
test('ゲーム・形式・サイズ・深さ・件数と結合後の文字数を検証', () => {
  assert.ok(read('{').errors.length)
  assert.ok(read(data({}).replace('sf6', 'other')).errors.length)
  assert.ok(read(' '.repeat(maxBytes + 1)).errors.length)
  assert.ok(
    read(
      data({
        combos: [
          { title: '', command: '\0' },
          { title: 'x', damage: -1 },
        ],
      }),
    ).errors.length >= 3,
  )
  assert.equal(read(data({ combos: Array(500).fill(combo) })).errors.length, 0)
  assert.match(read(data({ combos: Array(501).fill(combo) })).errors.join(), /500/)
  assert.match(read(data({ children: Array(100).fill({ title: 'x' }) })).errors.join(), /100/)
  let node = { title: '深さ' }
  for (let i = 0; i < 9; i++) node = { title: '子', children: [node] }
  assert.equal(read(data(node)).errors.length, 0)
  assert.match(read(data({ children: [node] })).errors.join(), /10階層/)
  assert.match(
    planCombos(demo, 3, data({ base: 'x'.repeat(4000), combos: [combo] })).errors.join(),
    /4000/,
  )
})
