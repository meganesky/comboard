import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

const env = Object.fromEntries(execFileSync('node_modules/.bin/supabase',
  ['status', '-o', 'env'], { encoding: 'utf8', stdio: ['ignore','pipe','ignore'] })
  .split('\n').flatMap(line => {
    const m = line.match(/^(API_URL|ANON_KEY)="([^"]+)"$/)
    return m ? [[m[1], m[2]]] : []
  }))
const url = 'http://127.0.0.1:54321'
assert.equal(env.API_URL, url)
const anon = env.ANON_KEY
assert.ok(anon)

async function request(token, path, data, method = data ? 'POST' : 'GET') {
  const response = await fetch(url + path, {
    method, redirect: 'error',
    headers: { apikey: anon, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  })
  const text = await response.text()
  const body = text ? JSON.parse(text) : null
  if (!response.ok) {
    const message = /^[A-Z_]+$/.test(body?.message) ? body.message : body?.code
    throw new Error(String(message || response.status))
  }
  return body
}
const read = (user, query) => request(user, '/rest/v1/' + query)
const rpc = (user, name, args = {}) => request(user, '/rest/v1/rpc/' + name, args)
const deny = (promise, message = '42501') => assert.rejects(promise, { message })
async function signup() {
  const result = await request(anon, '/auth/v1/signup', {
    email: randomUUID() + '@example.com', password: randomUUID()
  })
  assert.ok(result.access_token)
  return result.access_token
}
const [a,b,c,d] = await Promise.all(Array.from({length:4}, signup))
const game = (await read(anon,'game_master?select=game_id'))[0].game_id
const register = user => rpc(user,'register_account',{p_game_id:game,p_user_name:crypto.randomUUID().slice(0,24)})
const remove = user => rpc(user,'delete_account')
const root = async uid => (await read(anon,'tree_nodes?select=node_id&parent_id=is.null&owner_id=eq.'+uid))[0].node_id
const create = (user,id) => rpc(user,'create_tree_node',{p_parent_id:id,p_title:'test'})
const node = async id => (await read(anon,'tree_nodes?select=node_id,title,updated_at,priority&node_id=eq.'+id))[0]
const drop = (id,time) => rpc(a,'delete_tree_node',{p_node_id:id,p_updated_at:time})
const grant = (user,id) => rpc(user,'grant_editor',{p_editor_id:id})
const revoke = id => rpc(a,'revoke_editor',{p_editor_id:id})
const combo = (id) => rpc(a,'create_combo',{p_node_id:id,p_title:'combo',p_combo_text:'',p_damage:null,p_description:null})
const race = async (jobs, error) => {
  const results = await Promise.allSettled(jobs)
  assert.equal(results.filter(x => x.status === 'fulfilled').length,1)
  assert.ok(error.includes(results.find(x => x.status === 'rejected').reason.message))
}

try {
  await deny(register(anon))
  assert.equal((await rpc(d,'get_account_status'))[0].status,'unregistered')
  await deny(rpc(d,'register_account',{p_game_id:-1,p_user_name:'test'}),'INVALID_INPUT')
  await deny(remove(d),'ACCOUNT_NOT_REGISTERED')
  const [owner,again,editor,third] = await Promise.all([register(a),register(a),register(b),register(c)])
  assert.equal(owner,again)
  const r = await root(owner)
  const rb = await root(editor)
  await deny(create(b,r),'FORBIDDEN')
  await deny(create(c,r),'FORBIDDEN')
  await deny(create(d,r),'ACCOUNT_NOT_REGISTERED')
  await deny(grant(a,owner),'INVALID_INPUT')
  await grant(a,editor)
  await grant(a,editor)
  await grant(b,owner)
  await Promise.all([create(b,r),create(a,rb)])
  assert.equal((await read(c,'user_permissions')).length,0)
  assert.equal((await read(b,'user_permissions')).length,2)
  await deny(read(anon,'user_permissions'))
  const page = async () => (await read(anon,'user_accounts?select=uid,updated_at&uid=eq.'+owner))[0]
  const stamp = (await page()).updated_at
  const settings = time => rpc(a,'update_page_settings',{p_page_title:'test',p_page_desc:'',p_header_str:'',p_updated_at:time})
  const saved = await settings(stamp)
  assert.equal(await settings(saved),saved)
  await deny(settings(stamp),'CONFLICT')
  await deny(settings(null),'CONFLICT')
  console.log('OK registration, delegation, settings')

  const shortcut = await rpc(a,'create_shortcut',{p_title:'x',p_word:'x',p_group_name:'共通'})
  await deny(rpc(b,'delete_shortcut',{p_shortcut_id:shortcut,p_updated_at:null}),'NOT_FOUND')
  const [x,y] = await Promise.all([create(a,r),create(b,r)])
  const nx = await node(x), ny = await node(y)
  assert.equal(Math.abs(nx.priority-ny.priority),1)
  const edit = (user,title,time) => rpc(user,'update_tree_node',{
    p_node_id:x,p_title:title,p_common_combo_text:null,p_inherit_command:true,p_updated_at:time
  })
  await race([edit(a,'first',nx.updated_at),edit(b,'second',nx.updated_at)],['CONFLICT'])
  assert.ok(Number.isSafeInteger(x))
  const history = execFileSync('docker', [
    'exec','supabase_db_combo-memo','psql','-XAt','-U','postgres','-d','postgres',
    '-c', 'select count(*) from public.tree_nodes_history where node_id=' + x
  ], {encoding:'utf8'})
  assert.equal(history.trim(),'1')
  const move = (id,parent,time) => rpc(a,'move_tree_node',{p_node_id:id,p_parent_id:parent,p_updated_at:time})
  await race([move(x,y,(await node(x)).updated_at),move(y,x,ny.updated_at)],['CYCLE'])
  for (const add of [id => create(a,id),combo]) {
    const id = await create(a,r)
    await race([drop(id,(await node(id)).updated_at),add(id)],['NODE_NOT_EMPTY','NOT_FOUND'])
  }
  console.log('OK concurrent append, edit, move, delete')

  const deletedNode = await create(a,r)
  const deletedCombo = await combo(deletedNode)
  const old = (await read(a,'combo_data?select=updated_at&combo_id=eq.'+deletedCombo))[0]
  const post = (user,id) => rpc(user,'create_comment',{p_combo_id:id,p_content:'  コメント　'})
  const list = (user,id) => rpc(user,'get_comments',{p_combo_id:id})
  const erase = (user,id) => rpc(user,'delete_comment',{p_comment_id:id})
  const [deleted,posted] = await Promise.allSettled([
    rpc(a,'delete_combo',{p_combo_id:deletedCombo,p_updated_at:old.updated_at}),post(c,deletedCombo)
  ])
  assert.equal(deleted.status,'fulfilled')
  if (posted.status==='rejected') assert.equal(posted.reason.message,'NOT_FOUND')
  assert.deepEqual(await list(anon,deletedCombo),[])
  await deny(post(c,deletedCombo),'NOT_FOUND')
  await drop(deletedNode,(await node(deletedNode)).updated_at)
  const deletedShortcut = await rpc(a,'create_shortcut',{p_title:'z',p_word:'z',p_group_name:'共通'})
  const version = (await read(a,'ui_shortcuts?shortcut_id=eq.'+deletedShortcut))[0].updated_at
  await rpc(a,'delete_shortcut',{p_shortcut_id:deletedShortcut,p_updated_at:version})
  const cid = await combo(r)
  await deny(post(anon,cid))
  await deny(post(d,cid),'ACCOUNT_NOT_REGISTERED')
  const first = await post(c,cid)
  await deny(erase(b,first),'FORBIDDEN')
  assert.equal((await list(b,cid))[0].can_delete,false)
  assert.equal((await list(c,cid))[0].can_delete,true)
  await erase(c,first)
  assert.deepEqual(await list(anon,cid),[])
  const parallel = await Promise.allSettled(Array.from({length:4},()=>post(b,cid)))
  assert.equal(parallel.filter(r=>r.status==='fulfilled').length,3)
  assert.equal(parallel.find(r=>r.status==='rejected').reason.message,'RATE_LIMITED')
  const visible = await list(anon,cid)
  assert.equal(visible.length,3)
  assert(visible.every(row=>!row.can_delete && row.content==='コメント'))
  assert.deepEqual(Object.keys(visible[0]).sort(),['author_name','can_delete','comment_id','content','created_at'])
  await erase(a,visible[0].comment_id)
  console.log('OK comments: authorization, concurrent posting, delete race')
  const combos = 'combo_data?select=combo_id,tree_nodes!inner(node_id)&combo_id=eq.'+cid
  const shortcuts = 'ui_shortcuts?shortcut_id=eq.'+shortcut
  for (const user of [anon,c]) {
    for (const query of ['tree_nodes?select=node_id&node_id=eq.'+deletedNode,
      'combo_data?select=combo_id&combo_id=eq.'+deletedCombo,'ui_shortcuts?shortcut_id=eq.'+deletedShortcut]) {
      assert.equal((await read(user,query)).length,0)
    }
    for (const table of ['user_accounts','tree_nodes','combo_data','comment_data','user_credentials','tree_nodes_history','combo_data_history']) {
      await deny(read(user,table+'?select=*'))
    }
    await deny(read(user,'combo_data?select=combo_id,tree_nodes(deleted_at)'))
    await deny(request(user,'/rest/v1/tree_nodes',{title:'bad'}))
    await deny(request(user,'/rest/v1/tree_nodes?node_id=eq.'+r,{title:'bad'},'PATCH'))
    await deny(request(user,'/rest/v1/tree_nodes?node_id=eq.'+r,undefined,'DELETE'))
    await deny(rpc(user,'guest_create_tree_node',{p_parent_id:r,p_title:'x',p_expected_hash:null}))
    await deny(rpc(user,'memo_actor'))
    assert.equal((await read(user,combos)).length,1)
    assert.equal((await read(user,shortcuts)).length,1)
  }
  console.log('OK Data API grants, embedded select, direct DML, RPC boundaries')
  const compete = async (disable,user,id) => {
    const [result,disabled] = await Promise.allSettled([create(user,id),disable])
    assert.equal(disabled.status,'fulfilled')
    if (result.status==='rejected') assert.ok(['FORBIDDEN','NOT_FOUND','ACCOUNT_INACTIVE'].includes(result.reason.message))
  }
  await compete(revoke(editor),b,r)
  await revoke(editor)
  await deny(create(b,r),'FORBIDDEN')
  await grant(a,editor)
  await compete(remove(b),b,r)
  await deny(create(b,r),'ACCOUNT_INACTIVE')
  await deny(register(b),'ACCOUNT_INACTIVE')
  await deny(post(b,cid),'ACCOUNT_INACTIVE')
  const former = await list(anon,cid)
  assert.equal(former.length,2)
  assert(former.every(row=>row.author_name==='退会済みユーザー'))
  await deny(grant(a,editor),'INVALID_INPUT')
  assert.equal((await read(a,'user_permissions')).length,0)
  await revoke(editor)
  await grant(a,third)
  await compete(remove(a),c,r)
  await deny(create(c,r),'NOT_FOUND')
  await deny(post(c,cid),'NOT_FOUND')
  assert.deepEqual(await list(anon,cid),[])
  for (const user of [anon,c]) {
    for (const query of [combos,shortcuts,'tree_nodes?select=node_id&owner_id=eq.'+owner,'user_accounts?select=uid&uid=eq.'+owner]) {
      assert.equal((await read(user,query)).length,0)
    }
  }
  console.log('OK revocation, disabled users, hidden descendants')
} finally {
  await Promise.allSettled([a,b,c].map(remove))
}
