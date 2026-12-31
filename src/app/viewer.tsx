'use client'

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from 'react'
import {
  BookOpen,
  Download,
  Upload,
  UserRound,
  Plus,
  Settings,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Folder,
  FolderOpen,
  Gamepad2,
  GitFork,
  Layers,
  Link2,
  MessageSquareText,
  Search,
  X,
  Zap,
} from 'lucide-react'
import { authorName, dictionary, inherit, makeTree, type Board } from '../lib/board'
import { PromptCopy } from './prompt-copy'
import { promptSections } from '../lib/combo-file'
import { ComboTransfer, type Transfer } from './combo-transfer'
import { Management } from './management'
import { Comments } from './comments'
import { Editor, RecordActions, type EditorRequest } from './editor'
import { Commands } from './commands'
import { useRouter } from 'next/navigation'
import { postShared } from '../lib/shared-client'

function CopyButton({ value }: { value?: string }) {
  const [state, set] = useState('')
  const label = value === undefined ? 'URLをコピー' : 'コマンドをコピー'
  async function copy() {
    const data = value ?? location.href
    try {
      await navigator.clipboard.writeText(data)
      set('コピーしました')
      setTimeout(() => set(''), 1800)
    } catch {
      window.prompt('コピーする内容', data)
    }
  }
  return (
    <button
      className={value === undefined ? 'share' : 'copy'}
      onClick={copy}
      title={state || label}
      aria-label={state || label}
    >
      {state ? <Check /> : value === undefined ? <Link2 /> : <Copy />}
      {value === undefined && <span>{state || '共有'}</span>}
    </button>
  )
}

