import { dictionary, inherit, makeTree, type Board, type Branch } from './board.ts'
import { readCombos, type FileCombo, type FileNode } from './combo-file.ts'

type Target = {
  parent: number
  existing: number | null
  title: string
  base: string
  inherit: boolean
  combos: FileCombo[]
}
type PreviewRow = FileCombo & { duplicate: boolean }
type Section = { path: string; prefix: string; status: '直接追加' | '統合' | '新規'; rows: PreviewRow[] }
const join = (a: string, b: string) => [a, b].filter((s) => s.trim()).join(' > ')
function key(c: FileCombo) {
  return JSON.stringify([c.title, c.command, c.damage, c.description || null])
}

export function planCombos(board: Board, id: number, source: string) {
  const { nodes, errors } = readCombos(source, board.game)
  const targets: Target[] = []
  const sections: Section[] = []
  const warnings = new Set<string>()
  let added = 0,
    duplicates = 0,
    merged = 0,
    created = 0,
    skipped = 0
  const tree = makeTree(board.nodes, board.combos)
  const path = tree.path(id)
  const root = path.at(-1)
  const dict = dictionary(board.entries)
  const seen: Set<string>[] = []
  const used = new Map<string, number>()
  function warnUnknown(text: string, where: string) {
    for (const [raw, keys] of text.matchAll(/\[([^\[\]]*)\]/gu)) {
      if (keys.split('+').some((k) => !dict.has(k)))
        warnings.add(where + '：' + raw + ' は未登録のため文字列のまま表示されます。')
      if (warnings.size >= 100) {
        warnings.add('警告が多いため未登録キーの表示を省略しました。')
        break
      }
    }
  }
  function target(data: Target, prefix: string, location: string) {
    const index = targets.length
    targets.push(data)
    sections.push({
      path: location,
      prefix,
      status: index === 0 ? '直接追加' : data.existing ? '統合' : '新規',
      rows: [],
    })
    const current = data.existing ? (tree.items.get(data.existing) ?? []) : []
    seen.push(new Set(current.map((c) => key({ ...c, command: c.combo_text }))))
    return index
  }
  function visit(node: FileNode, index: number, carry: string) {
    const dest = targets[index]
    const section = sections[index]
    for (const c of node.combos) {
      const item = { ...c, command: carry ? join(carry, c.command) : c.command }
      const location = section.path + ' / ' + c.title
      if (Array.from(item.command).length > 4000) {
        errors.push(location + '：先頭ベース結合後のコマンドが4000文字を超えます。')
        continue
      }
      const signature = key(item)
      const duplicate = seen[index].has(signature)
      if (duplicate) duplicates++
      else {
        warnUnknown(item.command, location)
        seen[index].add(signature)
        added++
        dest.combos.push(item)
      }
      section.rows.push({ ...item, duplicate })
    }
    for (const child of node.children) {
      const location = section.path + ' / ' + child.title
      const siblings = dest.existing ? (tree.children.get(dest.existing) ?? []) : []
      const matches = siblings.filter((n) => n.title === child.title)
      if (matches.length > 1) {
        skipped++
        warnings.add(location + '：同名の子項目が複数あるため、この項目と配下すべてをスキップします。')
        continue
      }
      const name = JSON.stringify([index, child.title])
      let next = used.get(name)
      const existing: Branch | undefined = matches[0]
      const base = child.inherit && carry ? join(carry, child.base) : child.base
      if (next === undefined) {
        const actual = existing ? (existing.common_combo_text ?? '') : base
        const inherits = existing?.inherit_command ?? child.inherit
        if (existing) merged++
        else {
          if (Array.from(actual).length > 4000) {
            errors.push(location + '：結合後のベースが4000文字を超えます。')
            continue
          }
          warnUnknown(actual, location)
          created++
        }
        next = target(
          {
            parent: index,
            existing: existing?.node_id ?? null,
            title: child.title,
            base: actual,
            inherit: inherits,
            combos: [],
          },
          join(inherits ? section.prefix : '', actual),
          location,
        )
        used.set(name, next)
      }
      if (targets[next].base !== base || targets[next].inherit !== child.inherit)
        warnings.add(location + '：コンボベースまたは継承設定が異なるため、統合先の設定を優先します。')
      visit(child, next, '')
    }
  }
  if (!root) errors.push('取り込み先が見つかりません。ページを再読み込みしてください。')
  if (root && !errors.length) {
    target(
      {
        parent: -1,
        existing: id,
        title: root.title,
        base: root.common_combo_text ?? '',
        inherit: root.inherit_command,
        combos: [],
      },
      inherit(path, ''),
      path.map((n) => n.title).join(' / '),
    )
    for (const node of nodes) {
      if (node.base && !node.combos.length) warnUnknown(node.base, node.title)
      visit(node, 0, node.base)
    }
  }
  return {
    targets,
    errors,
    preview: { sections, warnings: [...warnings], added, duplicates, merged, created, skipped },
  }
}
export type ImportPreview = ReturnType<typeof planCombos>['preview']
