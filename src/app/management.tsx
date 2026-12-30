import { useRef, useState, useTransition } from 'react'
import { ArrowUp, ArrowDown, Keyboard, Users, X } from 'lucide-react'
import { expandShortcut, shortcutGroups, dictionary, type Board, type Shortcut } from '../lib/board'
import { ImportPreview, TransferButtons } from './shortcut-transfer'
import type { Entry } from '../lib/shortcut-file'
import { Commands } from './commands'
import { useRouter } from 'next/navigation'
import { postShared } from '../lib/shared-client'
import { manage } from './manage-action'

export function Management({
  uid,
  board,
  editors,
  shared,
}: {
  shared: boolean
  uid: number
  board: Board
  editors?: number[]
}) {
  const router = useRouter()
  const [message, notify] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const [tab, setTab] = useState<'buttons' | 'permissions'>('buttons')
  const [selected, select] = useState<Shortcut>()
  const [incoming, setIncoming] = useState<Entry[]>([])
  const [copying, setCopying] = useState(false)
  const [title, setTitle] = useState('')
  const [word, setWord] = useState('')
  const [error, setError] = useState('')
  const [busy, start] = useTransition()
  const groups = shortcutGroups(board.shortcuts)
  const candidates = new Set(['共通', ...(board.defaultGroups ?? []), ...groups.keys()])
  const [newGroup, setNewGroup] = useState(false)
  const [group, setGroup] = useState('共通')
  function choose(item?: Shortcut, mode: 'edit' | 'copy' = 'edit') {
    select(mode === 'copy' ? undefined : item)
    setCopying(mode === 'copy')
    setTitle(item?.title ?? '')
    setNewGroup(false)
    setGroup(item?.group_name ?? '共通')
    setWord(item?.word ?? '')
    setError('')
    dialog.current?.scrollTo(0, 0)
  }
  function open(next: typeof tab) {
    notify('')
    setIncoming([])
    setTab(next)
    choose()
    dialog.current?.showModal()
  }
  function submit(action: string, form = new FormData(), item?: Shortcut, target?: number) {
    if (busy) return
    form.set('owner', String(uid))
    form.set('action', action)
    if (item) {
      form.set('id', String(item.shortcut_id))
      form.set('version', item.updated_at)
    }
    if (target) form.set('target', String(target))
    setError('')
    start(async () => {
      try {
        const error = await manage(form)
        if (error) {
          setError(error)
          return
        }
        if (action === 'import') setIncoming([])
        choose()
        dialog.current?.querySelector('form')?.reset()
      } catch {
        setError('通信に失敗しました。')
      }
    })
  }
  function password(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const field = event.currentTarget.querySelector('input')!
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')
    if (busy || !action) return
    if (action === 'disable' && !confirm('共有パスワードを無効にしますか？')) return
    const form = new FormData()
    form.set('owner', String(uid))
    form.set('action', action)
    form.set('password', action === 'disable' ? '' : field.value)
    field.value = ''
    notify('')
    setError('')
    start(async () => {
      try {
        const result = await postShared('/api/account/common-password', form)
        if (result.error) {
          setError(result.error)
          return
        }
        notify(action === 'disable' ? '無効にしました。' : '設定しました。')
        router.refresh()
      } catch {
        setError('設定結果を確認できません。')
      }
    })
  }
  return (
    <>
      <button className="settings" onClick={() => open('buttons')}>
        <Keyboard />
        ショートカット
      </button>
      <button className="settings" onClick={() => open('permissions')}>
        <Users />
        編集権限
      </button>
      <dialog
        className="editor management"
        ref={dialog}
        aria-labelledby="management-title"
        onCancel={(e) => {
          if (busy) e.preventDefault()
        }}
        onClose={() => {
          const f = dialog.current?.querySelector<HTMLInputElement>('input[type=password]')
          if (f) f.value = ''
        }}
      >
        <div className="treeHead">
          <h2 id="management-title">{tab === 'buttons' ? 'ショートカット' : '編集権限'}</h2>
          <button disabled={busy} aria-label="閉じる" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        <fieldset disabled={busy} className="panel">
          {incoming.length ? (
            <ImportPreview
              entries={incoming}
              current={board.shortcuts ?? []}
              close={() => {
                setIncoming([])
                setError('')
              }}
              save={({ additions, conflicts }, overwrite) => {
                const updates = overwrite
                  ? conflicts.map(({ item, previous }) => ({
                      ...item,
                      shortcut_id: previous.shortcut_id,
                      updated_at: previous.updated_at,
                    }))
                  : []
                const form = new FormData()
                form.set('game', String(board.gameId))
                form.set('items', JSON.stringify([...updates, ...additions]))
                submit('import', form)
              }}
            />
          ) : tab === 'buttons' ? (
            <>
              {board.gameId && !selected && !copying && !title && !word && (
                <TransferButtons gameId={board.gameId} groups={groups} onFile={setIncoming} />
              )}
              <form
                key={copying ? 'copy' : (selected?.shortcut_id ?? 'new')}
                onSubmit={(e) => {
                  e.preventDefault()
                  submit(selected ? 'update' : 'create', new FormData(e.currentTarget), selected)
                }}
              >
                {copying && (
                  <small role="status">複製中です。追加しても元のショートカットは変わりません。</small>
                )}
                <div className="fields">
                  <label>
                    ボタン名
                    <input
                      name="title"
                      maxLength={50}
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      autoFocus={copying}
                    />
                  </label>
                  <div>
                    <label>
                      {newGroup ? '新しいグループ名' : 'グループ'}
                      {newGroup ? (
                        <input name="group" required maxLength={50} autoFocus />
                      ) : (
                        <select name="group" value={group} onChange={(e) => setGroup(e.target.value)}>
                          {Array.from(candidates, (name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                        </select>
                      )}
                    </label>
                    <button type="button" className="groupToggle" onClick={() => setNewGroup(!newGroup)}>
                      {newGroup ? '既存のグループから選択' : '＋ 新しいグループを追加'}
                    </button>
                  </div>
                </div>
                {newGroup && <small>ショートカットを保存すると、グループも同時に追加されます。</small>}
                <label>
                  挿入する文字列
                  <textarea
                    name="word"
                    required
                    maxLength={4000}
                    value={word}
                    onChange={(e) => setWord(e.target.value)}
                    placeholder="([hadou][hp],{name})"
                  />
                </label>
                <small>{'{name}'} は挿入時にボタン名に置き換わります。</small>
                {word && (
                  <div className="preview">
                    <Commands
                      input={expandShortcut(word, title.trim())}
                      dict={dictionary(board.entries)}
                    />
                  </div>
                )}
                <div className="formActions">
                  {(selected || copying) && (
                    <button type="button" onClick={() => choose()}>
                      キャンセル
                    </button>
                  )}
                  <button className="share">{selected ? '変更を保存' : 'ショートカットを追加'}</button>
                </div>
              </form>
              <small>登録内容は公開されます。変更や削除は入力済みのコンボに影響しません。</small>
              {Array.from(groups, ([name, list]) => (
                <section key={name}>
                  <h3>{name}</h3>
                  {!list.length && <small>未登録</small>}
                  {list.map((item, i) => (
                    <div className="manageRow" key={item.shortcut_id}>
                      <button onClick={() => choose(item)} aria-label={item.title + 'を変更'}>
                        {item.title} <small>編集</small>
                      </button>
                      <button
                        type="button"
                        onClick={() => choose(item, 'copy')}
                        aria-label={item.title + 'を複製'}
                      >
                        複製
                      </button>
                      <button
                        aria-label={item.title + 'を上へ'}
                        disabled={!i}
                        onClick={() => submit('order', undefined, item, list[i - 1].shortcut_id)}
                      >
                        <ArrowUp />
                      </button>
                      <button
                        aria-label={item.title + 'を下へ'}
                        disabled={i === list.length - 1}
                        onClick={() => submit('order', undefined, item, list[i + 1].shortcut_id)}
                      >
                        <ArrowDown />
                      </button>
                      <button
                        className="remove"
                        onClick={() => {
                          if (confirm('「' + item.title + '」を削除しますか？'))
                            submit('delete', undefined, item)
                        }}
                      >
                        削除
                      </button>
                    </div>
                  ))}
                </section>
              ))}
            </>
          ) : (
            <>
              <small>
                登録済みのユーザーに、ツリーとコンボの編集・削除を許可します。ページ設定と権限管理は所有者専用です。
              </small>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const form = new FormData(e.currentTarget)
                  if (confirm('UID ' + form.get('editor') + ' に編集権限を付与しますか？'))
                    submit('grant', form)
                }}
              >
                <label>
                  編集者の公開UID
                  <input
                    name="editor"
                    inputMode="numeric"
                    pattern="[1-9][0-9]*"
                    maxLength={16}
                    required
                  />
                </label>
                <button className="share">編集権限を付与</button>
              </form>
              <section>
                <h3>編集者</h3>
                {!editors ? (
                  <p>取得に失敗しました。再読み込みしてください。</p>
                ) : !editors.length ? (
                  <small>未登録</small>
                ) : (
                  editors.map((id) => (
                    <div key={id} className="manageRow">
                      <a href={'/?id=' + id} target="_blank" rel="noopener noreferrer">
                        UID {id}
                      </a>
                      <button
                        className="remove"
                        onClick={() => {
                          if (confirm('UID ' + id + ' の編集権限を取り消しますか？')) {
                            const f = new FormData()
                            f.set('editor', String(id))
                            submit('revoke', f)
                          }
                        }}
                      >
                        取り消す
                      </button>
                    </div>
                  ))
                )}
              </section>
              {shared && (
                <form onSubmit={password}>
                  <h3>共有パスワード</h3>
                  <small>
                    知っている人はログインせずに編集・削除できます。変更・無効化すると、すべての端末でこのページの共有編集の記憶も解除されます。
                  </small>
                  <label>
                    新しいパスワード（8文字以上）
                    <input type="password" minLength={8} required autoComplete="new-password" />
                  </label>
                  <div className="formActions">
                    <button className="share" value="set">
                      設定・変更
                    </button>
                    <button className="quiet" value="disable" formNoValidate>
                      無効にする
                    </button>
                  </div>
                  <output>{message}</output>
                </form>
              )}
            </>
          )}
          {error && <div role="alert">{error}</div>}
        </fieldset>
      </dialog>
    </>
  )
}
