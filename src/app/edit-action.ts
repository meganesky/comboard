'use server'
import { revalidatePath } from 'next/cache'
import { signedIn } from '../lib/auth'
import { contentEdit } from '../lib/content'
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

export async function previewDeletion(id: number, version: string) {
  const db = await signedIn(true)
  if (!db || !Number.isSafeInteger(id) || typeof version !== 'string') return null
  const { data, error } = await db
    .rpc('delete_subtree', { p_node_id: id, p_updated_at: version })
    .single()
  return error ? null : data
}

export async function edit(form: FormData) {
  try {
    const db = await signedIn(true)
    if (!db) return { error: 'ログインし直してください。' }
    const { text, version, id } = editFields(form)
    const operation =
      form.get('action') === 'settings'
        ? {
            name: 'update_page_settings' as const,
            args: {
              ...version(),
              p_page_title: text('title', 100, true),
              p_page_desc: text('description'),
              p_header_str: text('links'),
            },
          }
        : form.get('action') === 'deleteSubtree'
          ? {
              name: 'delete_subtree' as const,
              args: { ...version(), p_node_id: id('id'), p_snapshot: text('snapshot', 64, true) },
            }
          : contentEdit(form)
    const { data, error } = await db.rpc(operation.name, operation.args)
    if (error)
      return {
        error:
          operation.name === 'delete_subtree' && error.message === 'CONFLICT'
            ? '確認後に削除対象が変わりました。再読み込みして内容を確認してください。'
            : (messages.get(error.message) ??
              '保存できませんでした。権限と入力内容を確認してください。'),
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
