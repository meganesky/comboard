'use server'
import { revalidatePath } from 'next/cache'
import { signedIn } from '../lib/auth'
import { editFields, InvalidInput } from '../lib/edits'

export async function manage(form: FormData) {
  try {
    const db = await signedIn(true)
    if (!db) return 'ログインし直してください。'
    const { text, id, version } = editFields(form)
    const { data } = await db.rpc('get_account_status').single()
    if (data?.status !== 'active' || data.uid !== id('owner'))
      return '所有者のアカウントを確認してください。'
    const fields = () => ({
      p_title: text('title', 50, true),
      p_word: text('word', 4000, true),
      p_group_name: text('group', 50, true).trim(),
    })
    const shortcut = () => ({ ...version(), p_shortcut_id: id('id') })
    const action = form.get('action')
    const result = await (() => {
      switch (action) {
        case 'grant':
          return db.rpc('grant_editor', { p_editor_id: id('editor') })
        case 'revoke':
          return db.rpc('revoke_editor', { p_editor_id: id('editor') })
        case 'import':
          return db.rpc('import_shortcuts', {
            p_game_id: id('game'),
            p_items: JSON.parse(text('items', 950000, true)),
          })
        case 'create':
          return db.rpc('create_shortcut', fields())
        case 'update':
          return db.rpc('update_shortcut', { ...fields(), ...shortcut() })
        case 'delete':
          return db.rpc('delete_shortcut', shortcut())
        case 'order':
          return db.rpc('reorder_shortcut', { ...shortcut(), p_swap_shortcut_id: id('target') })
        default:
          throw new InvalidInput()
      }
    })()
    if (result.error) {
      if (action === 'grant') return '自分以外の有効な登録ユーザーのUIDを指定してください。'
      if (result.error.message === 'CONFLICT')
        return '別の変更があります。再読み込みしてから編集してください。'
      return '変更できませんでした。最新の状態を確認してください。'
    }
    revalidatePath('/')
    return null
  } catch (e) {
    return e instanceof InvalidInput
      ? '入力内容を確認してください。'
      : '通信に失敗しました。再読み込みしてください。'
  }
}
