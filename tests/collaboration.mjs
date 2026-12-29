import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { login, url } from './session.mjs'

const browser = await chromium.launch()
const clients = []
async function user() {
  const c = await browser.newContext()
  const db = await login(c)
  clients.push(db)
  const { data: game } = await db.from('game_master').select('game_id').limit(1).single()
  const { data: uid, error } = await db.rpc('register_account', {
    p_game_id: game.game_id,
    p_user_name: crypto.randomUUID().slice(0, 24),
  })
  assert(!error && Number.isSafeInteger(uid))
  const p = await c.newPage()
  p.setDefaultTimeout(12000)
  p.on('dialog', (d) => d.accept())
  return { p, uid }
}
const button = (page, name) => page.getByRole('button', { name, exact: true })
const click = (page, name) => button(page, name).click()
try {
  const { p, uid } = await user()
  const { p: q, uid: other } = await user()
  const board = url + '/?id=' + uid
  await p.goto(board, { waitUntil: 'networkidle', timeout: 40000 })
  await q.goto(board, { waitUntil: 'networkidle' })
  assert.equal(await button(q, '項目を編集').count(), 0)
  await click(p, 'ショートカット')
  const m = p.locator('dialog.management')
  const field = (name) => m.locator('[name=' + name + ']')
  async function add(title, word) {
    await field('title').fill(title)
    await field('word').fill(word)
    await click(p, 'ショートカットを追加')
    await button(p, title + 'を変更').waitFor()
  }
  assert.deepEqual(await field('group').locator('option').allTextContents(), [
    '共通',
    '通常技',
    '特殊技',
    '必殺技',
    'スーパーアーツ',
  ])
  assert.deepEqual(await m.locator('h3').allTextContents(), ['共通'])
  await field('group').selectOption('通常技')
  await click(p, '＋ 新しいグループを追加')
  await m.getByText('ショートカットを保存すると、グループも同時に追加されます。').waitFor()
  await field('group').fill('未保存')
  await click(p, '既存のグループから選択')
  assert.equal(await field('group').inputValue(), '通常技')
  await click(p, '＋ 新しいグループを追加')
  await field('group').fill('練習')
  await add('始動', '[lp]')
  await field('group').selectOption('練習')
  await add('必殺技', '[hadou][hp]')
  await click(p, '必殺技を上へ')
  await m.locator('.manageRow').first().filter({ hasText: '必殺技' }).waitFor()
  await click(p, '始動を変更')
  await click(p, '＋ 新しいグループを追加')
  await field('group').fill('基本')
  await click(p, '変更を保存')
  await m.locator('h3').getByText('基本').waitFor()
  await click(p, '閉じる')
  await click(p, '編集権限')
  await field('editor').fill(String(other))
  await click(p, '編集権限を付与')
  await button(p, '取り消す').waitFor()
  await q.reload({ waitUntil: 'networkidle' })
  assert.equal(await button(q, 'ページ設定').count(), 0)
  assert.equal(await button(q, '編集権限').count(), 0)
  await click(q, 'コンボ')
  const dialog = q.locator('dialog.editor')
  await dialog.locator('[name=title]').fill('委任テスト')
  const input = dialog.locator('textarea[name=command]')
  await input.fill('aXXb')
  await input.evaluate((el) => el.setSelectionRange(1, 3))
  await click(q, '必殺技')
  assert.equal(await input.inputValue(), 'a[hadou][hp]b')
  await click(q, '保存')
  await q.locator('article h3').getByText('委任テスト').waitFor()
  console.log('OK shortcuts, grant, editor insert and save')
  await click(q, '委任テストを編集')
  await dialog.locator('[name=title]').fill('未保存')
  await click(p, '取り消す')
  await button(p, '取り消す').waitFor({ state: 'detached' })
  await click(q, '保存')
  await dialog.getByRole('alert').filter({ hasText: '編集権限' }).waitFor()
  await q.reload({ waitUntil: 'networkidle' })
  assert.equal(await button(q, '項目を編集').count(), 0)
  await click(p, '閉じる')
  await click(p, 'ショートカット')
  await m.locator('.manageRow').filter({ hasText: '必殺技' }).getByText('削除').click()
  await button(p, '必殺技を変更').waitFor({ state: 'detached' })
  await click(p, '閉じる')
  await click(p, '委任テストを編集')
  assert.equal(await p.locator('dialog.editor [name=command]').inputValue(), 'a[hadou][hp]b')
  console.log('OK revocation during edit, shortcut deletion preserves combo')
} finally {
  await Promise.allSettled(clients.map((db) => db.rpc('delete_account')))
  await browser.close()
}
