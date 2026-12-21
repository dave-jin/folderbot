import { execFile } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, utimesSync } from 'node:fs'
import { basename, join } from 'node:path'
import { mediaKind } from '../core/media'
import { dataDir, ensureDir } from './paths'

/**
 * DZ · 채팅 속 미리보기의 작은 그림 (2026-12-21) — 그림은 줄여서, PDF 는 첫 쪽, html 은 첫 화면.
 *
 * 맥에 이미 있는 것으로 만든다 — `sips`(그림 · PDF) · `qlmanage`(html). 실측(맥미니): PDF 24개 실패 0 · 중앙 0.43초, html 8개 실패 0 · 중앙 0.61초.
 * 🔴 html 은 **스크립트가 돌지 않고 바깥 주소도 부르지 않는다**(qlmanage · 로컬 서버로 확인 — 요청 0건). 봇이 만든 html 이 저절로 도는 일은 없다.
 * ⚠ 못 만들면 `null` 이다(맥이 아님 · 깨진 파일 · 8초 넘음) — 화면이 그림은 원본으로, 나머지는 종이 모양으로 대신한다.
 * ⚠ 한 번에 둘까지만 만든다. 만든 것은 데이터 폴더에 두고(판 = 크기 + 수정 시각) 400개를 넘으면 오래 안 본 것부터 치운다.
 */
const SIZE = 640, KEEP = 400, LIMIT = 8000
const dir = () => ensureDir(join(dataDir(), 'thumbs'))
let busy = 0; const line: (() => void)[] = []
const making = new Map<string, Promise<string | null>>()
const run = (bin: string, args: string[]) => new Promise<boolean>((ok) => execFile(bin, args, { timeout: LIMIT, killSignal: 'SIGKILL' }, (e) => ok(!e)))

async function make(abs: string, out: string): Promise<string | null> {
  if (busy >= 2) await new Promise<void>((go) => line.push(go))
  busy++
  const tmp = join(dir(), `tmp-${randomBytes(6).toString('hex')}`)
  try {
    mkdirSync(tmp)
    let made = join(tmp, 'o.jpg')
    if (mediaKind(abs) === 'html') { made = join(tmp, `${basename(abs)}.png`); await run('/usr/bin/qlmanage', ['-t', '-s', String(SIZE), '-o', tmp, abs]) }
    else await run('/usr/bin/sips', ['-s', 'format', 'jpeg', '-Z', String(SIZE), abs, '--out', made])
    if (!existsSync(made) || !statSync(made).size) return null
    renameSync(made, out); sweep(); return out
  } catch { return null } finally { rmSync(tmp, { recursive: true, force: true }); busy--; line.shift()?.() }
}
function sweep(): void {
  const all = readdirSync(dir()).filter((n) => /\.(jpg|png)$/.test(n)).map((n) => { const p = join(dir(), n); try { return { p, at: statSync(p).mtimeMs } } catch { return { p, at: 0 } } })
  if (all.length > KEEP) for (const x of all.sort((a, b) => a.at - b.at).slice(0, all.length - KEEP + 40)) rmSync(x.p, { force: true })
}
/** 작은 그림의 자리 — 못 만들면 null */
export function thumbOf(abs: string): Promise<string | null> {
  const kind = mediaKind(abs)
  if (process.platform !== 'darwin' || !kind || !['image', 'pdf', 'html'].includes(kind) || /\.svg$/i.test(abs)) return Promise.resolve(null)
  const st = statSync(abs)
  const out = join(dir(), `${createHash('sha1').update(`${abs}\n${st.size}\n${st.mtimeMs}`).digest('hex')}.${kind === 'html' ? 'png' : 'jpg'}`)
  if (existsSync(out)) { try { utimesSync(out, new Date(), new Date()) } catch { /* 시각을 못 고쳐도 쓴다 */ } return Promise.resolve(out) }
  let p = making.get(out)
  if (!p) { p = make(abs, out).finally(() => making.delete(out)); making.set(out, p) }
  return p
}
