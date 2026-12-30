import { useEffect, useRef, useState, useTransition } from 'react'
import { X } from 'lucide-react'
import { dictionary, makeTree, type Board, type Combo } from '../lib/board'
import { comboPrompt, exportCombos, maxBytes, sizeError } from '../lib/combo-file'
import type { ImportPreview } from '../lib/combo-import'
import { importCombos } from './combo-import-action'
import { Commands } from './commands'

type Props = { board: Board; tree: ReturnType<typeof makeTree>; id: number; close: () => void }
export type Transfer = { mode: 'export'; combo?: Combo } | { mode: 'import'; owner: number }

export function ComboTransfer({ board, tree, id, transfer, close }: Props & { transfer: Transfer }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [busy, start] = useTransition()
  const [errors, setErrors] = useState<string[]>([])
  const [source, setSource] = useState('')
  const [copied, setCopied] = useState(false)
  const [showPrompt, setShowPrompt] = useState(false)
  const [check, setCheck] = useState<{ preview: ImportPreview; version: string }>()
  const [saved, setSaved] = useState(false)
  const [all, setAll] = useState(() => !tree.items.get(id)?.length && tree.children.has(id))
  const [include, setInclude] = useState(true)
  const combo = transfer.mode === 'export' ? transfer.combo : undefined
  const path = tree.path(id)
  const node = path.at(-1)
  const direct = tree.items.get(id)?.length ?? 0
  const depth = tree.depth.get(id)!
  let count = direct,
    branches = 1
  if (node && transfer.mode === 'export' && !combo)
    for (let i = tree.order.indexOf(node) + 1; i < tree.order.length; i++) {
      const n = tree.order[i]
      if (tree.depth.get(n.node_id)! <= depth) break
      branches++
      count += tree.items.get(n.node_id)?.length ?? 0
    }
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  function top() {
    ref.current?.scrollTo(0, 0)
  }
  function download() {
    try {
      const json = exportCombos(tree, id, board.game, all, include, combo)
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
      link.download = 'comboard-' + (combo ? 'combo' : 'tree') + '.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 1000)
      close()
    } catch (e) {
      setErrors([e instanceof Error ? e.message : '出力できませんでした。'])
    }
  }
  async function prompt() {
    try {
      await navigator.clipboard.writeText(comboPrompt(board))
      setCopied(true)
    } catch {
      setShowPrompt(true)
    }
  }
  function load(file: File) {
    setErrors([])
    if (file.size > maxBytes) {
      setErrors([sizeError])
      return
    }
    start(async () => {
      try {
        setSource(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()))
      } catch {
        setErrors(['UTF-8のJSONファイルを選択してください。'])
      }
    })
  }
  function submit() {
    if (transfer.mode !== 'import' || busy) return
    const file = new Blob([source], { type: 'application/json' })
    if (file.size > maxBytes) {
      setErrors([sizeError])
      return
    }
    const form = new FormData()
    form.set('source', file, 'combos.json')
    setErrors([])
    start(async () => {
      try {
        const result = await importCombos(transfer.owner, id, form, check?.version ?? null)
        if ('errors' in result) setErrors(result.errors)
        else if ('saved' in result) setSaved(true)
        else setCheck(result)
      } catch {
        setErrors(['通信に失敗しました。最新の登録内容を確認してください。'])
      }
      top()
    })
  }
  const plan = check?.preview
  const destination = path
    .map((n) => (n.parent_id === null && n.title === 'root' ? 'トップ' : n.title))
    .join(' / ')
  const dict = dictionary(board.entries)
  return (
    <dialog
      ref={ref}
      className="editor comboTransfer"
      aria-labelledby="transferTitle"
      onCancel={(e) => {
        if (busy) e.preventDefault()
      }}
      onClose={close}
    >
      <div className="treeHead">
        <h2 id="transferTitle">
          {transfer.mode === 'export' ? 'コンボをエクスポート' : 'コンボをインポート'}
        </h2>
        <button aria-label="閉じる" onClick={close} disabled={busy}>
          <X />
        </button>
      </div>
      <fieldset className="panel" disabled={busy}>
        <strong>
          {transfer.mode === 'export' ? '対象' : '取り込み先'}　{combo?.title ?? destination}
        </strong>
        {errors.length > 0 && (
          <div role="alert">
            {errors.map((error, i) => (
              <div key={i}>{error}</div>
            ))}
          </div>
        )}
        {transfer.mode === 'export' ? (
          <>
            {!combo && (
              <>
                <label className="carry">
                  <input
                    type="radio"
                    name="scope"
                    checked={!all}
                    onChange={() => {
                      setAll(false)
                      setErrors([])
                    }}
                  />
                  直下のコンボのみ（{direct}件）
                </label>
                <label className="carry">
                  <input
                    type="radio"
                    name="scope"
                    checked={all}
                    onChange={() => {
                      setAll(true)
                      setErrors([])
                    }}
                  />
                  配下すべて（{branches}項目・{count}件）
                </label>
              </>
            )}
            <label className="carry">
              <input
                type="checkbox"
                checked={include}
                onChange={(e) => {
                  setInclude(e.target.checked)
                  setErrors([])
                }}
              />
              {combo ? '継承したコンボベースを含める' : '上位のコンボベースを含める'}
            </label>
            <small>表示順を保ってJSONで保存します。コメント・履歴・権限は含みません。</small>
            <div className="formActions">
              <button onClick={close}>キャンセル</button>
              <button className="share" onClick={download}>
                JSONを保存
              </button>
            </div>
          </>
        ) : saved && plan ? (
          <>
            <p role="status">
              {plan.created}項目・コンボ{plan.added}件を追加しました。
            </p>
            <button className="share" onClick={close}>
              完了
            </button>
          </>
        ) : plan ? (
          <>
            <div className="preview">
              <strong>登録前の確認</strong>
              項目の新規作成 {plan.created}件・統合 {plan.merged}件・配下ごと除外 {plan.skipped}件<br />
              コンボの追加 {plan.added}件・完全一致でスキップ {plan.duplicates}件
            </div>
            {plan.warnings.length > 0 && (
              <div className="importWarnings">
                <strong>警告</strong>
                {plan.warnings.map((w) => (
                  <div key={w}>{w}</div>
                ))}
              </div>
            )}
            <small>取り込み先のコンボベースを含む登録後の表示です。既存データは上書きしません。</small>
            {plan.sections.map((s, i) => (
              <PreviewSection key={i} section={s} initial={i === 0} dict={dict} />
            ))}
            <div className="formActions">
              <button onClick={close}>キャンセル</button>
              <button
                className="quiet"
                onClick={() => {
                  setCheck(undefined)
                  setErrors([])
                  top()
                }}
              >
                修正に戻る
              </button>
              <button
                className="share"
                disabled={!!errors.length || !(plan.created || plan.added)}
                onClick={submit}
              >
                {plan.warnings.length ? 'そのまま登録' : '登録する'}
              </button>
            </div>
          </>
        ) : (
          <>
            <small>
              先頭の項目は取り込み先に統合し、子項目は同名なら既存の設定を優先します。上限は800
              KiB・100項目・10階層・500コンボです。
            </small>
            <button className="quiet" onClick={prompt}>
              {copied ? 'コピーしました' : 'AI向けプロンプトをコピー'}
            </button>
            {showPrompt && (
              <label>
                プロンプトを選択してコピーしてください
                <textarea
                  readOnly
                  rows={5}
                  onFocus={(e) => e.target.select()}
                  value={comboPrompt(board)}
                />
              </label>
            )}
            <label>
              ファイルを選択
              <input
                type="file"
                accept=".json,application/json"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) load(file)
                }}
              />
            </label>
            <label>
              JSONを貼り付け・修正
              <textarea
                rows={9}
                spellCheck={false}
                value={source}
                onChange={(e) => {
                  setSource(e.target.value)
                  setErrors([])
                }}
              />
            </label>
            <div className="formActions">
              <button onClick={close}>キャンセル</button>
              <button className="share" disabled={!source.trim()} onClick={submit}>
                プレビュー
              </button>
            </div>
          </>
        )}
        {busy && <small role="status">処理中です…</small>}
      </fieldset>
    </dialog>
  )
}

