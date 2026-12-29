import { configuredEndpoints } from './endpoints'
import type { Board, Branch, Combo, Entry, Shortcut } from './board'

// 公開Data APIのみ。サーバー側から匿名ロールで許可列を取得する。
async function rows<T>(table: string, query: string): Promise<T[]> {
  const apikey = process.env.COMBOARD_PUBLISHABLE_KEY
  const urls = configuredEndpoints()
  if (!urls || !apikey?.startsWith('sb_publishable_')) throw Error('Configuration unavailable')
  const result: T[] = []
  for (;;) {
    const response = await fetch(
      urls.api + '/rest/v1/' + table + '?' + query + '&limit=500&offset=' + result.length,
      {
        headers: { apikey },
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      },
    )
    if (!response.ok) throw Error('Data API failed')
    const page: T[] = await response.json()
    result.push(...page)
    if (page.length < 500) return result
  }
}

export async function loadBoard(uid: number): Promise<Board | null> {
  const [account] = await rows<Board['account'] & { game_id: number }>(
    'user_accounts',
    'select=user_name,page_title,page_desc,header_str,updated_at,game_id&uid=eq.' + uid,
  )
  if (!account) return null
  const gameId = account.game_id
  if (!Number.isSafeInteger(gameId)) throw Error('Invalid game')
  const select = 'select=source_word,dest_word,dest_image,width,height'
  const [games, nodes, combos, defaults, custom, buttons, shortcuts, defaultsForGroups] =
    await Promise.all([
      rows<{ game_name: string }>('game_master', 'select=game_name&game_id=eq.' + gameId),
      rows<Branch>(
        'tree_nodes',
        'select=node_id,parent_id,title,priority,common_combo_text,inherit_command,updated_at&order=node_id&owner_id=eq.' +
          uid,
      ),
      rows<Combo>(
        'combo_data',
        'select=combo_id,node_id,title,combo_text,description,damage,priority,updated_at,tree_nodes!inner(owner_id)&order=combo_id&tree_nodes.owner_id=eq.' +
          uid,
      ),
      rows<Entry>('game_dict_master', select + '&order=dict_id&game_id=eq.' + gameId),
      rows<Entry>('ui_dict', select + '&order=user_dict_id&owner_id=eq.' + uid),
      rows<{ operation_type: number; game_dict_master: { source_word: string } }>(
        'default_button_master',
        'select=operation_type,game_dict_master!inner(source_word)&order=priority.desc,btn_id.asc&game_dict_master.game_id=eq.' +
          gameId,
      ),
      rows<Shortcut>(
        'ui_shortcuts',
        'select=shortcut_id,title,word,group_name,priority,updated_at&order=shortcut_id&owner_id=eq.' +
          uid,
      ),
      rows<{ group_name: string }>(
        'default_shortcut_group_master',
        'select=group_name&order=priority.desc,group_name.asc&game_id=eq.' + gameId,
      ),
    ])
  if (
    shortcuts.some((s) => !Number.isSafeInteger(s.shortcut_id)) ||
    nodes.some(
      (n) =>
        !Number.isSafeInteger(n.node_id) || (n.parent_id !== null && !Number.isSafeInteger(n.parent_id)),
    ) ||
    combos.some((c) => !Number.isSafeInteger(c.combo_id) || !Number.isSafeInteger(c.node_id))
  )
    throw Error('Unsafe ID')
  return {
    account,
    shortcuts,
    defaultGroups: defaultsForGroups.map((group) => group.group_name),
    gameId,
    game: games[0].game_name,
    nodes,
    combos,
    entries: [...defaults, ...custom],
    buttons: buttons.map((b) => ({ key: b.game_dict_master.source_word, category: b.operation_type })),
  }
}
