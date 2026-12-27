/**
 * 소리 묶음 읽기 (SO · 2026-12-27) — 머리 길이(4바이트 LE) + 머리(JSON) + 소리들. 쓰는 쪽은 `scripts/sounds.mjs`.
 * 깨진 묶음이면 null — 부르는 쪽은 스스로 만드는 소리로 물러난다.
 */
export interface Cut {
  bytes: Uint8Array
  /** 째깍 — 사이(초) · 한 번의 길이(초) · 몇 번이 한 줄에 이어져 있나 */
  every?: number; len?: number; n?: number
  /** 이어지는 소리 — 되풀이할 자리(초). 앞뒤 여분은 mp3 가 덧붙이는 빈칸을 피하려고 둔 것 */
  loop?: [number, number]
}
export type SoundPack = Record<string, Cut>
export function readPack(buf: ArrayBuffer): SoundPack | null {
  try {
    const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Record<string, Omit<Cut, 'bytes'> & { at: number; size: number }>, out: SoundPack = {}
    for (const [k, { at, size, ...m }] of Object.entries(head)) out[k] = { ...m, bytes: new Uint8Array(buf, 4 + n + at, size) }
    return Object.keys(out).length ? out : null
  } catch { return null }
}
