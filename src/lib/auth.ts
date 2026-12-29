import { createServerClient } from '@supabase/ssr'
import { configuredEndpoints } from './endpoints'
import { cookies } from 'next/headers'
import type { Database } from '../types/database'

// CLI生成型はRPC引数のNULL許容を表現しない。仕様でNULLを許す4項目だけ補う。
type Functions = Database['public']['Functions']
export type AppDatabase = {
  public: Omit<Database['public'], 'Functions'> & {
    Functions: {
      [K in keyof Functions]: {
        Returns: Functions[K]['Returns']
        Args: {
          [P in keyof Functions[K]['Args']]:
            | Functions[K]['Args'][P]
            | (P extends 'p_damage' | 'p_description' | 'p_common_combo_text' | 'p_new_hash'
                ? null
                : never)
        }
      }
    }
  }
}

export const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
}

export async function authClient(write = false) {
  const key = process.env.COMBOARD_PUBLISHABLE_KEY
  const urls = configuredEndpoints()
  if (!urls || !key?.startsWith('sb_publishable_')) return null
  const jar = await cookies()
  return createServerClient<AppDatabase>(urls.api, key, {
    cookieOptions,
    cookies: {
      getAll: () => jar.getAll(),
      setAll(values) {
        // 読み取り専用のServer Componentではproxyが更新を担当する。
        if (write)
          for (const { name, value, options } of values)
            jar.set(name, value, { ...options, ...cookieOptions })
      },
    },
  })
}

export async function signedIn(write = false) {
  const client = await authClient(write)
  if (!client) return null
  const { data, error } = await client.auth.getUser()
  return error || !data.user ? null : client
}

export async function accountStatus() {
  const client = await signedIn()
  if (!client) return null
  const { data, error } = await client.rpc('get_account_status').single()
  if (error || !data) throw Error('Account unavailable')
  if (data.status === 'active' && !Number.isSafeInteger(data.uid)) throw Error('Unsafe UID')
  return data
}
