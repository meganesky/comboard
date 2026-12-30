import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { login } from './session.mjs'
const origin = 'https://127.0.0.1:3443'
const browser = await chromium.launch()
const context = () => browser.newContext({ ignoreHTTPSErrors: true })
const owner = await context()
const guest = await context()
const db = await login(owner)
const delay = () => new Promise((resolve) => setTimeout(resolve, 1100))
let step = 'registration'
try {
  const { data: game } = await db.from('game_master').select('game_id').limit(1).single()
  const { data: uid } = await db.rpc('register_account', {
    p_game_id: game.game_id,
    p_user_name: crypto.randomUUID().slice(0, 24),
  })
  assert(Number.isSafeInteger(uid))
  const { data: root } = await db.from('tree_nodes').select('node_id').eq('owner_id', uid).single()
  const page = await owner.newPage()
  page.setDefaultTimeout(15000)
  await page.goto(origin + '/?id=' + uid, { waitUntil: 'networkidle', timeout: 50000 })
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  step = 'permissions'
  await click('編集権限')
  const secret = crypto.randomUUID().repeat(3)
  const changed = secret + '変'
  async function settings(value, expected = 200) {
    const input = page.locator('dialog[open] input[type=password]')
    if (value) await input.fill(value)
    else page.once('dialog', (d) => d.accept())
    const response = page.waitForResponse((r) => r.url().endsWith('/api/account/common-password'))
    await click(value ? '設定・変更' : '無効にする')
    const status = (await response).status()
    if (status !== expected) throw Error(String(status))
    assert(!(await input.inputValue()))
  }
  async function edit(password, expected) {
    const response = await guest.request.post(origin + '/api/guest/edit', {
      headers: { Origin: origin },
      maxRedirects: 0,
      data: {
        password,
        owner: String(uid),
        action: 'createNode',
        target: String(root.node_id),
        title: '共有テスト',
      },
    })
    assert.equal(response.status(), expected)
    assert(!(await response.text()).includes(password))
  }
  step = 'set'
  await settings(secret)
  step = 'wrong'
  await edit(changed, 403)
  await delay()
  const sibling = await db.rpc('create_tree_node', { p_parent_id: root.node_id, p_title: '先頭' })
  assert(!sibling.error)
  step = 'valid'
  const visitor = await guest.newPage()
  await visitor.goto(page.url(), { waitUntil: 'networkidle' })
  await visitor.getByRole('button', { name: '子項目', exact: true }).click()
  const dialog = visitor.locator('dialog[open]')
  await dialog.locator('[name=title]').fill('共有テスト')
  const field = dialog.locator('input[type=password]')
  assert(await field.evaluate((input) => input.required && !input.value))
  await field.fill(secret)
  const saved = visitor.waitForResponse((r) => r.url().endsWith('/api/guest/edit'))
  await dialog.getByRole('button', { name: '保存', exact: true }).click()
  assert.equal((await saved).status(), 200)
  await dialog.waitFor({ state: 'hidden' })
  step = 'guest reorder'
  await visitor.getByRole('button', { name: '項目を上へ' }).click()
  assert(await field.evaluate((input) => input.required && !input.value))
  await delay()
  await field.fill(secret)
  const ordered = visitor.waitForResponse((r) => r.url().endsWith('/api/guest/edit'))
  await dialog.getByRole('button', { name: '並び替える' }).click()
  assert.equal((await ordered).status(), 200)
  await dialog.waitFor({ state: 'hidden' })
  await visitor.locator('button.pick').nth(1).filter({ hasText: '共有テスト' }).waitFor()
  step = 'change'
  await page.reload({ waitUntil: 'networkidle' })
  await click('編集権限')
  await settings(changed)
  await delay()
  step = 'old'
  await edit(secret, 403)
  await delay()
  step = 'new'
  await edit(changed, 200)
  step = 'settings limit'
  for (let i = 0; i < 3; i++) await settings(changed)
  await settings(changed, 429)
  step = 'disable'
  await settings(null)
  await delay()
  step = 'disabled'
  await edit(changed, 403)
  console.log('OK settings, guest edit and reorder, rate limit, rotation, disable')
} catch (e) {
  console.error(
    'Failed:',
    step,
    e instanceof assert.AssertionError && typeof e.actual === 'number'
      ? e.actual
      : /^\d{3}$/.test(e.message)
        ? e.message
        : '',
  )
  process.exitCode = 1
} finally {
  await db.rpc('delete_account')
  await browser.close()
}
