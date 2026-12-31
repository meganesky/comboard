import { useEffect, useRef, useState, useTransition, type FormEvent } from 'react'
import { ArrowDown, ArrowUp, FolderInput, Pencil, Trash2, X } from 'lucide-react'
import {
  expandShortcut,
  shortcutGroups,
  dictionary,
  inherit,
  makeTree,
  type Board,
  type Branch,
  type Combo,
} from '../lib/board'
import { Commands } from './commands'
import { useRouter } from 'next/navigation'
import { postShared } from '../lib/shared-client'
import { edit, previewDeletion } from './edit-action'

const headings = {
  settings: 'ページ設定',
  createNode: '子項目を追加',
  updateNode: '項目を編集',
  orderNode: '項目の並び替え',
  orderCombo: 'コンボの並び替え',
  moveNode: '項目を移動',
  deleteNode: '項目を削除',
  createCombo: 'コンボを追加',
  updateCombo: 'コンボを編集',
  moveCombo: 'コンボを移動',
  deleteCombo: 'コンボを削除',
}
type Mode = keyof typeof headings
export type EditorRequest = { mode: Mode; combo?: Combo; target?: number }

export function RecordActions({
  node,
  combo,
  up,
  down,
  guest,
  deleteBlocked,
  sessionOwner,
  onExpired,
  open,
}: {
  node: Branch
  combo?: Combo
  up?: number
  down?: number
  guest: boolean
  deleteBlocked?: boolean
  sessionOwner?: number
  onExpired: () => void
  open: (request: EditorRequest) => void
}) {
  const router = useRouter()
  const [busy, start] = useTransition()
  const [error, setError] = useState('')
  const label = combo?.title ?? '項目'
  const record = combo ?? node
  function reorder(target?: number) {
    if (!target || busy) return
    const mode = combo ? 'orderCombo' : 'orderNode'
    if (guest && !sessionOwner) {
      open({ mode, combo, target })
      return
    }
    const form = new FormData()
    form.set('action', mode)
    form.set('id', String(combo?.combo_id ?? node.node_id))
    form.set('version', record.updated_at ?? '')
    form.set('target', String(target))
    setError('')
    start(async () => {
      try {
        if (sessionOwner) {
          form.set('owner', String(sessionOwner))
          form.set('session', '1')
          const result = await postShared('/api/guest/edit', form)
          if (result.expired) onExpired()
          if (result.error) setError(result.error)
          else router.refresh()
        } else {
          const result = await edit(form)
          if (result.error) setError(result.error)
        }
      } catch {
        setError('並び順を確認できません。再読み込みしてください。')
      }
    })
  }
  return (
    <div className="recordActions">
      <fieldset disabled={busy} aria-label={label + 'の操作'}>
        <button
          className="copy"
          title="編集"
          aria-label={label + 'を編集'}
          onClick={() => open({ mode: combo ? 'updateCombo' : 'updateNode', combo })}
        >
          <Pencil />
          {!combo && '項目を編集'}
        </button>
        {(combo || node.parent_id !== null) && (
          <>
            <button
              className="copy"
              title="上へ"
              aria-label={label + 'を上へ'}
              disabled={!up}
              onClick={() => reorder(up)}
            >
              <ArrowUp />
            </button>
            <button
              className="copy"
              title="下へ"
              aria-label={label + 'を下へ'}
              disabled={!down}
              onClick={() => reorder(down)}
            >
              <ArrowDown />
            </button>
            <button
              className="copy"
              title="別の項目へ移動"
              aria-label={label + 'を移動'}
              onClick={() => open({ mode: combo ? 'moveCombo' : 'moveNode', combo })}
            >
              <FolderInput />
            </button>
            <button
              className="copy deleteRecord"
              disabled={deleteBlocked}
              title={deleteBlocked ? '配下のデータをまとめて削除できるのは所有者だけです。' : '削除'}
              aria-label={label + 'を削除'}
              onClick={() => open({ mode: combo ? 'deleteCombo' : 'deleteNode', combo })}
            >
              <Trash2 />
            </button>
          </>
        )}
      </fieldset>
      {error && <small role="alert">{error}</small>}
    </div>
  )
}
type Tree = ReturnType<typeof makeTree>
type Dict = ReturnType<typeof dictionary>

