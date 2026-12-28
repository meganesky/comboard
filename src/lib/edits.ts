import { pageId } from './board.ts'

export class InvalidInput extends Error {}

export function editFields(form: FormData) {
  function text(field: string, limit = 4000, required = false) {
    const v = form.get(field)
    if (
      typeof v !== 'string' ||
      (required && !v.trim()) ||
      Array.from(v).length > limit ||
      v.includes('\0')
    )
      throw new InvalidInput()
    return v
  }
  function id(field: string) {
    const n = pageId(text(field, 16))
    if (!n) throw new InvalidInput()
    return n
  }
  function version() {
    const value = text('version', 50, true)
    if (!Number.isFinite(Date.parse(value))) throw new InvalidInput()
    return { p_updated_at: value }
  }
  function combo() {
    const raw = text('damage', 10)
    if (raw && (!/^\d+$/.test(raw) || Number(raw) > 2147483647)) throw new InvalidInput()
    return {
      p_title: text('title', 100, true),
      p_combo_text: text('command'),
      p_description: text('description') || null,
      p_damage: raw === '' ? null : Number(raw),
    }
  }
  return { text, id, version, combo }
}
