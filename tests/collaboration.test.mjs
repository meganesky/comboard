import test from 'node:test'
import assert from 'node:assert/strict'
import { shortcutGroups } from '../src/lib/board.ts'
import { contentEdit, sourceOf } from '../src/lib/content.ts'
import { readPost } from '../src/lib/shared-request.ts'
import { InvalidInput } from '../src/lib/edits.ts'

test('共通は空でも表示し、優先度降順・同値ID昇順でグループ内を並べる', () => {
  const items = [2, 3, 1].map((shortcut_id) => ({
    shortcut_id,
    priority: shortcut_id === 3 ? 2 : 0,
    group_name: '技',
  }))
  const groups = shortcutGroups(items)
  assert.deepEqual(groups.get('共通'), [])
  assert.deepEqual(
    groups.get('技').map((s) => s.shortcut_id),
    [3, 1, 2],
  )
})
const origin = 'https://127.0.0.1:3443'
const request = (body = '{}', from = origin, type = 'application/json') =>
  new Request(origin + '/api/guest/edit', {
    method: 'POST',
    headers: { origin: from, 'Content-Type': type },
    body,
  })
test('不正なOrigin、型、本文上限超過は拒否', async () => {
  for (const req of [
    request('{}', origin + '.invalid'),
    request('{}', '', 'text/plain'),
    request('[]'),
    request('{"x":false}'),
    request('{"x":"ああああ"}'),
    request('{'),
  ]) {
    await assert.rejects(readPost(req, origin, 16), InvalidInput)
  }
})
test('設定・委任・ショートカット・任意RPCをコンテンツ操作として実行させない', async () => {
  for (const action of [
    'grant',
    'settings',
    'create_shortcut',
    'guest_create_combo',
    'delete_account',
    'set_common_password',
  ]) {
    const f = await readPost(request(JSON.stringify({ action })), origin, 100)
    assert.throws(() => contentEdit(f), InvalidInput)
  }
})
test('移動時に移動先や指定された所有者を認可対象として採用しない', async () => {
  for (const action of ['moveNode', 'moveCombo']) {
    const f = await readPost(
      request(
        JSON.stringify({ action, version: '2026-12-27T00:00:00Z', id: '12', target: '34', owner: '56' }),
      ),
      origin,
      200,
    )
    const operation = contentEdit(f)
    assert.deepEqual(sourceOf(operation), action === 'moveNode' ? { node: 12 } : { combo: 12 })
    assert(!('owner' in operation.args))
  }
})
