import Markdown from 'react-markdown'
import { makeTree, pageId, type Board } from '../lib/board'
import { demo } from '../lib/demo'
import { loadBoard } from '../lib/load'
import { accountStatus, signedIn } from '../lib/auth'
import { sharedPolicy } from '../lib/server/shared'
import { sessionExpiry } from '../lib/server/shared-session'
import Viewer from './viewer'

function Unavailable({ failed = false }) {
  return (
    <main className="notice">
      <strong>ComBoard</strong>
      <h1>{failed ? 'ページを読み込めませんでした' : 'ページが見つかりません'}</h1>
      <p>{failed ? 'ローカルDBの起動状態と接続設定をご確認ください。' : '公開URLをご確認ください。'}</p>
      <a href="/">サンプルを見る</a>
    </main>
  )
}

// RLSは有効な当事者だけを返す。所有者以外には他の編集者のUIDを渡さない。
async function access(uid: number, actor: number) {
  const db = await signedIn()
  if (!db) return null
  const owner = actor === uid
  const editors: number[] = []
  for (let offset = 0; ; offset += 500) {
    const query = db.from('user_permissions').select('editor_id').eq('owner_id', uid).order('editor_id')
    const { data, error } = await (owner
      ? query.range(offset, offset + 499)
      : query.eq('editor_id', actor))
    if (error) return null
    if (!owner) return { delegated: data.length > 0, editors: [] }
    editors.push(...data.map((row) => row.editor_id).filter(Number.isSafeInteger))
    if (data.length < 500) return { delegated: false, editors }
  }
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ id?: string | string[] }>
}) {
  const { id } = await searchParams
  let board: Board | null = demo
  if (id !== undefined) {
    const uid = pageId(id)
    if (!uid) return <Unavailable />
    try {
      board = await loadBoard(uid)
      if (board) makeTree(board.nodes, board.combos)
    } catch {
      return <Unavailable failed />
    }
    if (!board) return <Unavailable />
  }
  // 認証の確認に失敗した場合も公開閲覧は継続する。
  const status = await accountStatus().catch(() => null)
  const owner = status?.status === 'active' && String(status.uid) === id
  const uid = id === undefined ? null : pageId(id)
  const permissions =
    uid && status?.status === 'active' ? await access(uid, status.uid).catch(() => null) : null
  const shared = !!uid && !!sharedPolicy()
  const expires = shared && uid ? await sessionExpiry(uid).catch(() => null) : null
  return (
    <Viewer
      shared={shared}
      sharedExpiry={expires}
      uid={uid}
      delegated={!!permissions?.delegated}
      editors={permissions?.editors}
      owner={owner}
      signed={!!status}
      canPost={status?.status === 'active'}
      key={String(id)}
      board={board}
      sample={id === undefined}
    >
      {[board.account.page_desc, board.account.header_str].map((content, i) => (
        <Markdown
          key={i}
          skipHtml
          allowedElements={['p', 'em', 'strong', 'a', 'ul', 'ol', 'li', 'code', 'br']}
          unwrapDisallowed
          components={{
            a: ({ href, children }) =>
              href && /^https?:\/\//i.test(href) ? (
                <a href={href} target="_blank" rel="noopener noreferrer">
                  {children}
                </a>
              ) : (
                <>{children}</>
              ),
          }}
        >
          {content}
        </Markdown>
      ))}
    </Viewer>
  )
}
