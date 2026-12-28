import { NextResponse } from 'next/server'
import { authClient, localApp } from '../../../lib/auth'

export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get('code')
  const client = await authClient(true)
  let target = '/account?error=auth'
  if (client && code) {
    const { error } = await client.auth.exchangeCodeForSession(code)
    if (!error) target = '/account'
  }
  return NextResponse.redirect(localApp + target, {
    headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  })
}
