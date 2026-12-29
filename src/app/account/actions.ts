'use server'
import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { authClient, signedIn } from '../../lib/auth'
import { configuredEndpoints } from '../../lib/endpoints'
import { pageId } from '../../lib/board'

export async function login() {
  const client = await authClient(true)
  const urls = configuredEndpoints()
  if (!urls || !client || (await headers()).get('origin') !== urls.site) redirect('/account?error=host')
  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: urls.site + '/auth/callback', skipBrowserRedirect: true },
  })
  if (error || !data.url) redirect('/account?error=auth')
  redirect(data.url)
}

export async function logout() {
  const client = await authClient(true)
  if (client && (await client.auth.signOut({ scope: 'local' })).error) redirect('/account?error=auth')
  redirect('/')
}

export async function register(form: FormData) {
  const client = await signedIn(true)
  if (!client) redirect('/account?error=auth')
  const id = pageId(String(form.get('game')))
  if (!id) redirect('/account?error=game')
  const name = String(form.get('user_name') ?? '').trim()
  if (!name || Array.from(name).length > 30) redirect('/account?error=name')
  const { data, error } = await client.rpc('register_account', { p_game_id: id, p_user_name: name })
  if (error?.code === '23505') redirect('/account?error=taken')
  if (error?.message === 'INVALID_NAME') redirect('/account?error=name')
  if (error || !Number.isSafeInteger(data)) redirect('/account?error=game')
  redirect('/?id=' + data)
}

export async function disable(form: FormData) {
  const client = await signedIn(true)
  if (!client || form.get('confirm') !== '削除') redirect('/account?error=confirm')
  const { error } = await client.rpc('delete_account')
  if (error) redirect('/account?error=auth')
  redirect('/account')
}