export default function Viewer({
  board,
  children,
  sample,
  owner,
  uid,
  delegated,
  editors,
  shared,
  sharedExpiry,
  signed,
  canPost,
}: {
  board: Board
  children: ReactNode
  shared: boolean
  sharedExpiry: number | null
  uid: number | null
  delegated: boolean
  editors?: number[]
  owner: boolean
  signed: boolean
  canPost: boolean
  sample: boolean
}) {
  const author = authorName(board.account.user_name, uid)
  const guest = shared && !owner && !delegated
  const router = useRouter()
  const [ended, setEnded] = useState<number | null>(null)
  const [releasing, release] = useTransition()
  const [releaseError, setReleaseError] = useState('')
  const remembered = sharedExpiry !== null && ended !== sharedExpiry
  useEffect(() => {
    if (!sharedExpiry) return
    const timer = setTimeout(() => setEnded(sharedExpiry), Math.max(0, sharedExpiry - Date.now()))
    return () => clearTimeout(timer)
  }, [sharedExpiry])
  function endSession() {
    setEnded(sharedExpiry)
    setReleaseError('')
    router.refresh()
  }
  function revoke() {
    if (!uid || releasing) return
    const form = new FormData()
    form.set('owner', String(uid))
    release(async () => {
      try {
        const result = await postShared('/api/guest/revoke', form)
        if (result.error) setReleaseError(result.error)
        else endSession()
      } catch {
        setReleaseError('解除結果を確認できません。再読み込みして確認してください。')
      }
    })
  }
  const sessionOwner = guest && remembered && uid ? uid : undefined
  const canEdit = owner || delegated || guest
  const tree = useMemo(() => makeTree(board.nodes, board.combos), [board])
  const dict = useMemo(() => dictionary(board.entries), [board])
  const root = tree.order[0]
  const initial = tree.order.find((n) => tree.items.has(n.node_id)) ?? root
  const [transfer, setTransfer] = useState<Transfer>()
  const [editor, setEditor] = useState<EditorRequest | null>(null)
  const [selectedId, select] = useState(initial.node_id)
  const id = tree.depth.has(selectedId) ? selectedId : root.node_id
  const [opened, expand] = useState(() => new Set(tree.path(initial.node_id).map((n) => n.node_id)))
  const [mobile, setMobile] = useState(false)
  const [query, search] = useState('')
  const [aiGuide, setAiGuide] = useState(false)
  const guide = useRef<HTMLDialogElement>(null)
  const current = useMemo(() => tree.path(id), [tree, id])
  const node = current.at(-1)!
  const siblings = tree.children.get(node.parent_id) ?? []
  const position = siblings.indexOf(node)
  const title = node.title
  const keyword = query.trim().toLowerCase()
  const showSubfolders = !keyword && tree.children.has(id)
  const branches = tree.order.filter((n) => tree.children.has(n.node_id) && n !== root)
  const all = branches.every((n) => opened.has(n.node_id))
  function pick(next: number, parent?: number) {
    const top = document.querySelector('.workspace')?.getBoundingClientRect().top
    if (top !== undefined && top < 0) window.scrollBy(0, top - 16)
    select(next)
    search('')
    setMobile(false)
    expand(new Set([...opened, id, ...tree.path(parent ?? next).map((n) => n.node_id)]))
  }
  const rows = useMemo(
    () =>
      (keyword ? tree.order : [current.at(-1)!])
        .flatMap((n) => {
          const path = tree.path(n.node_id)
          return (tree.items.get(n.node_id) ?? []).map((combo) => ({
            combo,
            path,
            input: inherit(path, combo.combo_text),
          }))
        })
        .filter(
          ({ combo, path, input }) =>
            !keyword ||
            [combo.title, combo.description, input, ...path.map((n) => n.title)].some((s) =>
              s?.toLowerCase().includes(keyword),
            ),
        ),
    [keyword, tree, current],
  )
  const visible = new Set([root.node_id])
  return (
    <>
      <header>
        <div className="shell flex items-center justify-between">
          <div className="brand">
            <svg width="38" height="34" viewBox="0 0 38 34" aria-hidden="true">
              <path fill="#2365ea" d="M1 4H11L21 17 11 30H1L11 17Z" />
              <path fill="#5798ff" d="M16 4H26L36 17 26 30H16L26 17Z" />
            </svg>
            ComBoard
          </div>
          <div className="flex items-center gap-3 sm:gap-6">
            <button onClick={() => guide.current?.showModal()}>
              <BookOpen />
              コマンド表
            </button>
            <CopyButton />
            <a className="accountLink" href="/account" aria-label={signed ? 'アカウント' : 'ログイン'}>
              <UserRound />
              <span>{signed ? 'アカウント' : 'ログイン'}</span>
            </a>
          </div>
        </div>
      </header>
      <main className="shell">
        <section className="hero">
          <div className="game">
            <Gamepad2 />
            {board.game}
            {sample && <span>サンプル</span>}
          </div>
          <h1>{board.account.page_title}</h1>
          {author && <div style={{ overflowWrap: 'anywhere' }}>作成者　{author}</div>}
          {remembered && (
            <div className="managementBar">
              <strong>{guest ? '共有編集中' : 'この端末に共有編集を記憶中'}</strong>
              <button className="settings" disabled={releasing} onClick={revoke}>
                この端末の共有編集を解除
              </button>
              {releaseError && <small role="alert">{releaseError}</small>}
            </div>
          )}
          {delegated && <small>編集権限があります</small>}
          {owner && uid && (
            <div className="managementBar">
              <button className="settings" onClick={() => setEditor({ mode: 'settings' })}>
                <Settings />
                ページ設定
              </button>
              <Management shared={shared} uid={uid} editors={editors} board={board} />
            </div>
          )}
          <div className="description">{children}</div>
        </section>
        <div className="workspace">
          <button className="mobile" aria-expanded={mobile} onClick={() => setMobile(!mobile)}>
            <GitFork />
            コンボツリー
            <ChevronDown />
          </button>
          <aside className={mobile ? 'show' : ''}>
            <div className="treeHead">
              <h2>
                <GitFork />
                コンボツリー
              </h2>
              <button
                title={all ? 'すべて折りたたむ' : 'すべて展開'}
                aria-label={all ? 'すべて折りたたむ' : 'すべて展開'}
                onClick={() => expand(new Set(all ? [] : branches.map((n) => n.node_id)))}
              >
                {all ? <ChevronsDownUp /> : <ChevronsUpDown />}
              </button>
            </div>
            <nav aria-label="コンボツリー">
              {tree.order.map((n) => {
                const key = n.node_id
                if (n.parent_id !== null && !visible.has(n.parent_id)) return null
                const nested = tree.children.has(key)
                const open = opened.has(key)
                if (open) visible.add(key)
                const level = tree.depth.get(key) ?? 0
                const selected = key === id && !keyword
                const total = tree.items.get(key)?.length ?? 0
                if (!canEdit && n === root && !total && tree.order.length > 1) return null
                return (
                  <div
                    className={'branch' + (selected ? ' active' : '')}
                    key={key}
                    style={{ paddingLeft: 6 + Math.min(6, Math.max(0, level - 1)) * 17 }}
                  >
                    {nested && n !== root ? (
                      <button
                        className="toggle"
                        aria-label={n.title + (open ? 'を閉じる' : 'を開く')}
                        aria-expanded={open}
                        onClick={() => {
                          const next = new Set(opened)
                          if (open) next.delete(key)
                          else next.add(key)
                          expand(next)
                        }}
                      >
                        {open ? <ChevronDown /> : <ChevronRight />}
                      </button>
                    ) : (
                      <span className="spacer" />
                    )}
                    <button
                      className="pick"
                      onClick={() => pick(key)}
                      aria-current={selected ? 'page' : undefined}
                    >
                      {nested ? open ? <FolderOpen /> : <Folder /> : <Layers />}
                      <span>{n === root && n.title === 'root' ? 'トップ' : n.title}</span>
                      {total > 0 && <small>{total}</small>}
                    </button>
                  </div>
                )
              })}
            </nav>
          </aside>
          <section className="list">
            <div className="toolbar">
              <div className="where">
                {!keyword && current.length > 2 && (
                  <div className="crumb">
                    {current.slice(1, -1).map((n) => (
                      <span key={n.node_id}>
                        <button onClick={() => pick(n.node_id)}>{n.title}</button>
                        <ChevronRight />
                      </span>
                    ))}
                  </div>
                )}
                <h2>
                  {keyword ? '検索結果' : current.length === 1 && title === 'root' ? 'トップ' : title}
                  {(!showSubfolders || rows.length > 0) && <small>{rows.length}件</small>}
                </h2>
              </div>
              <label className="search">
                <Search />
                <input
                  type="search"
                  value={query}
                  placeholder="コンボを検索"
                  aria-label="ページ内のコンボを検索"
                  onChange={(e) => search(e.target.value)}
                />
              </label>
            </div>
            {!keyword && (
              <div className="editBar">
                <button aria-label="項目をエクスポート" onClick={() => setTransfer({ mode: 'export' })}>
                  <Download />
                  エクスポート
                </button>
                {uid && (owner || delegated) && (
                  <button
                    aria-label="コンボをインポート"
                    onClick={() => setTransfer({ mode: 'import', owner: uid })}
                  >
                    <Upload />
                    インポート
                  </button>
                )}
                {canEdit && (
                  <>
                    <RecordActions
                      key={id}
                      node={node}
                      deleteBlocked={!owner && (tree.children.has(id) || tree.items.has(id))}
                      up={siblings[position - 1]?.node_id}
                      down={siblings[position + 1]?.node_id}
                      guest={guest}
                      sessionOwner={sessionOwner}
                      onExpired={endSession}
                      open={setEditor}
                    />
                    <button onClick={() => setEditor({ mode: 'createNode' })}>
                      <Plus />
                      子項目
                    </button>
                    <button className="share" onClick={() => setEditor({ mode: 'createCombo' })}>
                      <Plus />
                      コンボ
                    </button>
                  </>
                )}
              </div>
            )}
            {!rows.length && (
              <div className="empty">
                {keyword ? (
                  '一致するコンボはありません。'
                ) : showSubfolders ? (
                  <>
                    <p>この階層に直接登録されたコンボはありません。</p>
                    <p>下の項目を選んでください。</p>
                  </>
                ) : (
                  'この項目にはまだコンボがありません。'
                )}
                {(keyword || showSubfolders) && (
                  <div>
                    {keyword ? (
                      <button onClick={() => search('')}>検索をクリア</button>
                    ) : (
                      tree.children.get(id)?.map((n) => (
                        <button key={n.node_id} onClick={() => pick(n.node_id)}>
                          {n.title}
                          <ChevronRight />
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
            {rows.map(({ combo, input, path }, i) => (
              <article key={combo.combo_id}>
                {keyword && (
                  <button className="result" onClick={() => pick(combo.node_id)}>
                    {path
                      .slice(path.length > 1 ? 1 : 0)
                      .map((n) => n.title)
                      .join(' / ')}
                    <ChevronRight />
                  </button>
                )}
                <div className="headline">
                  <span className="number">{String(i + 1).padStart(2, '0')}</span>
                  <h3>{combo.title}</h3>
                  <button
                    className="copy"
                    title="このコンボをエクスポート"
                    aria-label={combo.title + 'をエクスポート'}
                    onClick={() => setTransfer({ mode: 'export', combo })}
                  >
                    <Download />
                  </button>
                  {canEdit && !keyword && (
                    <RecordActions
                      node={node}
                      combo={combo}
                      up={rows[i - 1]?.combo.combo_id}
                      down={rows[i + 1]?.combo.combo_id}
                      guest={guest}
                      sessionOwner={sessionOwner}
                      onExpired={endSession}
                      open={setEditor}
                    />
                  )}
                  {combo.damage !== null && (
                    <div className="damage">
                      <Zap />
                      {combo.damage.toLocaleString('ja-JP')}
                      <span>DMG</span>
                    </div>
                  )}
                </div>
                {input && (
                  <div className="sequence">
                    <Commands input={input} dict={dict} />
                    <CopyButton value={input} />
                  </div>
                )}
                {combo.description && (
                  <p className="note">
                    <MessageSquareText />
                    {combo.description}
                  </p>
                )}
                {!sample && <Comments comboId={combo.combo_id} canPost={canPost} />}
              </article>
            ))}
          </section>
        </div>
        {sample && <footer>表示サンプルです。コンボの内容とダメージは架空のものです。</footer>}
      </main>
      {transfer && (
        <ComboTransfer
          transfer={transfer}
          board={board}
          tree={tree}
          id={transfer.mode === 'export' && transfer.combo ? transfer.combo.node_id : id}
          close={() => setTransfer(undefined)}
        />
      )}
      {canEdit && editor && (
        <Editor
          {...editor}
          owner={owner}
          guestOwner={guest && uid ? uid : undefined}
          remembered={remembered}
          onExpired={endSession}
          node={current.at(-1)!}
          board={board}
          tree={tree}
          dict={dict}
          close={() => setEditor(null)}
          pick={pick}
        />
      )}
      <dialog ref={guide} aria-labelledby="guide-title" onClose={() => setAiGuide(false)}>
        <div className="treeHead">
          <h2 id="guide-title">
            <BookOpen />
            コマンド表
          </h2>
          <button aria-label="閉じる" onClick={() => guide.current?.close()}>
            <X />
          </button>
        </div>
        <div className="guideSwitch" role="group" aria-label="表示内容">
          <button aria-pressed={!aiGuide} onClick={() => setAiGuide(false)}>
            コマンド一覧
          </button>
          <button aria-pressed={aiGuide} onClick={() => setAiGuide(true)}>
            AI向け出力仕様
          </button>
        </div>
        {aiGuide ? (
          <div className="panel aiGuide">
            <p>
              説明文をコピーして、作りたいコンボの条件と一緒にAIに渡してください。返ってきたJSONは「インポート」に貼り付けて確認できます。
            </p>
            <PromptCopy board={board} />
            {promptSections(board).map(({ title, body }) => (
              <details key={title}>
                <summary>{title}</summary>
                <pre>{body}</pre>
              </details>
            ))}
          </div>
        ) : (
          <>
            <p>
              右向き基準。青は溜め、赤は入力方向です。<code>&gt;</code> は区切り、<code>[lp+lk]</code>{' '}
              は同時押しの例です。
            </p>
            <div className="legend">
              {[...Array.from(dict.keys(), (k) => '[' + k + ']'), '>', '[lp+lk]'].map((input) => (
                <div key={input}>
                  <Commands input={input} dict={dict} />
                  <code>{input}</code>
                </div>
              ))}
            </div>
          </>
        )}
      </dialog>
    </>
  )
}
