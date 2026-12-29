import { execFileSync } from 'node:child_process'
import { createServerClient } from '@supabase/ssr'
export const api = 'http://127.0.0.1:54321',
  url = 'http://127.0.0.1:3000'
const key = execFileSync('node_modules/.bin/supabase', ['status', '-o', 'env'], {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'ignore'],
}).match(/^PUBLISHABLE_KEY="([^"]+)"$/m)[1]
export async function login(context) {
  const cookies = new Map()
  const db = createServerClient(api, key, {
    cookies: {
      getAll: () => Array.from(cookies, ([name, value]) => ({ name, value })),
      setAll: async (values) => {
        for (const { name, value } of values) cookies.set(name, value)
        await context.addCookies(
          values.map(({ name, value }) => ({ name, value, url, httpOnly: true, sameSite: 'Lax' })),
        )
      },
    },
  })
  const { data, error } = await db.auth.signUp({
    email: crypto.randomUUID() + '@example.com',
    password: crypto.randomUUID(),
  })
  if (error || !data.session) throw Error('signup failed')
  return db
}
