import { NextResponse } from 'next/server'
import { authClient } from '../../../lib/auth'
import { configuredEndpoints } from '../../../lib/endpoints'

export async function GET(request: Request) {
  const urls = configuredEndpoints()
  if (!urls) return new Response(null, { status: 503 })
  const code = new URL(request.url).searchParams.get('code')
  const client = await authClient(true)
  let target = '/account?error=auth'
  if (client && code) {
    const { error } = await client.auth.exchangeCodeForSession(code)
    if (!error) target = '/account'
  }
  return NextResponse.redirect(urls.site + target, {
    headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  })
}
