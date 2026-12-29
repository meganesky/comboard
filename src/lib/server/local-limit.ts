// ループバック専用。転送元IPヘッダーに依存せず、成功・失敗ともに数える。
export function localLimiter(now = () => performance.now()) {
  const attempts = new Map<string, number[]>()
  return (scope: 'guest' | 'settings', owner?: number) => {
    const time = now()
    for (const [key, times] of attempts) {
      while (times.length && times[0] <= time - 60_000) times.shift()
      if (!times.length) attempts.delete(key)
    }
    const key = scope + ':' + (owner ?? 'all')
    const times = attempts.get(key) ?? []
    // 設定枠を別にして、ゲストの連投中も所有者が無効化できるようにする。
    if (times.length >= (owner === undefined ? 30 : 6)) return false
    if (owner !== undefined && time - times[times.length - 1] < 1000) return false
    times.push(time)
    attempts.set(key, times)
    return true
  }
}
