'use server'

import { authClient, signedIn } from '../lib/auth'

function validId(id: number) {
  return Number.isSafeInteger(id) && id > 0
}

export async function getComments(comboId: number) {
  if (!validId(comboId)) return null
  const db = await authClient(true)
  if (!db) return null
  const { data, error } = await db.rpc('get_comments', { p_combo_id: comboId })
  if (error || !data || data.some((row) => !validId(row.comment_id))) return null
  return data
}

export async function postComment(comboId: number, body: string) {
  const text = typeof body === 'string' ? body.trim() : ''
  if (!validId(comboId) || !text || text.includes('\0') || Array.from(text).length > 500)
    return 'コメントは1〜500文字で入力してください。'
  const db = await signedIn(true)
  if (!db) return 'ログインし直してください。'
  const { error } = await db.rpc('create_comment', { p_combo_id: comboId, p_content: text })
  if (!error) return null
  if (error.message === 'RATE_LIMITED')
    return '投稿回数の上限です。1分ほど待ってから再度お試しください。'
  if (error.message === 'NOT_FOUND') return 'コンボが見つかりません。ページを再読み込みしてください。'
  return '投稿できませんでした。アカウントの状態をご確認ください。'
}

export async function deleteComment(commentId: number) {
  if (!validId(commentId)) return '対象を確認してください。'
  const db = await signedIn(true)
  if (!db) return 'ログインし直してください。'
  const { error } = await db.rpc('delete_comment', { p_comment_id: commentId })
  return error ? '削除できませんでした。最新のコメントと権限をご確認ください。' : null
}
