import { contentEdit, sourceOf } from '../../../../lib/content'
import { editFields } from '../../../../lib/edits'
import { checkLimit, result, service, sharedPost } from '../../../../lib/server/shared'

export async function POST(request: Request) {
  return sharedPost(request, 'guest', async (form, password, policy) => {
    const edit = contentEdit(form)
    const source = sourceOf(edit)
    const deny = () => result(403, '共有パスワードで編集できません。')
    const db = service()
    // 公開ページのUIDではなく、DB上の編集対象から所有者を特定する。
    const node =
      'combo' in source
        ? (await db.from('combo_data').select('node_id').eq('combo_id', source.combo).maybeSingle()).data
            ?.node_id
        : source.node
    if (!node || !Number.isSafeInteger(node)) return deny()
    const { data: row } = await db
      .from('tree_nodes')
      .select('owner_id')
      .eq('node_id', node)
      .maybeSingle()
    if (!row || row.owner_id !== editFields(form).id('owner')) return deny()
    const limited = await checkLimit(request, 'guest', row.owner_id)
    if (limited) return limited
    const { data: credentials } = await db
      .from('user_credentials')
      .select('common_password_hash')
      .eq('uid', row.owner_id)
      .maybeSingle()
    const digest = credentials?.common_password_hash
    if (!digest || !(await policy.verify(digest, password))) return deny()
    const { data, error } = await db.rpc(`guest_${edit.name}` as const, {
      ...edit.args,
      p_expected_hash: digest,
    })
    if (error) {
      if (error.message === 'CONFLICT')
        return result(409, '他の編集が保存されています。入力を控えて再読み込みしてください。')
      if (error.message === 'NODE_NOT_EMPTY') return result(400, '子項目とコンボが残っています。')
      if (error.message === 'CYCLE' || error.message === 'INVALID_INPUT')
        return result(400, '入力または移動先を確認してください。')
      return deny()
    }
    return result(
      200,
      undefined,
      typeof data === 'number' && Number.isSafeInteger(data) ? data : undefined,
    )
  })
}