// 非表示の階層や大量の継承コマンドを一度に画像化しない。
function PreviewSection({
  section,
  initial,
  dict,
}: {
  section: ImportPreview['sections'][number]
  initial: boolean
  dict: ReturnType<typeof dictionary>
}) {
  const [open, setOpen] = useState(initial)
  const [page, setPage] = useState(0)
  const size = 10
  const { rows, prefix } = section
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        {section.status}　{section.path}（{rows.length}件）
      </summary>
      {open && (
        <>
          {prefix && <small>継承後のベース　{prefix}</small>}
          {rows.slice(page * size, (page + 1) * size).map((row, j) => (
            <div key={page * size + j} className="preview">
              <strong>
                {row.duplicate ? '重複スキップ' : '追加'}　{row.title}
                {row.damage !== null ? '　' + row.damage + ' DMG' : ''}
              </strong>
              <Commands input={[prefix, row.command].filter((t) => t.trim()).join(' > ')} dict={dict} />
              {row.description && <p>{row.description}</p>}
            </div>
          ))}
          {rows.length > size && (
            <div className="formActions">
              <button disabled={!page} onClick={() => setPage(page - 1)}>
                前へ
              </button>
              {page + 1} / {Math.ceil(rows.length / size)}
              <button
                className="quiet"
                disabled={(page + 1) * size >= rows.length}
                onClick={() => setPage(page + 1)}
              >
                次へ
              </button>
            </div>
          )}
        </>
      )}
    </details>
  )
}
