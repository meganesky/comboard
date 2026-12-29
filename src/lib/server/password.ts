import 'server-only'
import { argon2, randomBytes, timingSafeEqual } from 'node:crypto'

// OWASPの最小推奨値。保存形式はPHC、照合時にもコストを固定する。
const options = { memory: 19 * 1024, passes: 2, parallelism: 1, tagLength: 32 }
const prefix = `$argon2id$v=19$m=${options.memory},t=${options.passes},p=${options.parallelism}$`
const encode = (bytes: Buffer) => bytes.toString('base64').replace(/=+$/, '')

function derive(message: string, nonce: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    argon2('argon2id', { ...options, message, nonce }, (error, tag) => {
      if (error) reject(error)
      else resolve(tag)
    })
  })
}

export async function hash(password: string) {
  const salt = randomBytes(16)
  return prefix + encode(salt) + '$' + encode(await derive(password, salt))
}

export async function verify(encoded: string, password: string) {
  if (!encoded.startsWith(prefix)) return false
  const parts = encoded.slice(prefix.length).split('$')
  if (parts.length !== 2) return false
  const [salt, expected] = parts.map((part) => Buffer.from(part, 'base64'))
  if (
    salt.length !== 16 ||
    expected.length !== options.tagLength ||
    encode(salt) !== parts[0] ||
    encode(expected) !== parts[1]
  )
    return false
  return timingSafeEqual(await derive(password, salt), expected)
}
