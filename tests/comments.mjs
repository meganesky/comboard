import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { login, url } from './session.mjs'

const browser = await chromium.launch()
const clients = []
async function user() {
  const context = await browser.newContext()
  const db = await login(context)
  const { data: game } = await db.from('game_master').select('game_id').limit(1).single()
  const { data: uid, error } = await db.rpc('register_account', {
    p_game_id: game.game_id,
    p_user_name: crypto.randomUUID().slice(0, 20),
  })
  assert(!error && Number.isSafeInteger(uid))
  clients.push(db)
  return { context, db, uid }
}
const button = (p, name) => p.getByRole('button', { name, exact: true })
const section = (p) => p.locator('article .comments').first()
const show = async (p) => {
  await button(section(p), 'コメント').click()
  await section(p).locator('[aria-busy=false]').waitFor()
}
try {
  const owner = await user()
  const author = await user()
  const { data: root } = await owner.db
    .from('tree_nodes')
    .select('node_id')
    .eq('owner_id', owner.uid)
    .single()
  for (const title of ['テストA', 'テストB']) {
    const { error } = await owner.db.rpc('create_combo', {
      p_title: title,
      p_combo_text: '[lp]',
      p_node_id: root.node_id,
      p_description: null,
      p_damage: null,
    })
    assert(!error)
  }
  async function visit(context) {
    const p = await context.newPage()
    p.setDefaultTimeout(15000)
    p.on('dialog', (d) => d.accept())
    await p.goto(url + '/?id=' + owner.uid, { waitUntil: 'networkidle', timeout: 45000 })
    await show(p)
    return p
  }
  const p = await visit(author.context)
  const box = section(p)
  const input = box.locator('textarea')
  const submit = button(box, '投稿')
  await box.getByText('まだコメントはありません。').waitFor()
  await input.fill('　 ')
  assert(await submit.isDisabled())
  await input.fill('あ'.repeat(501))
  assert(await submit.isDisabled())
  const text = '<img src=x onerror=alert(1)>\nhttps://example.org [lp]'
  for (const value of [text, '最新']) {
    await input.fill(value)
    await submit.click()
    await box.locator('.commentBody').first().waitFor()
    await box.locator('[aria-busy=false]').waitFor()
    assert.equal(await box.locator('.commentBody').first().textContent(), value)
  }
  assert(
    await box
      .locator('li p')
      .first()
      .evaluate((line) => {
        const time = line.querySelector('time')
        const body = line.querySelector('.commentBody')
        return (
          body.previousSibling.textContent === ' ' &&
          body.getBoundingClientRect().left > time.getBoundingClientRect().right &&
          body.getBoundingClientRect().top < time.getBoundingClientRect().bottom
        )
      }),
  )
  assert.equal(await box.locator('li a,li img').count(), 0)
  await p.reload({ waitUntil: 'networkidle' })
  await show(p)
  assert.equal(await box.locator('li').count(), 2)
  await button(box, '削除').first().click()
  await button(box, 'コメント（1件）').waitFor()
  const q = await visit(await browser.newContext({ viewport: { width: 375, height: 812 } }))
  assert.equal(await section(q).locator('.commentBody').textContent(), text)
  assert.equal(await section(q).locator('textarea').count(), 0)
  assert.equal(await button(section(q), '削除').count(), 0)
  assert(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const other = q.locator('article .comments').last()
  await button(other, 'コメント').click()
  await other.getByText('まだコメントはありません。').waitFor()
  const r = await visit(owner.context)
  await r.setViewportSize({ width: 375, height: 812 })
  const byline = section(r).locator('.commentByline')
  assert.match(await byline.locator('time').textContent(), /^ \(.+\)$/)
  assert(
    await byline.evaluate((line) => {
      const name = line.querySelector('strong')
      const time = line.querySelector('time')
      const original = name.textContent
      name.textContent = '名'.repeat(30)
      const ok =
        name.offsetWidth < name.scrollWidth &&
        name.getBoundingClientRect().bottom >= time.getBoundingClientRect().top &&
        line.scrollWidth <= line.clientWidth &&
        document.documentElement.scrollWidth <= innerWidth
      name.textContent = original
      return ok
    }),
  )
  await button(section(r), '削除').click()
  await section(r).getByText('まだコメントはありません。').waitFor()
  await button(section(q), '更新').click()
  await section(q).getByText('まだコメントはありません。').waitFor()
  console.log(
    'OK comments: create, order, plain text, reload, author and owner delete, anonymous mobile, refresh',
  )
} finally {
  await Promise.allSettled(clients.map((db) => db.rpc('delete_account')))
  await browser.close()
}
