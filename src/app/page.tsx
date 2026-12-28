import Markdown from 'react-markdown'
import { makeTree, pageId, type Board } from '../lib/board'
import { demo } from '../lib/demo'
import { loadBoard } from '../lib/load'
import { accountStatus } from '../lib/auth'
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
  return (
    <Viewer owner={owner} signed={!!status} key={String(id)} board={board} sample={id === undefined}>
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
