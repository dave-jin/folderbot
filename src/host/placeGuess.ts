import { appendFileSync, existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { GUESS_SYSTEM, guessPrompt, guessStats, placeDesc, readGuess, type Guess, type GuessLog, type GuessPlace } from '../core/placeGuess'
import type { Bot } from '../core/types'
import { oneShot } from './oneShot'

/** OT 3단계 · 어느 프로젝트의 일인지 가리기 — 셈은 `core/placeGuess`, 여기는 폴더를 읽고 Haiku 에게 묻고 누른 결과를 적는다 */
const read = (dir: string, name: RegExp): string => { try { const f = readdirSync(dir).find((n) => name.test(n)); return f ? readFileSync(join(dir, f), 'utf8').slice(0, 20_000) : '' } catch { return '' } }
export function guessPlaces(bots: Bot[]): GuessPlace[] {
  return bots.filter((b) => !b.orchestrator).map((b) => ({ id: b.id, name: b.rel.split('/').pop() || b.name, desc: placeDesc(read(b.abs, /^claude\.md$/i), read(b.abs, /^readme\.md$/i)) }))
}
export async function askPlace(bots: Bot[], first: string, bin?: string): Promise<Guess | null> {
  const places = guessPlaces(bots); if (!places.length || !first.trim()) return null
  const r = await oneShot(guessPrompt(places, first), { model: 'haiku', system: GUESS_SYSTEM, bin, dir: 'folderbot-place' })
  return r.ok ? readGuess(r.out, places) : null
}
/** 제안과 누른 결과 — 앱 데이터의 줄 기록. 대화 글은 적지 않는다(번호와 결과만) */
export class GuessBook {
  constructor(private file: string) {}
  write(x: GuessLog): void { try { appendFileSync(this.file, `${JSON.stringify(x)}\n`) } catch { /* 못 적어도 제안은 된다 */ } }
  all(): GuessLog[] { if (!existsSync(this.file)) return []; return readFileSync(this.file, 'utf8').split('\n').flatMap((l) => { try { return l ? [JSON.parse(l) as GuessLog] : [] } catch { return [] } }) }
  stats(since = 0): ReturnType<typeof guessStats> { return guessStats(this.all(), since) }
}
