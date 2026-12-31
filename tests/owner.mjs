// ローカル専用。実際のAuthセッションをテスト用ブラウザへ設定する。Googleの同意操作は対象外。
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { login, url } from './session.mjs'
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
  const modal = p.locator('dialog.editor:not(.management)')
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
    const name = crypto.randomUUID().slice(0, 24)
    await p.locator('[name=user_name]').fill('　' + name + ' ')
    await click('登録してページを作成')
    await btn('ページ設定').waitFor({ timeout: 30000 })
    const board = p.url()
    await p.getByText('作成者　' + name).waitFor()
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
    assert.equal(await btn('項目を上へ').count(), 0)
    assert.equal(await btn('項目を削除').count(), 0)
    await add('子項目', '一括対象')
    await add('子項目', '削除対象の子')
    await pick('一括対象')
    await click('項目を削除')
    await modal.getByText('配下の項目：1件').waitFor()
    await save('キャンセル')
    await click('項目を削除')
    await save('すべて削除')
    await p.locator('button.pick').filter({ hasText: '一括対象' }).waitFor({ state: 'hidden' })
    await add('子項目', 'A')
    await p.locator('.where h2').filter({ hasText: 'A' }).waitFor()
    await click('項目を編集')
    await field('command').fill('[lp]')
    await save()
    await click('コンボ')
    await field('title').fill('combo1')
    await click('入力 p')
    await click('入力 k')
    assert.equal(await field('command').inputValue(), '[p][k]')
    for (const key of ['p', 'k']) {
      const image = modal.locator('.preview img[src$="/' + key + '.png"]')
      assert.equal(
        await image.evaluate(async (img) => {
          await img.decode()
          return img.naturalWidth
        }),
        96,
      )
    }
    await field('command').fill('')
    await click('入力 hp')
    await field('damage').fill('0')
    assert.equal(await modal.locator('.preview img').count(), 3)

    await save()
    await p.locator('article').first().waitFor()
    assert.equal(await p.locator('article .damage').count(), 1)
    assert.equal(await p.locator('article img').count(), 3)
    await add('コンボ', 'combo2')
    assert(await btn('combo1を上へ').isDisabled())
    assert(await btn('combo2を下へ').isDisabled())
    await click('combo2を上へ')
    await p.locator('article h3').first().filter({ hasText: 'combo2' }).waitFor()
    assert.equal(await p.locator('article h3').first().innerText(), 'combo2')
    console.log('node and combo create, preview, reorder OK')
    await pick('トップ')
    await add('子項目', 'B')
    await click('項目を上へ')
    await p.locator('button.pick').nth(1).filter({ hasText: 'B' }).waitFor()
    assert(await btn('項目を上へ').isDisabled())
    await pick('A')
    await click('項目を移動')
    const dest = await modal.locator('option').filter({ hasText: 'B' }).getAttribute('value')
    await field('target').selectOption(dest)
    await save('移動する')
    await p.locator('.crumb').getByText('B').waitFor()
    await click('combo2を移動')
    await field('target').selectOption(dest)
    await save('移動する')
    await p.locator('.where h2').filter({ hasText: 'B' }).waitFor()
    await click('combo2を削除')
    await save('キャンセル')
    await click('combo2を削除')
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
    await field('command').fill('')
    await click('入力 ppp')
    await click('入力 kkk')
    assert.equal(await field('command').inputValue(), '[ppp][kkk]')
    for (const key of ['ppp', 'kkk']) {
      const image = modal.locator('.preview img[src$="/' + key + '.png"]')
      assert.equal(
        await image.evaluate(async (img) => {
          await img.decode()
          return img.naturalWidth
        }),
        252,
      )
    }
    assert(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth))
    assert.equal(await modal.getByRole('button', { name: /移動|削除|上へ|下へ/ }).count(), 0)
    await save('キャンセル')
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await click('newを削除')
    await save('削除する')
    await click('項目を削除')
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
