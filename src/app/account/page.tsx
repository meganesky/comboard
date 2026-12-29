import { accountStatus, authClient } from '../../lib/auth'
import { configuredEndpoints } from '../../lib/endpoints'
import { headers } from 'next/headers'
import { login, logout, register, disable } from './actions'

function UserName() {
  return (
    <label>
      公開ユーザー名（1〜30文字）
      <input name="user_name" required autoComplete="off" />
      <small>登録後は変更できません。退会後も同じ名前は使用できません。</small>
    </label>
  )
}

async function accountContent() {
  const client = await authClient()
  const urls = configuredEndpoints()
  if (!urls || (!client && process.env.NODE_ENV === 'production'))
    return <p>現在ログインを利用できません。</p>
  if (!client) return <p>ログインにはローカルSupabaseと npm run dev:local が必要です。</p>
  const status = await accountStatus()
  if (!status) {
    if ((await headers()).get('host') !== new URL(urls.site).host)
      return <a href={urls.site + '/account'}>ログイン用のURLに移動</a>
    const response = await fetch(urls.api + '/auth/v1/settings', {
      headers: { apikey: process.env.COMBOARD_PUBLISHABLE_KEY! },
      cache: 'no-store',
      redirect: 'error',
    })
    const enabled = response.ok && (await response.json()).external?.google === true
    return (
      <>
        <p>ログインすると、自分の公開ページを作成してコンボを編集できます。</p>
        <form action={login}>
          <button className="share" disabled={!enabled}>
            Googleでログイン
          </button>
        </form>
        {!enabled && <p role="status">現在Googleログインを利用できません。</p>}
      </>
    )
  }
  const exit = (
    <form action={logout}>
      <button className="quiet">ログアウト</button>
    </form>
  )
  if (status.status === 'disabled')
    return (
      <>
        <p>このアカウントは停止中です。再登録はできません。</p>
        {exit}
      </>
    )
  if (status.status === 'active') {
    const { data: account } = await client
      .from('user_accounts')
      .select('user_name,game_id')
      .eq('uid', status.uid)
      .single()
    if (!account) throw Error('Account unavailable')
    if (account.user_name === null)
      return (
        <>
          <form action={register}>
            <h2>ユーザー名を設定</h2>
            <input type="hidden" name="game" value={account.game_id} />
            <UserName />
            <button className="share">ユーザー名を確定</button>
          </form>
          {exit}
        </>
      )
    return (
      <>
        <p>ユーザー名　{account.user_name}</p>
        <p>公開UID　{status.uid}</p>
        <a className="share" href={'/?id=' + status.uid}>
          自分のページを開く
        </a>
        {exit}
        <details>
          <summary>アカウントの削除</summary>
          <form action={disable}>
            <p>公開ページと編集権限が無効になります。自分での復元や再登録はできません。</p>
            <label>
              確認のため「削除」と入力
              <input name="confirm" required pattern="削除" autoComplete="off" />
            </label>
            <button className="danger">アカウントを削除</button>
          </form>
        </details>
      </>
    )
  }
  const { data: games, error } = await client
    .from('game_master')
    .select('game_id,game_name')
    .order('game_id')
  return (
    <>
      <form action={register}>
        <h2>公開ページを作成</h2>
        <p>登録後にゲームは変更できません。ページは誰でも閲覧できます。</p>
        <UserName />
        <label>
          ゲーム
          <select name="game" required>
            {games?.map((g) => (
              <option key={g.game_id} value={g.game_id}>
                {g.game_name}
              </option>
            ))}
          </select>
        </label>
        {error && <p>ゲームを取得できませんでした。</p>}
        <button className="share" disabled={!games?.length}>
          登録してページを作成
        </button>
      </form>
      {exit}
    </>
  )
}

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const { error } = await searchParams
  let content
  try {
    content = await accountContent()
  } catch {
    content = <p>アカウントを確認できませんでした。接続状態をご確認ください。</p>
  }
  return (
    <main className="account panel">
      <a href="/">← ComBoard</a>
      <h1>アカウント</h1>
      {error && (
        <p role="alert">
          {error === 'taken'
            ? 'このユーザー名は使用できません。別の名前を入力してください。'
            : error === 'name'
              ? '前後の空白を除いて1〜30文字で入力してください。'
              : error === 'confirm'
                ? '確認の入力を確認してください。'
                : error === 'game'
                  ? '登録できませんでした。ゲームを選び直してください。'
                  : '認証できませんでした。もう一度お試しください。'}
        </p>
      )}
      {content}
    </main>
  )
}
