import { useState } from 'react'
import type { Board } from '../lib/board'
import { comboPrompt } from '../lib/combo-file'

export function PromptCopy({ board }: { board: Board }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle')
  async function copy() {
    try {
      await navigator.clipboard.writeText(comboPrompt(board))
      setStatus('copied')
    } catch {
      setStatus('manual')
    }
  }
  return (
    <>
      <button type="button" className="quiet" onClick={copy} aria-live="polite">
        {status === 'copied' ? 'コピーしました' : 'AI向けプロンプトをコピー'}
      </button>
      {status === 'manual' && (
        <label>
          プロンプトを選択してコピーしてください
          <textarea readOnly rows={5} onFocus={(e) => e.target.select()} value={comboPrompt(board)} />
        </label>
      )}
    </>
  )
}
