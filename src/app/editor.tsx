import { useEffect, useRef, useState, useTransition, type FormEvent } from 'react'
import { ArrowDown, ArrowUp, X } from 'lucide-react'
import { dictionary, inherit, makeTree, type Board, type Branch, type Combo } from '../lib/board'
import { Commands } from './commands'
import { edit } from './edit-action'

const headings = {
  settings: 'ページ設定',
  createNode: '子項目を追加',
  updateNode: '項目を編集',
  moveNode: '項目を移動',
  deleteNode: '項目を削除',
  createCombo: 'コンボを追加',
  updateCombo: 'コンボを編集',
  moveCombo: 'コンボを移動',
  deleteCombo: 'コンボを削除',
}
export type Mode = keyof typeof headings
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
      <small>同時押し [lp+lk]　技名付き ([hadou][hp],波動拳)</small>
      <div className="preview">
        <strong>継承後のプレビュー</strong>
        {preview ? <Commands input={preview} dict={dict} /> : <p>コマンドは空でも保存できます。</p>}
      </div>
    </>
  )
}

export function Editor({
  mode,
  combo,
  node,
  tree,
  board,
  dict,
  close,
  pick,
}: {
  mode: Mode
  combo?: Combo
  node: Branch
  tree: Tree
  board: Board
  dict: Dict
  close: () => void
  pick: (id: number, parent?: number) => void
}) {
  const modal = useRef<HTMLDialogElement>(null)
  const [busy, startTransition] = useTransition()
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const [action, setAction] = useState<Mode>(mode)
  const creating = action === 'createNode' || action === 'createCombo'
  const settings = action === 'settings'
  const moving = action === 'moveNode' || action === 'moveCombo'
  const removing = action === 'deleteNode' || action === 'deleteCombo'
  const record = combo ?? node
  const title = settings ? board.account.page_title : creating ? '' : record.title
  const [version] = useState(settings ? board.account.updated_at : record.updated_at)
  const siblings: (Branch | Combo)[] = combo
    ? (tree.items.get(node.node_id) ?? [])
    : (tree.children.get(node.parent_id) ?? [])
  const index = siblings.findIndex((s) =>
    combo ? 'combo_id' in s && s.combo_id === combo.combo_id : s.node_id === node.node_id,
  )
  const editable = mode === 'updateCombo' || (mode === 'updateNode' && node.parent_id !== null)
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
    const submitter = (event.nativeEvent as SubmitEvent).submitter
    const direction = submitter?.getAttribute('data-direction')
    if (direction) {
      const other = siblings[index + Number(direction)]
      if (!other) return
      form.set('action', combo ? 'orderCombo' : 'orderNode')
      form.set('target', String('combo_id' in other ? other.combo_id : other.node_id))
    }
    setError('')
    startTransition(async () => {
      try {
        const result = await edit(form)
        if (result.error) {
          setError(result.error)
          setConflict(!!result.conflict)
          return
        }
        startTransition(() => {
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
        {removing ? (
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
              disabled={busy || (moving && !destinations.length)}
            >
              {busy ? '処理中…' : removing ? '削除する' : moving ? '移動する' : '保存'}
            </button>
          )}
        </div>
        {editable && mode === action && (
          <fieldset disabled={busy || conflict} className="operations">
            <legend>保存せずに操作</legend>
            <button data-direction="-1" formNoValidate disabled={index <= 0}>
              <ArrowUp />
              上へ
            </button>
            <button
              data-direction="1"
              formNoValidate
              disabled={index < 0 || index >= siblings.length - 1}
            >
              <ArrowDown />
              下へ
            </button>
            <button
              type="button"
              onClick={() => {
                setError('')
                setAction(combo ? 'moveCombo' : 'moveNode')
              }}
            >
              移動
            </button>
            <button
              type="button"
              className="remove"
              onClick={() => {
                setError('')
                setAction(combo ? 'deleteCombo' : 'deleteNode')
              }}
            >
              削除
            </button>
          </fieldset>
        )}
      </form>
    </dialog>
  )
}
