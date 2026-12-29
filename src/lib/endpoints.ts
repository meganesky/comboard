// 開発サーバーから本番DBを参照しない。OAuthの戻り先はリクエストヘッダーから組み立てない。
export function endpoints(production: boolean, site?: string, api?: string) {
  if (!production) return { site: 'http://127.0.0.1:3000', api: 'http://127.0.0.1:54321' }
  if (!site || !api) return null
  try {
    const app = new URL(site)
    const db = new URL(api)
    if (
      app.protocol !== 'https:' ||
      app.origin !== site ||
      !app.hostname.includes('.') ||
      app.hostname.endsWith('.localhost') ||
      /^\d+\.\d+\.\d+\.\d+$/.test(app.hostname) ||
      db.origin !== api ||
      !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(api)
    )
      return null
    return { site, api }
  } catch {
    return null
  }
}

export function configuredEndpoints() {
  return endpoints(
    process.env.NODE_ENV === 'production',
    process.env.COMBOARD_SITE_URL,
    process.env.COMBOARD_SUPABASE_URL,
  )
}
