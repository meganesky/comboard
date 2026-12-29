import type { Shortcut } from './board.ts'

export type Entry = Pick<Shortcut, 'group_name' | 'title' | 'word'>
export const maxBytes = 800 * 1024
export const maxItems = 1000

export function encodeShortcuts(gameId: number, items: Entry[]) {
  const shortcuts = items.map(({ group_name, title, word }) => ({ group_name, title, word }))
  return JSON.stringify({ version: 1, game_id: gameId, shortcuts }, null, 2)
}

function validText(value: unknown, limit: number) {
  return (
    typeof value === 'string' &&
    value.trim() &&
    !/[\0\uD800-\uDFFF]/u.test(value) &&
    Array.from(value).length <= limit
  )
}

export function decodeShortcuts(source: string, gameId: number): Entry[] {
  const file = JSON.parse(source)
  if (file?.version !== 1 || !Array.isArray(file.shortcuts) || !Number.isSafeInteger(file.game_id))
    throw Error('ComBoardのショートカットファイルを選択してください。')
  if (file.game_id !== gameId) throw Error('ゲームが異なるため取り込めません。')
  if (!file.shortcuts.length || file.shortcuts.length > maxItems)
    throw Error('一度に取り込めるのは1〜1000件です。')
  return file.shortcuts.map((item: Entry, index: number) => {
    if (!validText(item?.group_name, 50) || !validText(item.title, 50) || !validText(item.word, 4000))
      throw Error(index + 1 + '件目のグループ名・ボタン名・挿入文字列を確認してください。')
    const { group_name, title, word } = item
    return { group_name, title, word }
  })
}

function key(item: Entry) {
  return JSON.stringify([item.group_name, item.title])
}

export function previewShortcuts(entries: Entry[], current: Shortcut[]) {
  const groups = new Map<string, number>()
  const existing = new Map<string, Shortcut[]>()
  const incoming = new Map<string, Set<string>>()
  for (const item of current) {
    const id = key(item)
    if (!existing.has(id)) existing.set(id, [])
    existing.get(id)!.push(item)
  }
  for (const item of entries) {
    groups.set(item.group_name, (groups.get(item.group_name) ?? 0) + 1)
    const id = key(item)
    if (!incoming.has(id)) incoming.set(id, new Set())
    incoming.get(id)!.add(item.word)
  }
  const additions: Entry[] = []
  const conflicts: { item: Entry; previous: Shortcut }[] = []
  const ambiguous: Entry[] = []
  const seen = new Set<string>()
  let identical = 0
  for (const item of entries) {
    const id = key(item)
    const matches = existing.get(id) ?? []
    if (seen.has(id) || matches.some((row) => row.word === item.word)) identical++
    else if (incoming.get(id)!.size > 1 || matches.length > 1) ambiguous.push(item)
    else if (matches.length) conflicts.push({ item, previous: matches[0] })
    else additions.push(item)
    if (incoming.get(id)!.size === 1) seen.add(id)
  }
  return { groups, additions, conflicts, ambiguous, identical }
}
