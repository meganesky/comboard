import { editFields, InvalidInput } from './edits.ts'

// 通常編集と共有編集で受け付ける操作を共通化する。RPC名や所有者は入力から採用しない。
export function contentEdit(form: FormData) {
  const { id, text, combo, version } = editFields(form)
  const node = () => ({ ...version(), p_node_id: id('id') })
  const record = () => ({ ...version(), p_combo_id: id('id') })
  switch (form.get('action')) {
    case 'createNode':
      return {
        name: 'create_tree_node',
        args: { p_parent_id: id('target'), p_title: text('title', 100, true) },
      } as const
    case 'updateNode':
      return {
        name: 'update_tree_node',
        args: {
          ...node(),
          p_title: text('title', 100, true),
          p_common_combo_text: text('command') || null,
          p_inherit_command: form.has('inherit'),
        },
      } as const
    case 'moveNode':
      return { name: 'move_tree_node', args: { ...node(), p_parent_id: id('target') } } as const
    case 'deleteNode':
      return { name: 'delete_tree_node', args: node() } as const
    case 'orderNode':
      return { name: 'reorder_tree_node', args: { ...node(), p_swap_node_id: id('target') } } as const
    case 'createCombo':
      return { name: 'create_combo', args: { ...combo(), p_node_id: id('target') } } as const
    case 'updateCombo':
      return { name: 'update_combo', args: { ...record(), ...combo() } } as const
    case 'moveCombo':
      return { name: 'move_combo', args: { ...record(), p_node_id: id('target') } } as const
    case 'deleteCombo':
      return { name: 'delete_combo', args: record() } as const
    case 'orderCombo':
      return { name: 'reorder_combo', args: { ...record(), p_swap_combo_id: id('target') } } as const
    default:
      throw new InvalidInput()
  }
}

// 追加は親、それ以外は対象自身の所属から認可対象を引く。移動先は使わない。
export function sourceOf({
  args,
}: ReturnType<typeof contentEdit>): { combo: number } | { node: number } {
  if ('p_combo_id' in args) return { combo: args.p_combo_id }
  return { node: 'p_node_id' in args ? args.p_node_id : args.p_parent_id }
}
