'use server'
import { revalidatePath } from 'next/cache'
import { signedIn } from '../lib/auth'
import { editFields, InvalidInput } from '../lib/edits'

const messages = new Map([
  ['CONFLICT', '他の編集が保存されています。入力内容を控えてから最新の状態を読み込んでください。'],
  ['CYCLE', '自分自身やその下の項目には移動できません。'],
  ['NODE_NOT_EMPTY', '先に子項目とコンボを移動または削除してください。'],
  ['ROOT_PROTECTED', 'ルートではこの操作はできません。'],
  ['NOT_FOUND', '対象が見つかりません。ページを再読み込みしてください。'],
  ['INVALID_INPUT', '入力内容または並び順を確認してください。'],
  ['FORBIDDEN', '編集権限がありません。'],
  ['ACCOUNT_INACTIVE', 'アカウントが停止されています。'],
])

export async function edit(form: FormData) {
  try {
    const db = await signedIn(true)
    if (!db) return { error: 'ログインし直してください。' }
    const { id, text, combo, version } = editFields(form)
    // 対象の所有者判定と競合検査はセッションのJWTで実行する各RPCが担当する。
    function execute() {
      if (!db) throw new InvalidInput()
      switch (form.get('action')) {
        case 'settings':
          return db.rpc('update_page_settings', {
            ...version(),
            p_page_title: text('title', 100, true),
            p_page_desc: text('description'),
            p_header_str: text('links'),
          })
        case 'createNode':
          return db.rpc('create_tree_node', {
            p_parent_id: id('target'),
            p_title: text('title', 100, true),
          })
        case 'updateNode':
          return db.rpc('update_tree_node', {
            ...version(),
            p_node_id: id('id'),
            p_title: text('title', 100, true),
            p_common_combo_text: text('command') || null,
            p_inherit_command: form.has('inherit'),
          })
        case 'moveNode':
          return db.rpc('move_tree_node', {
            ...version(),
            p_node_id: id('id'),
            p_parent_id: id('target'),
          })
        case 'deleteNode':
          return db.rpc('delete_tree_node', { ...version(), p_node_id: id('id') })
        case 'orderNode':
          return db.rpc('reorder_tree_node', {
            ...version(),
            p_node_id: id('id'),
            p_swap_node_id: id('target'),
          })
        case 'createCombo':
          return db.rpc('create_combo', { ...combo(), p_node_id: id('target') })
        case 'updateCombo':
          return db.rpc('update_combo', { ...combo(), ...version(), p_combo_id: id('id') })
        case 'moveCombo':
          return db.rpc('move_combo', { ...version(), p_combo_id: id('id'), p_node_id: id('target') })
        case 'deleteCombo':
          return db.rpc('delete_combo', { ...version(), p_combo_id: id('id') })
        case 'orderCombo':
          return db.rpc('reorder_combo', {
            ...version(),
            p_combo_id: id('id'),
            p_swap_combo_id: id('target'),
          })
        default:
          throw new InvalidInput()
      }
    }
    const { data, error } = await execute()
    if (error)
      return {
        error: messages.get(error.message) ?? '保存できませんでした。権限と入力内容を確認してください。',
        conflict: error.message === 'CONFLICT',
      }
    revalidatePath('/')
    return { created: typeof data === 'number' && Number.isSafeInteger(data) ? data : undefined }
  } catch (e) {
    return {
      error:
        e instanceof InvalidInput
          ? 'タイトル、文字数、ダメージなどの入力内容を確認してください。'
          : '通信に失敗しました。再読み込みして保存状況を確認してください。',
    }
  }
}
