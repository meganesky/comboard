// 新しいダミー所有者を1件作成。ローカルコンテナ内で完結する。
import { execFileSync } from 'node:child_process'
import { demo } from '../../src/lib/demo.ts'
import assert from 'node:assert/strict'

const sql = [
  'begin;',
  'insert into auth.users(id) values(gen_random_uuid()) returning id as actor \\gset',
  'set local role authenticated;',
  "set local request.jwt.claim.sub = :'actor';",
  "select public.register_account((select game_id from public.game_master where game_name='ストリートファイター6'),left(gen_random_uuid()::text,24)) as uid \\gset",
  'select node_id as n1 from public.tree_nodes where owner_id=:uid and parent_id is null \\gset',
]
function literal(value) {
  if (value === null) return 'null'
  if (typeof value !== 'string') return String(value)
  return "'" + value.replaceAll("'", "''") + "'"
}
const { page_title, page_desc, header_str } = demo.account
sql.push(
  'select public.update_page_settings(' +
    [page_title, page_desc, header_str].map(literal).join(',') +
    ',updated_at) from public.user_accounts where uid=:uid;',
)
for (const n of demo.nodes) {
  if (!n.parent_id) continue
  sql.push(
    'select public.create_tree_node(:n' +
      n.parent_id +
      ',' +
      literal(n.title) +
      ') as n' +
      n.node_id +
      ' \\gset',
  )
  sql.push(
    'select public.update_tree_node(node_id,title,' +
      literal(n.common_combo_text) +
      ',' +
      n.inherit_command +
      ',updated_at) from public.tree_nodes where node_id=:n' +
      n.node_id +
      ';',
  )
}
for (const c of demo.combos) {
  sql.push(
    'select public.create_combo(:n' +
      c.node_id +
      ',' +
      [c.title, c.combo_text, c.damage, c.description].map(literal).join(',') +
      ');',
  )
}
sql.push('commit;', 'select :uid;')
const output = execFileSync(
  'docker',
  [
    'exec',
    '-i',
    'supabase_db_combo-memo',
    'psql',
    '-XqAt',
    '-U',
    'postgres',
    '-d',
    'postgres',
    '-v',
    'ON_ERROR_STOP=1',
  ],
  { encoding: 'utf8', input: sql.join('\n') + '\n' },
)
const uid = output.trim().split('\n').at(-1)
assert.match(uid, /^\d+$/)
console.log('http://localhost:3000/?id=' + uid)
