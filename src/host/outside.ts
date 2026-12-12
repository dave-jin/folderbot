import { createHash } from 'node:crypto'
import { appendFileSync, copyFileSync, existsSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { basename, join, resolve, sep } from 'node:path'
import { isSecretPath } from '../core/outside'
import { dataDir, ensureDir } from './paths'

/**
 * 루트 밖 문서 — 호스트 쪽 (RO · 2026-12-12 Dave 카드 «어디든 · 비밀 자리만 막기» · «고칠 수 있게»).
 * 판정은 `core/outside.ts` 가 하고, 여기는 디스크를 보는 일만 한다.
 */

/** 비밀 자리라 내용을 안 보낸다 — 화면은 «열지 않는 파일이에요» 카드로 그린다 */
export class SecretPath extends Error { constructor() { super('비밀이 드는 자리라 열지 않아요') } }

/** 이름으로 보고, 있으면 **실제 자리(심링크를 푼 곳)** 로도 본다 — `/tmp/x → ~/.ssh/id_ed25519` 를 막는다. 호스트 데이터 폴더도 막는다 */
export function secretAt(abs: string): boolean {
  const data = resolve(dataDir())
  const hit = (p: string) => isSecretPath(p) || p === data || p.startsWith(data + sep)
  if (hit(abs)) return true
  try { if (existsSync(abs) && hit(realpathSync(abs))) return true } catch { /* 못 읽으면 이름만으로 */ }
  return false
}

const two = (n: number) => String(n).padStart(2, '0')
/** 이전 판을 며칠 남기나 — 지난 것은 저장할 때 함께 치운다 */
export const PREV_DAYS = 30

/**
 * 🔴 루트 밖 파일을 덮기 **전에** 지금 판을 호스트 데이터 폴더에 남긴다.
 *    루트 밖에는 Dropbox 사본도 휴지통(`.folderbot/trash`)도 없다 — 이게 유일한 되돌릴 길이다.
 *    자리: `<데이터>/outside-prev/YYYY-MM-DD/HHMMSS_<경로 해시 8>_<이름>` · 장부 `outside-prev/log.jsonl`(시각·원래 경로·사본).
 *    ⚠ 볼트(Dropbox)에는 두지 않는다 — 루트 밖 파일을 동기화 폴더로 퍼 나르게 된다.
 */
export function keepPrev(abs: string, now = Date.now()): string | null {
  if (!existsSync(abs)) return null
  const base = ensureDir(join(dataDir(), 'outside-prev'))
  const d = new Date(now)
  const day = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
  const dir = ensureDir(join(base, day))
  const copy = join(dir, `${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}_${createHash('sha256').update(abs).digest('hex').slice(0, 8)}_${basename(abs)}`)
  copyFileSync(abs, copy)
  try { appendFileSync(join(base, 'log.jsonl'), JSON.stringify({ at: now, abs, copy }) + '\n') } catch { /* 장부를 못 써도 사본은 남는다 */ }
  // 지난 날짜 폴더 치우기 — 이름이 날짜라 이름으로 본다
  const cut = now - PREV_DAYS * 86_400_000
  try { for (const n of readdirSync(base)) { if (!/^\d{4}-\d{2}-\d{2}$/.test(n)) continue; const t = new Date(`${n}T00:00:00`).getTime(); if (t < cut) rmSync(join(base, n), { recursive: true, force: true }) } } catch { /* 다음 저장 때 */ }
  return copy
}
