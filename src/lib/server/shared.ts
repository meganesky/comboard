import 'server-only'
import { hash, verify } from './password'
import { localLimiter } from './local-limit'

import { createClient } from '@supabase/supabase-js'
import { localApi, type AppDatabase } from '../auth'
import { InvalidInput } from '../edits'
import { readPost } from '../shared-request'

const allow = localLimiter()

export type SharedPolicy = {
  hash: (password: string) => Promise<string>
  verify: (encoded: string, password: string) => Promise<boolean>
  allow: (scope: 'settings' | 'guest', owner?: number) => boolean
  validLength: (password: string) => boolean
}

// 許可されたハッシュ方式と試行制限が揃った場合のみ有効化する。
export function sharedPolicy(): SharedPolicy | null {
  if (
    process.env.NODE_ENV !== 'development' ||
    process.env.COMBOARD_LOCAL_SHARED !== '1' ||
    !process.env.COMBOARD_SECRET_KEY?.startsWith('sb_secret_')
  )
    return null
  return { hash, verify, allow, validLength: (value) => Buffer.byteLength(value) <= 1024 }
}

export function service() {
  const key = process.env.COMBOARD_SECRET_KEY
  if (!key?.startsWith('sb_secret_')) throw new Error('Unavailable')
  return createClient<AppDatabase>(localApi, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (url, init) => fetch(url, { ...init, redirect: 'error', cache: 'no-store' }) },
  })
}

export function result(status: number, error?: string, created?: number) {
  return Response.json({ error, created }, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

export async function sharedPost(
  request: Request,
  scope: 'guest' | 'settings',
  handler: (form: FormData, password: string, policy: SharedPolicy) => Promise<Response>,
) {
  try {
    const policy = sharedPolicy()
    if (!policy) return result(503, '共有編集は停止中です。')
    if (request.headers.get('x-forwarded-proto') !== 'https')
      return result(403, 'HTTPSで接続してください。')
    const form = await readPost(request, 'https://127.0.0.1:3443', scope === 'settings' ? 4096 : 65536)
    const password = form.get('password')
    form.delete('password')
    const disable = scope === 'settings' && form.get('action') === 'disable'
    if (
      typeof password !== 'string' ||
      (!disable &&
        (!password.isWellFormed() ||
          password.includes('\0') ||
          Array.from(password).length < 8 ||
          !policy.validLength(password)))
    )
      throw new InvalidInput()
    if (!policy.allow(scope)) return result(429, '時間をおいて再試行してください。')
    return await handler(form, password, policy)
  } catch (e) {
    return e instanceof InvalidInput
      ? result(400, '入力内容を確認してください。')
      : result(503, '共有編集を利用できません。')
  }
}
