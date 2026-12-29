import { InvalidInput } from './edits.ts'

// ネットワークからの受信量も制限し、Content-Lengthの省略や過少申告に依存しない。
export async function readPost(request: Request, origin: string, maxBytes: number) {
  const headers = request.headers
  if (
    request.method !== 'POST' ||
    headers.get('origin') !== origin ||
    new URL(request.url).search ||
    headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json' ||
    Number(headers.get('content-length')) > maxBytes ||
    !request.body
  )
    throw new InvalidInput()
  const reader = request.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let bytes = 0
  let body = ''
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      bytes += chunk.value.byteLength
      if (bytes > maxBytes) {
        await reader.cancel()
        throw new InvalidInput()
      }
      body += decoder.decode(chunk.value, { stream: true })
    }
    const value: unknown = JSON.parse(body + decoder.decode())
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new InvalidInput()
    const form = new FormData()
    for (const [key, item] of Object.entries(value)) {
      if (typeof item !== 'string') throw new InvalidInput()
      form.set(key, item)
    }
    return form
  } catch {
    throw new InvalidInput()
  }
}