function CommandField({
  board,
  dict,
  path,
  node,
  base,
  initial,
}: {
  board: Board
  dict: Dict
  path: Branch[]
  node: Branch
  base: boolean
  initial: string
}) {
  const input = useRef<HTMLTextAreaElement>(null)
  const [value, setValue] = useState(initial)
  const [carry, setCarry] = useState(node.inherit_command)
  function insert(part: string) {
    const field = input.current!
    const start = field.selectionStart
    const next = value.slice(0, start) + part + value.slice(field.selectionEnd)
    if (next.length > 4000) return
    setValue(next)
    requestAnimationFrame(() => {
      field.focus()
      field.setSelectionRange(start + part.length, start + part.length)
    })
  }
  const preview = inherit(base ? (carry ? path.slice(0, -1) : []) : path, value)
  return (
    <>
      {base && node.parent_id !== null && (
        <label className="carry">
          <input
            type="checkbox"
            name="inherit"
            checked={carry}
            onChange={(e) => setCarry(e.target.checked)}
          />
          親のコンボベースを継承する
        </label>
      )}
      <label>
        {base ? 'コンボベース' : 'コマンド'}
        <textarea
          ref={input}
          rows={3}
          name="command"
          maxLength={4000}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="[2][lp] > [hadou][hp]"
        />
      </label>
      <div className="pad">
        {[0, 1, 2, 3].map((category) => (
          <div key={category}>
            {board.buttons
              ?.filter((b) => b.category === category)
              .map((b) => (
                <button
                  type="button"
                  key={b.key}
                  aria-label={'入力 ' + b.key}
                  title={dict.get(b.key)?.dest_word}
                  onClick={() => insert('[' + b.key + ']')}
                >
                  <Commands input={'[' + b.key + ']'} dict={dict} />
                </button>
              ))}
            {category === 3 && (
              <button type="button" onClick={() => insert(' > ')} aria-label="区切りを入力">
                <Commands input=">" dict={dict} />
              </button>
            )}
          </div>
        ))}
      </div>
      <details className="shortcutPad" open={!!board.shortcuts?.length}>
        <summary>ショートカット</summary>
        {Array.from(shortcutGroups(board.shortcuts), ([name, items]) => (
          <div className="shortcutRow" key={name}>
            <small>{name}</small>
            {items.length === 0 && <small>未登録</small>}
            {items.map((s) => {
              const text = expandShortcut(s.word, s.title)
              return (
                <button type="button" key={s.shortcut_id} title={text} onClick={() => insert(text)}>
                  {s.title}
                </button>
              )
            })}
          </div>
        ))}
      </details>
      <small>同時押し [lp+lk]　技名付き ([hadou][hp],波動拳)</small>
      <div className="preview">
        <strong>継承後のプレビュー</strong>
        {preview ? <Commands input={preview} dict={dict} /> : <p>コマンドは空でも保存できます。</p>}
      </div>
    </>
  )
}

