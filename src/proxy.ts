import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { configuredEndpoints } from './lib/endpoints'
import { cookieOptions } from './lib/auth'

export async function proxy(request: NextRequest) {
  const key = process.env.COMBOARD_PUBLISHABLE_KEY
  const urls = configuredEndpoints()
  if (
    !urls ||
    !key?.startsWith('sb_publishable_') ||
    !request.cookies.getAll().some((c) => c.name.startsWith('sb-'))
  )
    return NextResponse.next()
  let response = NextResponse.next({ request })
  const client = createServerClient(urls.api, key, {
    cookieOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(values) {
        for (const { name, value } of values) request.cookies.set(name, value)
        response = NextResponse.next({ request })
        for (const { name, value, options } of values)
          response.cookies.set(name, value, { ...options, ...cookieOptions })
      },
    },
  })
  await client.auth.getClaims()
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}
export const config = { matcher: ['/', '/account'] }
