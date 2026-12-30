import { inherit, type makeTree, type Board, type Combo } from './board.ts'

export const maxBytes = 800 * 1024
export const sizeError = 'JSONは800 KiB以内にしてください。'
export type FileCombo = {
  title: string
  command: string
  damage: number | null
  description: string | null
}
export type FileNode = {
  title: string
  base: string
  inherit: boolean
  combos: FileCombo[]
  children: FileNode[]
}
type Tree = ReturnType<typeof makeTree>

export function gameCode(game: string) {
  return game === 'ストリートファイター6' ? 'sf6' : game
}

function fileCombo(c: Combo, command = c.combo_text): FileCombo {
  return { title: c.title, command, damage: c.damage, description: c.description }
}

export function exportCombos(
  tree: Tree,
  id: number,
  game: string,
  all: boolean,
  includeBase: boolean,
  single?: Combo,
) {
  const path = tree.path(id)
  const root = path.at(-1)!
  function branch(node: typeof root, level: number): FileNode {
    if (level > 10) throw Error('10階層を超えています。下位の項目を選んでください。')
    return {
      title: node.title,
      base: level === 1 && includeBase ? inherit(path, '') : (node.common_combo_text ?? ''),
      inherit: level > 1 && node.inherit_command,
      combos: (tree.items.get(node.node_id) ?? []).map((c) => fileCombo(c)),
      children: all ? (tree.children.get(node.node_id) ?? []).map((n) => branch(n, level + 1)) : [],
    }
  }
  const first = single
    ? {
        title: root.title,
        base: '',
        inherit: false,
        children: [],
        combos: [fileCombo(single, includeBase ? inherit(path, single.combo_text) : single.combo_text)],
      }
    : branch(root, 1)
  const data = { version: 1, game: gameCode(game), nodes: [first] }
  let source = JSON.stringify(data, null, 2)
  if (new TextEncoder().encode(source).length > maxBytes) source = JSON.stringify(data)
  const { errors } = readCombos(source, game)
  if (errors.length) throw Error(errors[0] + ' 出力範囲や継承の指定を見直してください。')
  return source
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function readCombos(source: string, game: string) {
  const errors: string[] = []
  const nodes: FileNode[] = []
  const result = { errors, nodes }
  let combos = 0,
    branches = 0
  function error(message: string) {
    if (errors.length < 50) errors.push(message)
    else if (errors.length === 50) errors.push('エラーが多いため先頭50件を表示しています。')
  }
  function text(value: unknown, path: string, limit: number, required = false) {
    if (typeof value !== 'string' || (required && !value.trim()) || /[\0\uD800-\uDFFF]/u.test(value)) {
      error(path + 'を有効な文字列で指定してください。')
      return ''
    }
    if (Array.from(value).length > limit) {
      error(path + 'が' + limit + '文字を超えています。')
      return ''
    }
    return value
  }
  function list(value: unknown, path: string): unknown[] {
    if (value === undefined) return []
    if (Array.isArray(value)) return value
    error(path + 'は配列にしてください。')
    return []
  }
  function visit(rows: unknown[], parent: string, level: number): FileNode[] {
    const out: FileNode[] = []
    if (level > 10 && rows.length) {
      error(parent + 'の配下が上限の10階層を超えています。')
      return out
    }
    branches += rows.length
    if (branches > 100) return out
    for (const [i, row] of rows.entries()) {
      const location = parent + ' / 項目' + (i + 1)
      if (!object(row)) {
        error(location + 'の形式が不正です。')
        continue
      }
      const title = text(row.title, location + 'のタイトル', 100, true)
      const path = parent + ' / ' + (title || '項目' + (i + 1))
      if (row.inherit !== undefined && typeof row.inherit !== 'boolean')
        error(path + 'のinheritはtrueまたはfalseにしてください。')
      const items = list(row.combos, path + 'のcombos')
      combos += items.length
      const values: FileCombo[] = []
      if (combos <= 500)
        for (const [j, c] of items.entries()) {
          const where = path + ' / コンボ' + (j + 1)
          if (!object(c)) {
            error(where + 'の形式が不正です。')
            continue
          }
          const name = text(c.title, where + 'のタイトル', 100, true)
          const label = where + (name ? '「' + name + '」' : '')
          const damage = c.damage ?? null
          if (
            damage !== null &&
            (typeof damage !== 'number' ||
              !Number.isInteger(damage) ||
              damage < 0 ||
              damage > 2147483647)
          ) {
            error(label + 'のダメージは0〜2147483647の整数またはnullにしてください。')
            continue
          }
          values.push({
            title: name,
            command: text(c.command, label + 'のcommand', 4000),
            damage,
            description: text(c.description ?? '', label + 'の説明', 4000) || null,
          })
        }
      out.push({
        title,
        base: text(row.base ?? '', path + 'のbase', 4000),
        inherit: row.inherit !== false,
        combos: values,
        children: visit(list(row.children, path + 'のchildren'), path, level + 1),
      })
    }
    return out
  }
  if (new TextEncoder().encode(source).length > maxBytes) {
    error(sizeError)
    return result
  }
  let data: unknown
  try {
    data = JSON.parse(source)
  } catch (e) {
    const offset = e instanceof Error ? e.message.match(/position (\d+)/)?.[1] : undefined
    const line = source.slice(0, offset ? Number(offset) : source.length).split('\n').length
    error('JSONの形式が不正です。' + line + '行目付近の引用符、カンマ、括弧を確認してください。')
    return result
  }
  if (!object(data) || data.version !== 1) {
    error('ComBoardのコンボ形式（version: 1）を指定してください。')
    return result
  }
  if (data.game !== gameCode(game)) error('ゲームが異なります。取り込み先は' + gameCode(game) + 'です。')
  if (!Array.isArray(data.nodes) || !data.nodes.length) error('nodesに先頭の項目が必要です。')
  else nodes.push(...visit(data.nodes, '取り込み元', 1))
  if (branches > 100) error('項目が100件を超えています。')
  if (combos > 500) error('コンボが' + combos + '件あります。上限は500件です。')
  return result
}

export function promptSections(board: Board) {
  const game = gameCode(board.game)
  const example = {
    version: 1,
    game,
    nodes: [
      {
        title: '画面端',
        base: '',
        inherit: false,
        combos: [
          {
            title: '例',
            command: game === 'sf6' ? '([hadou][p],波動拳)' : '',
            damage: null,
            description: '条件や注意点',
          },
        ],
        children: [],
      },
    ],
  }
  return [
    {
      title: 'JSONフォーマット',
      body:
        board.game +
        'のコンボを以下のComBoard形式で作成してください。出力はJSONのみ。Markdownの囲みや解説は不要です。\nversionとgameは記入例の値を使い、nodesに項目を、各項目のcombosにコンボを、childrenに子項目を配列で記述してください。表示順は配列順です。IDは不要です。',
    },
    { title: '記入例', body: JSON.stringify(example, null, 2) },
    {
      title: '対応コマンド一覧',
      body: [
        '区切りは > 、同時押しは[キー+キー]、技名は([キー],技名)。',
        ...Array.from(
          new Map(board.entries.map((e) => [e.source_word, e.dest_word])),
          ([key, label]) => '[' + key + '] ' + label,
        ),
      ].join('\n'),
    },
    {
      title: '入力制限・注意事項',
      body: [
        '各titleは必須で1〜100文字。commandは必須（空文字可）。base、command、descriptionは各4000文字以内。damageは0〜2147483647の整数、不明ならnull。damage、descriptionは省略可。',
        'nodesの先頭階層は選択中の項目に統合されます。baseは共通コマンドです。先頭のbaseは直下の本文と継承する新規の子のbaseに結合します。子はinheritがfalseなら上位の継承を切り、自身のbaseから開始。省略時はtrue。本文には継承分を重ねて書かないでください。',
        '800 KiB、項目合計100件、先頭を含む10階層、コンボ合計500件以内。',
      ].join('\n'),
    },
  ]
}

export function comboPrompt(board: Board) {
  return promptSections(board)
    .map((section) => section.body)
    .join('\n\n')
}
