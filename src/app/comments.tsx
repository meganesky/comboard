'use client'

import { useId, useState } from 'react'
import { ChevronDown, ChevronUp, MessagesSquare } from 'lucide-react'
import { getComments, postComment, deleteComment } from './comment-actions'

type Rows = NonNullable<Awaited<ReturnType<typeof getComments>>>
const date = new Intl.DateTimeFormat('ja-JP', { dateStyle: 'short', timeStyle: 'short' })

export function Comments({ comboId, canPost }: { comboId: number; canPost: boolean }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<Rows | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const count = Array.from(draft.trim()).length

  async function refresh(operation?: 'post' | 'delete', commentId?: number) {
    if (busy) return
    setBusy(true)
    setError('')
    let saved = false
    try {
      if (operation) {
        const problem =
          operation === 'post' ? await postComment(comboId, draft) : await deleteComment(commentId!)
        if (problem) {
          setError(problem)
          return
        }
        saved = true
        if (operation === 'post') setDraft('')
        setRows(null)
      }
      const latest = await getComments(comboId)
      if (!latest) throw Error()
      setRows(latest)
    } catch {
      setError(
        saved
          ? '保存しました。一覧を更新してください。'
          : '通信に失敗しました。一覧を更新してご確認ください。',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="comments">
      <div className="commentBar">
        <button
          type="button"
          aria-controls={id}
          aria-expanded={open}
          disabled={busy}
          onClick={() => {
            if (!open) {
              setRows(null)
              void refresh()
            }
            setOpen(!open)
          }}
        >
          <MessagesSquare /> コメント{open && rows && `（${rows.length}件）`}
          {open ? <ChevronUp /> : <ChevronDown />}
        </button>
        {open && (
          <button type="button" disabled={busy} onClick={() => void refresh()}>
            更新
          </button>
        )}
      </div>
      <div hidden={!open} id={id} aria-busy={busy}>
        {open &&
          (canPost ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (count && count <= 500) void refresh('post')
              }}
            >
              <textarea
                rows={2}
                aria-label="コメント本文"
                placeholder="コメントを入力"
                value={draft}
                disabled={busy}
                onChange={(e) => setDraft(e.target.value)}
              />
              <div className="commentBar">
                <small className={count > 500 ? 'over' : ''}>{count} / 500文字</small>
                <button className="share" disabled={busy || !count || count > 500}>
                  投稿
                </button>
              </div>
            </form>
          ) : (
            <p>
              投稿には<a href="/account">ログインとユーザー登録</a>が必要です。
            </p>
          ))}
        {error && <p role="alert">{error}</p>}
        {busy && <small role="status">処理中…</small>}
        {!busy && rows?.length === 0 && <p>まだコメントはありません。</p>}
        <ol>
          {rows?.map((row) => (
            <li key={row.comment_id}>
              <p>
                <span className="commentByline">
                  <strong title={row.author_name}>{row.author_name}</strong>
                  <time dateTime={row.created_at}>{` (${date.format(new Date(row.created_at))})`}</time>
                </span>{' '}
                <span className="commentBody">{row.content}</span>
              </p>
              {row.can_delete && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (confirm('このコメントを削除しますか？')) void refresh('delete', row.comment_id)
                  }}
                >
                  削除
                </button>
              )}
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