export function Editor({
  mode: action,
  owner,
  target,
  guestOwner,
  remembered,
  onExpired,
  combo,
  node,
  tree,
  board,
  dict,
  close,
  pick,
}: {
  owner: boolean
  guestOwner?: number
  remembered: boolean
  onExpired: () => void
  mode: Mode
  target?: number
  combo?: Combo
  node: Branch
  tree: Tree
  board: Board
  dict: Dict
  close: () => void
  pick: (id: number, parent?: number) => void
}) {
  const router = useRouter()
  const modal = useRef<HTMLDialogElement>(null)
  const [busy, startTransition] = useTransition()
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const ordering = action === 'orderNode' || action === 'orderCombo'
  const creating = action === 'createNode' || action === 'createCombo'
  const settings = action === 'settings'
  const moving = action === 'moveNode' || action === 'moveCombo'
  const removing = action === 'deleteNode' || action === 'deleteCombo'
  const record = combo ?? node
  const title = settings ? board.account.page_title : creating ? '' : record.title
  const [version] = useState(settings ? board.account.updated_at : record.updated_at)
  const subtree = owner && action === 'deleteNode'
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof previewDeletion>>>(null)
  useEffect(() => {
    if (!subtree || !version) return
    let active = true
    previewDeletion(node.node_id, version)
      .catch(() => null)
      .then((data) => {
        if (!active) return
        if (data) setSummary(data)
        else {
          setError('削除対象を確認できませんでした。再読み込みしてください。')
          setConflict(true)
        }
      })
    return () => {
      active = false
    }
  }, [subtree, node.node_id, version])
  const bulk = summary && (summary.child_count > 0 || summary.combo_count > 0)
  const destinations = moving
    ? tree.order.filter((n) =>
        combo
          ? n.node_id !== node.node_id
          : n.node_id !== node.parent_id && !tree.path(n.node_id).includes(node),
      )
    : []
  useEffect(() => {
    const d = modal.current!
    d.showModal()
    return () => d.close()
  }, [])
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || conflict) return
    const form = new FormData(event.currentTarget)
    if (subtree) {
      if (!summary) return
      form.set('action', 'deleteSubtree')
      form.set('snapshot', summary.snapshot)
    }
    if (guestOwner) {
      form.set('owner', String(guestOwner))
      if (remembered) form.set('session', '1')
      else {
        const field = event.currentTarget.querySelector<HTMLInputElement>('input[type=password]')
        if (!field?.reportValidity()) return
        form.set('password', field.value)
        field.value = ''
      }
    }
    setError('')
    startTransition(async () => {
      try {
        const result = guestOwner ? await postShared('/api/guest/edit', form) : await edit(form)
        if (result.error) {
          if ('expired' in result && result.expired) onExpired()
          setError(result.error)
          setConflict(!!result.conflict)
          return
        }
        startTransition(() => {
          if (guestOwner) router.refresh()
          if (action === 'createNode' && result.created) pick(result.created)
          if (action === 'deleteNode' && node.parent_id) pick(node.parent_id)
          if (action === 'moveCombo') pick(Number(form.get('target')))
          if (action === 'moveNode') pick(node.node_id, Number(form.get('target')))
          close()
        })
      } catch {
        setError('保存結果を確認できません。再読み込みしてください。')
      }
    })
  }
  return (
    <dialog
      className="editor"
      aria-labelledby="editor-title"
      ref={modal}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <div className="treeHead">
        <h2 id="editor-title">{headings[action]}</h2>
        <button disabled={busy} onClick={close} aria-label="閉じる">
          <X />
        </button>
      </div>
      <form onSubmit={save} className="panel">
        <input type="hidden" name="action" value={action} />
        <input type="hidden" name="version" value={version ?? ''} />
        <input type="hidden" name="id" value={combo?.combo_id ?? node.node_id} />
        {creating && (
          <>
            <input type="hidden" name="target" value={node.node_id} />
            <small>追加先　{node.title}</small>
          </>
        )}
        {ordering ? (
          <>
            <input type="hidden" name="target" value={target} />
            <p>「{title}」の並び順を変更します。</p>
          </>
        ) : subtree && !summary ? (
          !error && <p role="status">削除対象を確認中…</p>
        ) : bulk && summary ? (
          <div>
            <p>「{title}」と配下のデータをすべて削除しますか？</p>
            <ul>
              <li>配下の項目：{summary.child_count}件</li>
              <li>コンボ：{summary.combo_count}件</li>
              <li>コメント：{summary.comment_count}件</li>
            </ul>
            <p>この操作は画面から取り消せません。</p>
          </div>
        ) : removing ? (
          <p>「{title}」を削除しますか？ この操作は画面から取り消せません。</p>
        ) : moving ? (
          <label>
            「{title}」の移動先
            <select name="target" defaultValue="" required>
              <option value="" disabled>
                移動先を選択
              </option>
              {destinations.map((n) => (
                <option key={n.node_id} value={n.node_id}>
                  {tree
                    .path(n.node_id)
                    .map((p) => p.title)
                    .join(' / ')}
                </option>
              ))}
            </select>
            {destinations.length === 0 && <small>他の移動先がありません。</small>}
          </label>
        ) : (
          <>
            <label>
              {settings ? 'ページタイトル' : 'タイトル'}
              <input name="title" required maxLength={100} defaultValue={title} />
            </label>
            {settings && (
              <>
                <label>
                  説明（Markdown）
                  <textarea name="description" maxLength={4000} defaultValue={board.account.page_desc} />
                </label>
                <label>
                  リンク（Markdown）
                  <textarea
                    name="links"
                    maxLength={4000}
                    defaultValue={board.account.header_str}
                    placeholder="[攻略サイト](https://example.com)"
                  />
                </label>
              </>
            )}
            {(action === 'updateNode' || action === 'createCombo' || action === 'updateCombo') && (
              <CommandField
                board={board}
                dict={dict}
                path={tree.path(node.node_id)}
                node={node}
                base={action === 'updateNode'}
                initial={
                  action === 'updateNode' ? (node.common_combo_text ?? '') : (combo?.combo_text ?? '')
                }
              />
            )}
            {(action === 'createCombo' || action === 'updateCombo') && (
              <div className="extras">
                <label>
                  ダメージ
                  <input
                    name="damage"
                    type="number"
                    min={0}
                    max={2147483647}
                    step={1}
                    defaultValue={combo?.damage ?? ''}
                    placeholder="任意"
                  />
                </label>
                <label>
                  補足説明
                  <textarea
                    name="description"
                    maxLength={4000}
                    defaultValue={combo?.description ?? ''}
                    placeholder="任意"
                  />
                </label>
              </div>
            )}
          </>
        )}
        {(action === 'updateNode' || moving) && (
          <small>
            コンボベースや継承設定、移動先によって配下の表示が変わります。ダメージは自動で変わりません。
          </small>
        )}
        {guestOwner &&
          (remembered ? (
            <small>共有編集中</small>
          ) : (
            <>
              <label>
                共有パスワード
                <input required type="password" autoComplete="off" minLength={8} />
              </label>
              <div>
                <label className="carry">
                  <input type="checkbox" name="remember" value="1" />
                  この端末で7日間、共有編集を記憶する
                </label>
                <small>
                  このページの編集や削除をパスワードなしで行えます。共用端末では選択しないでください。
                </small>
              </div>
            </>
          ))}
        {error && <div role="alert">{error}</div>}
        <div className="formActions">
          <button type="button" disabled={busy} onClick={close}>
            キャンセル
          </button>
          {conflict ? (
            <button type="button" className="share" onClick={() => location.reload()}>
              再読み込み
            </button>
          ) : (
            <button
              className={removing ? 'danger' : 'share'}
              disabled={busy || (subtree && !summary) || (moving && !destinations.length)}
            >
              {busy
                ? '処理中…'
                : removing
                  ? bulk
                    ? 'すべて削除'
                    : '削除する'
                  : moving
                    ? '移動する'
                    : ordering
                      ? '並び替える'
                      : '保存'}
            </button>
          )}
        </div>
      </form>
    </dialog>
  )
}
