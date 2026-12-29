import { useRef, useState } from 'react'
import type { Shortcut } from '../lib/board'
import {
  previewShortcuts,
  decodeShortcuts,
  encodeShortcuts,
  maxBytes,
  maxItems,
  type Entry,
} from '../lib/shortcut-file'

type Groups = Map<string, Shortcut[]>

export function ShortcutExport({
  gameId,
  groups,
  close,
}: {
  gameId: number
  groups: Groups
  close: () => void
}) {
  const available = [...groups].filter(([, items]) => items.length)
  const [selected, setSelected] = useState(() => new Set(available.map(([name]) => name)))
  const entries = available.flatMap(([name, items]) => (selected.has(name) ? items : []))
  const file = new Blob([encodeShortcuts(gameId, entries)], { type: 'application/json' })
  const tooLarge = entries.length > maxItems || file.size > maxBytes
  function download() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = 'comboard-shortcuts.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    close()
  }
  return (
    <div className="transfer">
      <strong>エクスポートするグループ</strong>
      {available.map(([name, items]) => (
        <label className="carry" key={name}>
          <input
            type="checkbox"
            checked={selected.has(name)}
            onChange={(e) => {
              const next = new Set(selected)
              if (e.target.checked) next.add(name)
              else next.delete(name)
              setSelected(next)
            }}
          />
          {name}（{items.length}件）
        </label>
      ))}
      {tooLarge && <small role="alert">グループを減らしてください（上限1000件・800 KiB）。</small>}
      <div className="formActions">
        <button onClick={close}>キャンセル</button>
        <button className="share" disabled={!entries.length || tooLarge} onClick={download}>
          JSONを保存（{entries.length}件）
        </button>
      </div>
    </div>
  )
}

export function TransferButtons({
  gameId,
  groups,
  onFile,
}: {
  gameId: number
  groups: Groups
  onFile: (entries: Entry[]) => void
}) {
  const picker = useRef<HTMLInputElement>(null)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  async function read(file: File) {
    setError('')
    setReading(true)
    try {
      if (file.size > maxBytes) throw Error('800 KiB以下のファイルを選択してください。')
      const source = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
      onFile(decodeShortcuts(source, gameId))
    } catch (e) {
      setError(
        e instanceof Error && e.constructor === Error
          ? e.message
          : 'UTF-8のJSONファイルを選択してください。',
      )
    } finally {
      setReading(false)
    }
  }
  if (exporting)
    return <ShortcutExport gameId={gameId} groups={groups} close={() => setExporting(false)} />
  return (
    <div>
      <div className="shortcutRow">
        <button
          disabled={reading || ![...groups.values()].some((items) => items.length)}
          onClick={() => {
            setError('')
            setExporting(true)
          }}
        >
          エクスポート
        </button>
        <button disabled={reading} onClick={() => picker.current?.click()}>
          インポート
        </button>
        <input
          ref={picker}
          hidden
          type="file"
          accept=".json,application/json"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void read(file)
          }}
        />
      </div>
      {error && <small role="alert">{error}</small>}
    </div>
  )
}

export function ImportPreview({
  entries,
  current,
  close,
  save,
}: {
  entries: Entry[]
  current: Shortcut[]
  close: () => void
  save: (plan: ReturnType<typeof previewShortcuts>, overwrite: boolean) => void
}) {
  const [overwrite, setOverwrite] = useState(false)
  const [plan] = useState(() => previewShortcuts(entries, current))
  const { groups, additions, conflicts, identical, ambiguous } = plan
  const count = additions.length + (overwrite ? conflicts.length : 0)
  return (
    <div className="transfer">
      <strong>インポート内容（合計{entries.length}件）</strong>
      {[...groups].map(([group, size]) => (
        <span key={group}>
          {group}　{size}件
        </span>
      ))}
      <small>
        新規 {additions.length}件・同一内容の自動スキップ {identical}件
      </small>
      {ambiguous.length > 0 && <small>同名の候補が複数あるため自動スキップ {ambiguous.length}件</small>}
      {conflicts.length > 0 && (
        <>
          <details>
            <summary>同名で内容が異なるボタン（{conflicts.length}件）</summary>
            {conflicts.map(({ item, previous }) => (
              <p key={previous.shortcut_id}>
                {item.group_name} / {item.title}
                <br />
                {previous.word} → {item.word}
              </p>
            ))}
          </details>
          <label className="carry">
            <input
              type="radio"
              name="conflict"
              checked={!overwrite}
              onChange={() => setOverwrite(false)}
            />
            既存のものを残す（{conflicts.length}件スキップ）
          </label>
          <label className="carry">
            <input
              type="radio"
              name="conflict"
              checked={overwrite}
              onChange={() => setOverwrite(true)}
            />
            既存のものを上書きする（{conflicts.length}件）
          </label>
        </>
      )}
      <div className="formActions">
        <button onClick={close}>キャンセル</button>
        <button className="share" disabled={!count} onClick={() => save(plan, overwrite)}>
          インポート（{count}件）
        </button>
      </div>
    </div>
  )
}
