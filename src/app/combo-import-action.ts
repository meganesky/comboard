'use server'

import { createHash } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { signedIn } from '../lib/auth'
import { loadBoard } from '../lib/load'
import { maxBytes, sizeError } from '../lib/combo-file'
import { planCombos, type ImportPreview } from '../lib/combo-import'

type Result = { errors: string[] } | { preview: ImportPreview; version: string } | { saved: true }

const messages: Record<string, string> = {
  CONFLICT: 'プレビュー後にページが変更されました。修正に戻り、再度プレビューしてください。',
  FORBIDDEN: 'インポートできるのは所有者と委任編集者だけです。',
  NOT_FOUND: '取り込み先の項目が削除されたか、ページが停止されています。',
  ACCOUNT_INACTIVE: 'アカウントが停止されています。',
  GAME_MISMATCH: '取り込み先のゲームが変更されました。',
  NODE_LIMIT: '項目数の上限は100件です。',
  COMBO_LIMIT: 'コンボ数の上限は500件です。',
  DEPTH_LIMIT: '階層の上限は10です。',
  INVALID_INPUT: '項目名、コンボの文字数、ダメージの値を確認してください。',
}

export async function importCombos(
  owner: number,
  id: number,
  form: FormData,
  expected: string | null,
): Promise<Result> {
  try {
    if (![owner, id].every((n) => Number.isSafeInteger(n) && n > 0))
      return { errors: [messages.NOT_FOUND] }
    const file = form.get('source')
    if (!(file instanceof File) || file.size > maxBytes) return { errors: [sizeError] }
    const db = await signedIn(true)
    if (!db) return { errors: ['ログインし直してください。'] }
    const { data: actor } = await db.rpc('get_account_status').single()
    if (actor?.status !== 'active') return { errors: [messages.FORBIDDEN] }
    if (actor.uid !== owner) {
      const { data } = await db
        .from('user_permissions')
        .select('editor_id')
        .eq('owner_id', owner)
        .eq('editor_id', actor.uid)
        .maybeSingle()
      if (!data) return { errors: [messages.FORBIDDEN] }
    }
    const board = await loadBoard(owner)
    if (!board?.gameId) return { errors: [messages.NOT_FOUND] }
    const source = await file.text()
    const versions = {
      nodes: Object.fromEntries(board.nodes.map((n) => [n.node_id, n.updated_at!])),
      combos: Object.fromEntries(board.combos.map((c) => [c.combo_id, c.updated_at!])),
    }
    // 保存時には入力と版を照合し、ブラウザから保存計画や登録先の子IDを受け取らない。
    const version = createHash('sha256')
      .update(JSON.stringify([owner, id, board.gameId, versions, board.entries, source]))
      .digest('hex')
    if (expected !== null && version !== expected) return { errors: [messages.CONFLICT] }
    const { targets, errors, preview } = planCombos(board, id, source)
    if (errors.length) return { errors }
    if (expected === null) return { preview, version }
    if (!preview.created && !preview.added) return { errors: ['追加対象がありません。'] }
    const { error } = await db.rpc('import_combos', {
      p_game_id: board.gameId,
      p_node_id: id,
      p_versions: versions,
      p_targets: targets,
    })
    if (error)
      return {
        errors: [
          messages[error.message] ?? '一括登録できませんでした。取り込み先の状態を確認してください。',
        ],
      }
    revalidatePath('/')
    return { saved: true }
  } catch {
    return { errors: ['通信に失敗しました。最新の登録内容を確認してから再試行してください。'] }
  }
}
