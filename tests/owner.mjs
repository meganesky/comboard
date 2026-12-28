// ローカル専用。実際のAuthセッションをテスト用ブラウザへ設定する。Googleの同意操作は対象外。
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createServerClient } from '@supabase/ssr'
const api = 'http://127.0.0.1:54321',
  url = 'http://127.0.0.1:3000'
const key = execFileSync('node_modules/.bin/supabase', ['status', '-o', 'env'], {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'ignore'],
}).match(/^PUBLISHABLE_KEY="([^"]+)"$/m)[1]
async function login(context) {
  const db = createServerClient(api, key, {
    cookies: {
      getAll: () => [],
      setAll: async (values) => {
        await context.addCookies(
          values.map(({ name, value }) => ({ name, value, url, httpOnly: true, sameSite: 'Lax' })),
        )
      },
    },
  })
  const { data, error } = await db.auth.signUp({
    email: crypto.randomUUID() + '@example.com',
    password: crypto.randomUUID(),
  })
  if (error || !data.session) throw Error('signup failed')
}
async function run() {
  const b = await chromium.launch()
  const c = await b.newContext()
  await c.route('**/*', (route) =>
    new URL(route.request().url()).origin === url ? route.continue() : route.abort(),
  )
  const p = await c.newPage()
  p.setDefaultTimeout(9000)
  const btn = (name, t = p) => t.getByRole('button', { name, exact: true })
  const field = (name, t = p) => t.locator('dialog[open] [name="' + name + '"]')
  const click = async (name) => btn(name).click()
  const modal = p.locator('dialog.editor')
  async function save(name = '保存') {
    await click(name)
    await modal.waitFor({ state: 'hidden' })
  }
  async function add(type, name) {
    await click(type)
    await field('title').fill(name)
    await save()
    await p.getByText(name, { exact: true }).first().waitFor()
  }
  const pick = (name) => p.locator('button.pick').filter({ hasText: name }).click()
  try {
    await p.goto(url + '/account', { waitUntil: 'networkidle', timeout: 40000 })
    assert.equal(new URL(p.url()).origin, url)
    await btn('Googleでログイン').waitFor()
    console.log('anonymous login OK')
    await login(c)
    await p.reload({ waitUntil: 'networkidle' })
    await click('登録してページを作成')
    await btn('ページ設定').waitFor({ timeout: 30000 })
    const board = p.url()
    assert(board.includes('?id='))
    await click('ページ設定')
    await field('title').fill('検証用のページ')
    await field('description').fill('**TEST** [link](javascript:alert(1)) <script>test()</script>')
    await save()
    await p.locator('h1').getByText('検証用のページ').waitFor()
    assert.equal(await p.locator('.description a,.description script').count(), 0)
    console.log('registration settings OK')
    const stranger = await b.newPage()
    await stranger.goto(board, { waitUntil: 'networkidle' })
    assert.equal(await btn('ページ設定', stranger).count(), 0)
    assert.equal(await btn('項目を編集', stranger).count(), 0)
    await stranger.close()
    await add('子項目', 'A')
    await p.locator('.where h2').filter({ hasText: 'A' }).waitFor()
    await click('項目を編集')
    await field('command').fill('[lp]')
    await save()
    await click('コンボ')
    await field('title').fill('combo1')
    await click('入力 hp')
    await field('damage').fill('0')
    assert.equal(await modal.locator('.preview img').count(), 3)

    await save()
    await p.locator('article').first().waitFor()
    assert.equal(await p.locator('article .damage').count(), 1)
    assert.equal(await p.locator('article img').count(), 3)
    await add('コンボ', 'combo2')
    await click('combo2を編集')
    await save('上へ')
    await p.locator('article h3').first().filter({ hasText: 'combo2' }).waitFor()
    assert.equal(await p.locator('article h3').first().innerText(), 'combo2')
    console.log('node and combo create, preview, reorder OK')
    await pick('トップ')
    await add('子項目', 'B')
    await click('項目を編集')
    await save('上へ')
    await pick('A')
    await click('項目を編集')
    await click('移動')
    const dest = await modal.locator('option').filter({ hasText: 'B' }).getAttribute('value')
    await field('target').selectOption(dest)
    await save('移動する')
    await p.locator('.crumb').getByText('B').waitFor()
    await click('combo2を編集')
    await click('移動')
    await field('target').selectOption(dest)
    await save('移動する')
    await p.locator('.where h2').filter({ hasText: 'B' }).waitFor()
    await click('combo2を編集')
    await click('削除')
    await save('削除する')
    console.log('move and delete OK')
    await pick('A')
    const q = await c.newPage()
    await q.goto(board, { waitUntil: 'networkidle' })
    await btn('combo1を編集', q).click()
    await field('title', q).fill('stale')
    await click('combo1を編集')
    await field('title').fill('new')
    await save()
    await btn('保存', q).click()
    await q.locator('[role=alert]').filter({ hasText: '他の編集' }).waitFor({ timeout: 7000 })
    assert.equal(await field('title', q).inputValue(), 'stale')
    await q.close()
    console.log('conflict OK')
    await p.setViewportSize({ width: 375, height: 800 })
    await click('newを編集')
    assert(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth))
    await click('削除')
    await save('削除する')
    await click('項目を編集')
    await click('削除')
    await save('削除する')
    await p.goto(url + '/account', { waitUntil: 'networkidle' })
    await p.locator('summary').click()
    await p.locator('input[name=confirm]').fill('削除')
    await click('アカウントを削除')
    await p.getByText(/停止中/).waitFor()
    await click('ログアウト')
    await p.getByRole('link', { name: 'ログイン' }).waitFor()
    console.log('mobile, disable, logout OK')
  } catch (e) {
    console.error(
      '操作テスト失敗',
      e.name,
      e.stack
        ?.split('\n')
        .find((line) => line.includes('tests/owner.mjs'))
        ?.trim(),
    )
    process.exitCode = 1
  } finally {
    await b.close()
  }
}
await run()
