import 'server-only'
import { hash, verify } from './password'
import { ipKey, limitResponse } from './rate-limit'
import { configuredEndpoints } from '../endpoints'

import { createClient } from '@supabase/supabase-js'
import type { AppDatabase } from '../auth'
import { InvalidInput } from '../edits'
import { readPost } from '../shared-request'

type SharedPolicy = {
  hash: typeof hash
  verify: typeof verify
  origin: string
}

export function sharedPolicy(): SharedPolicy | null {
  const urls = configuredEndpoints()
  if (!urls || !process.env.COMBOARD_SECRET_KEY?.startsWith('sb_secret_')) return null
  if (process.env.NODE_ENV === 'development' && process.env.COMBOARD_LOCAL_SHARED === '1')
    return { hash, verify, origin: 'https://127.0.0.1:3443' }
  if (
    process.env.NODE_ENV !== 'production' ||
    process.env.VERCEL !== '1' ||
    process.env.VERCEL_ENV !== 'production' ||
    process.env.COMBOARD_SHARED_ENABLED !== '1' ||
    !/^[a-f0-9]{64}$/.test(process.env.COMBOARD_RATE_SECRET ?? '')
  )
    return null
  return { hash, verify, origin: urls.site }
}

export async function checkLimit(request: Request, action: 'guest' | 'settings', owner: number) {
  const local = process.env.NODE_ENV === 'development'
  const secret = local ? process.env.COMBOARD_SECRET_KEY : process.env.COMBOARD_RATE_SECRET
  const { data, error } = await service().rpc('consume_rate_limit', {
    p_action: action,
    p_owner_id: owner,
    p_ip_key: action === 'guest' ? ipKey(request.headers, local, secret ?? '') : '',
  })
  return limitResponse(data, !!error)
}

export function service() {
  const key = process.env.COMBOARD_SECRET_KEY
  const urls = configuredEndpoints()
  if (!sharedPolicy() || !key || !urls) throw new Error('Unavailable')
  return createClient<AppDatabase>(urls.api, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (url, init) => fetch(url, { ...init, redirect: 'error', cache: 'no-store' }) },
  })
}

export function result(status: number, error?: string, created?: number) {
  return Response.json({ error, created }, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

export async function sharedPost(
  request: Request,
  scope: 'guest' | 'settings' | 'revoke',
  handler: (form: FormData, password: string, policy: SharedPolicy) => Promise<Response>,
) {
  try {
    const policy = sharedPolicy()
    if (!policy) return result(503, '共有編集は停止中です。')
    if (request.headers.get('x-forwarded-proto') !== 'https')
      return result(403, 'HTTPSで接続してください。')
    const form = await readPost(request, policy.origin, scope === 'guest' ? 65536 : 4096)
    const password = form.get('password')
    form.delete('password')
    if (scope === 'revoke' || (scope === 'guest' && form.get('session') === '1')) {
      if (password !== null || form.has('remember')) throw new InvalidInput()
      return await handler(form, '', policy)
    }
    const disable = scope === 'settings' && form.get('action') === 'disable'
    if (
      typeof password !== 'string' ||
      (!disable &&
        (!password.isWellFormed() ||
          password.includes('\0') ||
          Array.from(password).length < 8 ||
          Buffer.byteLength(password) > 1024))
    )
      throw new InvalidInput()
    return await handler(form, password, policy)
  } catch (e) {
    return e instanceof InvalidInput
      ? result(400, '入力内容を確認してください。')
      : result(503, '共有編集を利用できません。')
  }
}
