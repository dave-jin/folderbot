/**
 * 자동 압축 — 언제 `/compact` 를 돌리나 (2026-10-02 Dave: *«적절한 시점에는 항상 자동 compress 로 토큰을 줄여야 해»*).
 *
 * 압축도 한 턴이다 — 컨텍스트를 한 번 다 읽고 요약을 쓴다. 그래서 «작을 때 자주» 는 손해고, 아래 두 때에만 한다.
 *  ① **턴이 끝났는데 컨텍스트가 70% 를 넘었거나, 기본 무게에서 정한 만큼 늘었다**(아래 CW · 루틴은 70% 만) — 다음 턴부터 매번 큰 컨텍스트를 다시 읽는 비용을 줄인다.
 *  ② **소통 세션을 6시간 넘게 안 썼다가 다시 쓴다**(컨텍스트 30% 이상일 때) — 봇끼리 오간 말은 서로 상관없는 일이
 *     쌓이므로, 새 일을 받기 전에 지난 것을 요약해 둔다. 잠든 세션을 압축하려고 일부러 깨우지는 않는다(쓸 때만).
 * ⛔ Codex 는 `/compact` 가 없다. ⛔ 방금 압축했으면(10분) 다시 안 한다 — 압축 뒤 측정값이 늦게 오면 고리가 된다.
 */
export const COMPACT_AFTER_RATIO = 0.7
/**
 * BV-1 · **절대값 기준** (2026-10-09 · 소통 재설계). 1M 창에서 70% 는 70만 토큰이라 압축이 사실상 안 돌았다
 * (할일이 채널 56만 토큰 · 열흘에 네 번). 15만 토큰을 넘으면 비율과 상관없이 턴 끝에 압축한다.
 */
export const COMPACT_AFTER_TOKENS = 150_000
/**
 * 🔴 **CW · 기본 무게를 빼고 센다** (2026-12-28 Dave «깨우기와 압축 기준 먼저»). 지침·도구 목록이 커지면서 새 세션이 첫 호출부터
 * 12만~17만 토큰이 됐다. 15만을 총량으로 세면 압축해도 다시 15만을 넘어, 14일 동안 사람 채팅 349번 · 폴더 봇 소통 536번을 압축했고
 * 할일이 채널은 24번 갈아탔다. 그래서 세션의 첫 호출 크기(`ctxBase` · 압축하면 그 뒤 첫 호출)를 기억하고 **거기서 늘어난 만큼**만 센다.
 *  - 사람 채팅 15만 — 원래 뜻(대화가 15만 쌓이면)
 *  - 소통 4만 — 몇 시간에 한 번 깨어나 캐시가 식은 채 통째로 다시 읽으므로 짧게 둔다
 *  - 루틴은 턴 끝에 압축하지 않는다 — 끝난 루틴 세션은 다시 안 쓴다(사람이 이어받으면 채팅 기준)
 *  - 채널 갈아타기 10만
 * 기본 무게를 아직 모르는 옛 세션은 종전대로 총량 15만 — 한 번 압축(갈아타기)하면 그 뒤로 새 기준이 선다.
 */
export const COMPACT_GROW_CHAT = 150_000
export const COMPACT_GROW_COMM = 40_000
export const ROTATE_GROW = 100_000
/** 이만큼도 안 늘었으면 비율이 높아도 압축하지 않는다 — 줄일 것이 없다(창이 작은 모델에서 턴마다 압축하던 고리) */
export const COMPACT_MIN_GAIN = 30_000
export const COMPACT_IDLE_MS = 6 * 3600_000
export const COMPACT_IDLE_RATIO = 0.3
export const COMPACT_COOLDOWN_MS = 10 * 60_000

export interface CompactInput {
  vendor?: 'claude' | 'codex'
  ctx?: { used: number; window: number }
  /** CW · 기본 무게 — 세션(또는 압축 뒤) 첫 호출의 크기 */
  ctxBase?: number
  compactedAt?: number
  lastActivity: number
  comm?: boolean
  routine?: string
  adopted?: boolean
}
/** 기본 무게에서 늘어난 토큰 — 기본 무게를 모르면 null */
export function grownOf(s: { ctx?: { used: number }; ctxBase?: number }): number | null {
  return s.ctx && s.ctxBase ? Math.max(0, s.ctx.used - s.ctxBase) : null
}
const k = (n: number) => `${Math.round(n / 1000)}k`

/**
 * BV-2 · **채널 세션 갈아타기** (2026-10-09 소통 재설계). 연결 상대의 채널은 오래 쓰는 세션이라 압축을 거듭하면 요약의 요약이 된다.
 * 기본 무게에서 10만 토큰이 늘거나(CW) 7일이 지나면 인수인계를 쓰고 같은 이름의 새 세션으로 갈아탄다(압축보다 먼저 본다).
 */
export const ROTATE_AFTER_MS = 7 * 24 * 3600_000
export function rotateReason(s: { ctx?: { used: number; window: number }; ctxBase?: number; createdAt: number }, now = Date.now()): string | null {
  const grown = grownOf(s)
  if (grown !== null) { if (grown >= ROTATE_GROW) return `대화 ${k(grown)} 토큰이 쌓임` }
  else if (s.ctx && s.ctx.used >= COMPACT_AFTER_TOKENS) return `컨텍스트 ${Math.round(s.ctx.used / 1000)}k 토큰`
  if (now - s.createdAt >= ROTATE_AFTER_MS) return `${Math.floor((now - s.createdAt) / (24 * 3600_000))}일 쓴 채널`
  return null
}

/** 압축할 때면 화면에 적을 이유 한 줄, 아니면 null */
export function compactReason(s: CompactInput, when: 'after' | 'before', now = Date.now()): string | null {
  if (s.vendor === 'codex' || !s.ctx || !s.ctx.window) return null
  if (s.compactedAt && now - s.compactedAt < COMPACT_COOLDOWN_MS) return null
  const ratio = s.ctx.used / s.ctx.window, pct = Math.round(ratio * 100)
  if (when === 'after') {
    const grown = grownOf(s)
    if (ratio >= COMPACT_AFTER_RATIO) return grown !== null && grown < COMPACT_MIN_GAIN ? null : `컨텍스트 ${pct}%`
    if (s.routine && !s.adopted) return null
    if (grown !== null) return grown >= (s.comm ? COMPACT_GROW_COMM : COMPACT_GROW_CHAT) ? `대화 ${k(grown)} 토큰이 쌓임(컨텍스트 ${pct}%)` : null
    return s.ctx.used >= COMPACT_AFTER_TOKENS ? `컨텍스트 ${Math.round(s.ctx.used / 1000)}k 토큰(${pct}%)` : null
  }
  if (!s.comm || now - s.lastActivity < COMPACT_IDLE_MS || ratio < COMPACT_IDLE_RATIO) return null
  return `${Math.floor((now - s.lastActivity) / 3600_000)}시간 쉰 소통 세션 · 컨텍스트 ${pct}%`
}
