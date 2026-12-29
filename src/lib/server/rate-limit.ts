import { createHmac } from 'node:crypto'
import { isIP } from 'node:net'

// 本番はVercel直結専用。開発時は転送ヘッダーを信用しない。
export function ipKey(headers: Headers, local: boolean, secret: string) {
  const ip = local ? '127.0.0.1' : headers.get('x-vercel-forwarded-for')
  if (!ip || !isIP(ip) || !secret) throw Error('IP unavailable')
  const address = isIP(ip) === 6 ? new URL('http://[' + ip + ']').hostname : ip
  return createHmac('sha256', secret)
    .update('comboard:guest-ip:' + address)
    .digest('hex')
}

export function limitResponse(seconds: number | null, failed: boolean) {
  if (failed || seconds === null || !Number.isSafeInteger(seconds) || seconds < 0)
    throw Error('Rate limit unavailable')
  if (!seconds) return null
  return Response.json(
    { error: `操作回数が上限に達しました。${seconds}秒後にもう一度お試しください。` },
    { status: 429, headers: { 'Retry-After': String(seconds), 'Cache-Control': 'private, no-store' } },
  )
}
