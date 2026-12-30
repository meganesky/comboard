import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import { service } from './shared'

const cookieName = (owner: number) => '__Host-comboard_edit_' + owner
const lifetime = 7 * 24 * 60 * 60
const tokenHash = (value: string) => createHash('sha256').update(value).digest('hex')

export function newSession() {
  const token = randomBytes(32).toString('hex')
  return { token, hash: tokenHash(token) }
}

export async function sessionHash(owner: number) {
  const token = (await cookies()).get(cookieName(owner))?.value
  return token && /^[0-9a-f]{64}$/.test(token) ? tokenHash(token) : null
}

export async function setSession(owner: number, token: string | null) {
  const jar = await cookies()
  jar.set(cookieName(owner), token ?? '', {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: token ? lifetime : 0,
  })
}

// 画面へ渡す情報は失効時刻だけ。編集の可否はDBで毎回判定する。
export async function sessionExpiry(owner: number) {
  const hash = await sessionHash(owner)
  if (!hash) return null
  const { data, error } = await service().rpc('guest_session_expiry', {
    p_owner: owner,
    p_token_hash: hash,
  })
  if (error || !data) return null
  const expiry = Date.parse(data)
  return Number.isFinite(expiry) ? expiry : null
}
