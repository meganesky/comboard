import { editFields } from '../../../../lib/edits'
import { result, service, sharedPost } from '../../../../lib/server/shared'
import { sessionHash, setSession } from '../../../../lib/server/shared-session'

export async function POST(request: Request) {
  return sharedPost(request, 'revoke', async (form) => {
    const owner = editFields(form).id('owner')
    const hash = await sessionHash(owner)
    if (hash) {
      const { error } = await service().rpc('guest_revoke_session', {
        p_owner: owner,
        p_token_hash: hash,
      })
      if (error) return result(503, '解除できませんでした。もう一度お試しください。')
    }
    await setSession(owner, null)
    return result(200)
  })
}
