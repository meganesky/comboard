import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { login, url } from './session.mjs'

const browser = await chromium.launch()
const users = []
async function create() {
  const context = await browser.newContext({
    viewport: { width: 375, height: 812 },
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  const db = await login(context)
  users.push(db)
  const { data: game } = await db
    .from('game_master')
    .select('game_id')
    .eq('game_name', 'ストリートファイター6')
    .single()
  const { data: uid, error } = await db.rpc('register_account', {
    p_game_id: game.game_id,
    p_user_name: crypto.randomUUID().slice(0, 24),
  })
  assert(!error && uid)
  return { db, uid, p: await context.newPage() }
}
const button = (p, name) => p.getByRole('button', { name, exact: true })
const click = (p, name) => button(p, name).click()
async function download(p) {
  const wait = p.waitForEvent('download')
  await click(p, 'JSONを保存')
  return JSON.parse(await readFile(await (await wait).path(), 'utf8'))
}
try {
  const { db, uid, p } = await create()
  const { uid: other, p: q } = await create()
  const page = url + '/?id=' + uid
  const { data: root } = await db
    .from('tree_nodes')
    .select('node_id,updated_at')
    .eq('owner_id', uid)
    .single()
  const update = await db.rpc('update_tree_node', {
    p_node_id: root.node_id,
    p_title: '開始',
    p_common_combo_text: '[2]',
    p_inherit_command: false,
    p_updated_at: root.updated_at,
  })
  assert(!update.error)
  p.setDefaultTimeout(12000)
  await p.goto(page, { waitUntil: 'networkidle', timeout: 45000 })
  await click(p, 'コンボをインポート')
  const d = p.locator('dialog.comboTransfer')
  const field = d.locator('textarea').last()
  await click(p, 'AI向けプロンプトをコピー')
  const importPrompt = await p.evaluate(() => navigator.clipboard.readText())
  assert.match(importPrompt, /\[hadou\]/)
  await field.fill('{')
  await click(p, 'プレビュー')
  await d.getByRole('alert').filter({ hasText: 'JSON' }).waitFor()
  const item = { title: '技A', command: '[dragon]', damage: 0 }
  const file = {
    version: 1,
    game: 'sf6',
    nodes: [
      {
        title: '元',
        base: '[9][hk]',
        combos: [item, item],
        children: [{ title: '下位', combos: [{ title: '技B', command: '[p]' }] }],
      },
    ],
  }
  await field.fill(JSON.stringify(file))
  await click(p, 'プレビュー')
  await d.getByText(/未登録/).waitFor()
  assert(await d.evaluate((el) => el.scrollWidth <= el.clientWidth))
  assert.equal(await d.locator('details').first().locator('.commands').first().locator('img').count(), 5)
  await click(p, '修正に戻る')
  assert.deepEqual(JSON.parse(await field.inputValue()), file)
  await click(p, 'プレビュー')
  await click(p, 'キャンセル')
  assert.equal(
    (await db.from('combo_data').select('combo_id').eq('node_id', root.node_id)).data.length,
    0,
  )
  await click(p, 'コンボをインポート')
  await d.locator('input[type=file]').setInputFiles({
    name: 'combo.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(file)),
  })
  await click(p, 'プレビュー')
  await click(p, 'そのまま登録')
  await click(p, '完了')
  await click(p, '技Aをエクスポート')
  const single = await download(p)
  assert.equal(single.nodes[0].combos[0].command, '[2] > [9][hk] > [dragon]')
  console.log('OK prompt, cancel, file, inheritance and single export')
  const anon = await browser.newPage({
    viewport: { width: 375, height: 812 },
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  await anon.goto(page, { waitUntil: 'networkidle' })
  assert.equal(await button(anon, 'コンボをインポート').count(), 0)
  await click(anon, 'コマンド表')
  const guide = anon.getByRole('dialog', { name: 'コマンド表' })
  assert.deepEqual((await guide.locator('.legend code').allTextContents()).slice(-2), ['>', '[lp+lk]'])
  await click(anon, 'AI向け出力仕様')
  await guide.locator('summary').filter({ hasText: '記入例' }).click()
  assert.equal(JSON.parse(await guide.locator('details[open] pre').innerText()).game, 'sf6')
  assert(await guide.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await click(anon, 'AI向けプロンプトをコピー')
  await button(anon, 'コピーしました').waitFor()
  assert.equal(await anon.evaluate(() => navigator.clipboard.readText()), importPrompt)
  await click(anon, '閉じる')
  console.log('OK anonymous mobile guide, input examples and shared prompt')
  await click(anon, '項目をエクスポート')
  assert.equal((await download(anon)).nodes[0].children.length, 0)
  await click(anon, '項目をエクスポート')
  await anon.getByLabel(/配下すべて/).check()
  const full = await download(anon)
  assert.equal(full.nodes[0].children[0].base, '[9][hk]')
  assert.equal(full.nodes[0].children[0].combos[0].title, '技B')
  await db.rpc('grant_editor', { p_editor_id: other })
  await q.goto(page, { waitUntil: 'networkidle' })
  await click(q, 'コンボをインポート')
  const dialog = q.locator('.comboTransfer')
  await dialog.locator('textarea').fill(JSON.stringify(file))
  await click(q, 'プレビュー')
  await dialog.getByText(/完全一致でスキップ 3件/).waitFor()
  assert(await button(q, '登録する').isDisabled())
  await click(q, '修正に戻る')
  file.nodes[0].combos.push({ title: '委任追加', command: '[hp]' })
  await dialog.locator('textarea').fill(JSON.stringify(file))
  await click(q, 'プレビュー')
  await button(q, '登録する').waitFor()
  await db.rpc('create_tree_node', { p_parent_id: root.node_id, p_title: '競合' })
  await click(q, '登録する')
  await dialog.getByRole('alert').filter({ hasText: '変更' }).waitFor()
  await click(q, '修正に戻る')
  await click(q, 'プレビュー')
  await click(q, '登録する')
  await click(q, '完了')
  await q.locator('article h3').filter({ hasText: '委任追加' }).waitFor()
  console.log('OK public export, merge, duplicate skip, stale preview and delegation')
  const many = Array.from({ length: 500 }, (_, i) => ({ title: 'test-' + i, command: '[p]' }))
  const batch = JSON.stringify({
    version: 1,
    game: 'sf6',
    nodes: [{ title: 'test', children: [{ title: 'batch', combos: many }] }],
  }).padEnd(800 * 1024)
  await click(q, 'コンボをインポート')
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'limit.json',
    mimeType: 'application/json',
    buffer: Buffer.from(batch),
  })
  await click(q, 'プレビュー')
  await dialog.getByText(/コンボの追加 500件/).waitFor()
  await dialog.locator('summary').filter({ hasText: 'batch' }).click()
  await click(q, '次へ')
  await dialog.getByText('追加　test-10', { exact: true }).waitFor()
  await click(q, '登録する')
  await click(q, '完了')
  const { data: child } = await db
    .from('tree_nodes')
    .select('node_id')
    .eq('parent_id', root.node_id)
    .eq('title', 'batch')
    .single()
  const { data: rows } = await db
    .from('combo_data')
    .select('title')
    .eq('node_id', child.node_id)
    .order('priority', { ascending: false })
  assert.deepEqual(
    rows.map((r) => r.title),
    many.map((c) => c.title),
  )
  console.log('OK 800 KiB, 500 combos, preview paging and saved order')
} finally {
  await Promise.allSettled(users.map((db) => db.rpc('delete_account')))
  await browser.close()
}
