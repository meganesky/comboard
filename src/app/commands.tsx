import { Fragment, useState } from 'react'
import { parse, type Token, type Entry } from '../lib/board'

function Glyph({ entry }: { entry: Entry }) {
  const [failed, setFailed] = useState(false)
  const src = entry.dest_image
  if (!src || !/^\/images\/commands\/[\w-]+\/[\w-]+\.png$/.test(src) || failed)
    return <>{entry.dest_word}</>
  return (
    <img
      src={src}
      ref={(image) => {
        // 初回の描画前に読み込みが失敗すると onError を受け取れない。
        if (image?.complete && image.naturalWidth === 0) setFailed(true)
      }}
      alt={entry.dest_word}
      onError={() => setFailed(true)}
      style={{
        height: entry.height ?? (entry.width ? 'auto' : undefined),
        width: entry.width ?? 'auto',
      }}
    />
  )
}

function Pieces({ tokens, dict }: { tokens: Token[]; dict: Map<string, Entry> }) {
  return tokens.map((token, i) => {
    if (typeof token === 'string') return <Fragment key={i}>{token}</Fragment>
    if ('separator' in token)
      return (
        <span key={i} className="sep">
          <Glyph
            entry={{
              dest_word: '>',
              source_word: '>',
              dest_image: '/images/commands/common/separator.png',
              width: null,
              height: null,
            }}
          />
        </span>
      )
    if ('name' in token)
      return (
        <ruby key={i}>
          <Pieces tokens={token.inner} dict={dict} />
          <rt>{token.name}</rt>
        </ruby>
      )
    return (
      <span key={i} className="keys">
        {token.keys.map((k, j) => (
          <Fragment key={j}>
            {j > 0 && <b>＋</b>}
            <Glyph key={k} entry={dict.get(k)!} />
          </Fragment>
        ))}
      </span>
    )
  })
}

export function Commands({ input, dict }: { input: string; dict: Map<string, Entry> }) {
  return (
    <div className="commands">
      <Pieces tokens={parse(input, dict)} dict={dict} />
    </div>
  )
}
