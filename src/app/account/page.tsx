import { accountStatus, authClient, localApp, localApi } from '../../lib/auth'
import { headers } from 'next/headers'
import { login, logout, register, disable } from './actions'

async function accountContent() {
  const client = await authClient()
  if (!client) return <p>ログインにはローカルSupabaseと npm run dev:local が必要です。</p>
  const status = await accountStatus()
  if (!status) {
    if ((await headers()).get('host') !== new URL(localApp).host)
      return <a href={localApp + '/account'}>ログイン用のローカルURLに移動</a>
    const response = await fetch(localApi + '/auth/v1/settings', {
      headers: { apikey: process.env.COMBOARD_PUBLISHABLE_KEY! },
      cache: 'no-store',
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
        {!enabled && (
          <p role="status">
            このローカル環境ではGoogleログインが未設定です。設定方法はREADMEをご覧ください。
          </p>
        )}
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
  if (status.status === 'active')
    return (
      <>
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
  const { data: games, error } = await client
    .from('game_master')
    .select('game_id,game_name')
    .order('game_id')
  return (
    <>
      <form action={register}>
        <h2>公開ページを作成</h2>
        <p>登録後にゲームは変更できません。ページは誰でも閲覧できます。</p>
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
          {error === 'confirm'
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
