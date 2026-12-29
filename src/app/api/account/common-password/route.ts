import { authClient } from '../../../../lib/auth'
import { editFields } from '../../../../lib/edits'
import { checkLimit, result, service, sharedPost } from '../../../../lib/server/shared'

export async function POST(request: Request) {
  return sharedPost(request, 'settings', async (form, password, policy) => {
    const action = form.get('action')
    if (action !== 'set' && action !== 'disable') return result(400, '操作を確認してください。')
    const client = await authClient(true)
    const user = (await client?.auth.getUser())?.data.user
    if (!client || !user) return result(401, 'ログインし直してください。')
    const { data } = await client.rpc('get_account_status').single()
    if (data?.status !== 'active' || data.uid !== editFields(form).id('owner'))
      return result(403, '所有者のアカウントを確認してください。')
    if (action === 'set') {
      const limited = await checkLimit(request, 'settings', data.uid)
      if (limited) return limited
    }
    const { error } = await service().rpc('set_common_password', {
      p_actor_uuid: user.id,
      p_new_hash: action === 'disable' ? null : await policy.hash(password),
    })
    return error ? result(403, '設定できませんでした。') : result(200)
  })
}
