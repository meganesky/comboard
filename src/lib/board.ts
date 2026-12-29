import type { Database } from '../types/database'

type Row<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row']
type Version = { updated_at?: string } // 静的サンプルには更新時刻がない
export type Branch = Version &
  Pick<
    Row<'tree_nodes'>,
    'node_id' | 'parent_id' | 'priority' | 'title' | 'common_combo_text' | 'inherit_command'
  >
export type Combo = Version &
  Pick<
    Row<'combo_data'>,
    'combo_id' | 'node_id' | 'priority' | 'title' | 'combo_text' | 'damage' | 'description'
  >
export type Entry = Pick<
  Row<'game_dict_master'>,
  'source_word' | 'dest_word' | 'dest_image' | 'width' | 'height'
>
export type Shortcut = Pick<
  Row<'ui_shortcuts'>,
  'shortcut_id' | 'title' | 'word' | 'group_name' | 'priority' | 'updated_at'
>

export function expandShortcut(word: string, title: string) {
  return word.replaceAll('{name}', () => title)
}

export function shortcutGroups(items: Shortcut[] = []) {
  const groups = new Map<string, Shortcut[]>([['共通', []]])
  for (const item of [...items].sort(
    (a, b) => b.priority - a.priority || a.shortcut_id - b.shortcut_id,
  )) {
    if (!groups.has(item.group_name)) groups.set(item.group_name, [])
    groups.get(item.group_name)!.push(item)
  }
  return groups
}

export type Board = {
  shortcuts?: Shortcut[]
  defaultGroups?: string[]
  account: Version & Pick<Row<'user_accounts'>, 'user_name' | 'page_title' | 'page_desc' | 'header_str'>
  gameId?: number
  game: string
  nodes: Branch[]
  combos: Combo[]
  entries: Entry[]
  buttons?: { key: string; category: number }[]
}

export function dictionary(entries: Entry[]) {
  // ゲーム辞書、ユーザー辞書の順で同じキーを上書きする。
  return new Map(entries.map((e) => [e.source_word, e]))
}

export function makeTree(nodes: Branch[], combos: Combo[]) {
  const children = new Map<number | null, Branch[]>()
  const items = new Map<number, Combo[]>()
  for (const n of [...nodes].sort((a, b) => b.priority - a.priority || a.node_id - b.node_id)) {
    if (!children.has(n.parent_id)) children.set(n.parent_id, [])
    children.get(n.parent_id)!.push(n)
  }
  for (const c of [...combos].sort((a, b) => b.priority - a.priority || a.combo_id - b.combo_id)) {
    if (!items.has(c.node_id)) items.set(c.node_id, [])
    items.get(c.node_id)!.push(c)
  }
  const roots = children.get(null) ?? []
  if (roots.length !== 1) throw Error('Invalid root')
  const order: Branch[] = []
  const byId = new Map<number, Branch>()
  const depth = new Map<number, number>()
  const stack = [...roots]
  while (stack.length) {
    const n = stack.pop()!
    if (byId.has(n.node_id)) throw Error('Duplicate node')
    byId.set(n.node_id, n)
    depth.set(n.node_id, n.parent_id === null ? 0 : depth.get(n.parent_id)! + 1)
    order.push(n)
    stack.push(...(children.get(n.node_id) ?? []).slice().reverse())
  }
  if (order.length !== nodes.length) throw Error('Disconnected tree')
  function path(id: number) {
    const result: Branch[] = []
    let n = byId.get(id)
    while (n) {
      result.push(n)
      n = n.parent_id === null ? undefined : byId.get(n.parent_id)
    }
    return result.reverse()
  }
  return { depth, order, children, items, path }
}

export function inherit(path: Branch[], body: string) {
  const parts: string[] = []
  for (const n of path) {
    if (!n.inherit_command) parts.length = 0
    if (n.common_combo_text?.trim()) parts.push(n.common_combo_text)
  }
  if (body.trim()) parts.push(body)
  return parts.join(' > ')
}

export type Token = string | { keys: string[] } | { separator: true } | { name: string; inner: Token[] }

// 未知のキーは括弧ごと残す。技名付きの括弧は一段のみ解釈する。
export function parse(input: string, dict: Map<string, Entry>, allowName = true): Token[] {
  const result: Token[] = []
  let start = 0
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (ch !== '[' && ch !== '>' && !(allowName && ch === '(')) continue
    let end = i
    let token: Token | undefined
    if (ch === '>') token = { separator: true }
    else {
      end = input.indexOf(ch === '[' ? ']' : ')', i + 1)
      if (end < 0) {
        if (ch === '(' && input[i + 1] !== '[') continue
        break
      }
      const value = input.slice(i + 1, end)
      if (ch === '[') {
        const keys = value.split('+')
        if (keys.every((k) => k && dict.has(k))) token = { keys }
      } else {
        const comma = value.indexOf(',')
        if (comma < 1 || !value.startsWith('[')) continue
        const name = value.slice(comma + 1)
        const inner = parse(value.slice(0, comma), dict, false)
        // 既知のコマンドがあれば、途中の自由記述や未知のキーもそのまま技名の下に表示する。
        if (name.trim() && inner.some((t) => typeof t !== 'string' && 'keys' in t))
          token = { name, inner }
      }
    }
    if (token) {
      if (start < i) result.push(input.slice(start, i))
      result.push(token)
      start = end + 1
    }
    i = end
  }
  if (start < input.length) result.push(input.slice(start))
  return result
}

export function pageId(value: string | string[]) {
  return typeof value === 'string' && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(+value)
    ? +value
    : null
}

export function authorName(name: string | null, uid: number | null) {
  return name ?? (uid === null ? null : `NoName${uid}`)
}
