// 소리 묶음 (SO · 2026-12-27) — `sounds/sounds.enc` 만 저장소에 있고, 앱을 지을 때 풀어 넣는다.
// 🔴 왜 잠그나: 소리는 ElevenLabs 로 만들었다. 앱에 넣어 쓰는 것은 되지만 소리 파일을 따로 나눠 주는 것은 약관이 막는다.
//    이 저장소는 공개 · MIT 라 파일을 그대로 올리면 «누구나 떼어 써도 된다» 가 된다. 열쇠가 없으면 앱은 스스로 만드는 소리로 운다.
// 쓰는 법: `node scripts/sounds.mjs stage <완성 폴더>` 이 맥에서 바로 듣기 · `seal` 새 열쇠로 잠그고 열쇠를 GitHub 비밀값 SOUND_KEY 에 넣는다(화면에 안 찍는다)
//         `open [--must]` SOUND_KEY 로 푼다 — 배포(CI)는 --must 라 열쇠가 없거나 틀리면 빌드가 멈춘다
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'sounds'), OPEN = join(ROOT, 'open')
export const PACK = join(OPEN, 'sounds.pack'), ALERT = join(OPEN, 'FolderBot.aiff'), ENC = join(ROOT, 'sounds.enc')

/** 머리 길이(4바이트) + 머리(JSON) + 소리들. 읽는 쪽은 `src/core/soundPack.ts` */
export function writePack(meta, bytesOf) {
  const head = {}, parts = []; let at = 0
  for (const [k, m] of Object.entries(meta)) { const b = bytesOf(m.file), { file: _f, ...rest } = m; head[k] = { ...rest, at, size: b.length }; parts.push(b); at += b.length }
  const h = Buffer.from(JSON.stringify(head)), n = Buffer.alloc(4); n.writeUInt32LE(h.length); return Buffer.concat([n, h, ...parts])
}
export function seal(plain, key) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv), body = Buffer.concat([c.update(plain), c.final()]); return Buffer.concat([iv, c.getAuthTag(), body]) }
export function unseal(b, key) { const d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]) }
/** 빌드가 쓴다 — 풀린 묶음이 있으면 그 내용과 이름, 없으면 null */
export function staged() { if (!existsSync(PACK)) return null; const source = readFileSync(PACK); return { source, fileName: `assets/sounds-${createHash('sha256').update(source).digest('hex').slice(0, 10)}.pack` } }

const both = () => writePack({ pack: { file: PACK }, alert: { file: ALERT } }, (f) => readFileSync(f))
function split(b) { const n = b.readUInt32LE(0), h = JSON.parse(b.subarray(4, 4 + n).toString()), cut = (m) => b.subarray(4 + n + m.at, 4 + n + m.at + m.size); mkdirSync(OPEN, { recursive: true }); writeFileSync(PACK, cut(h.pack)); writeFileSync(ALERT, cut(h.alert)) }
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, arg] = process.argv.slice(2)
  if (cmd === 'stage') {
    const dir = arg, meta = JSON.parse(readFileSync(join(dir, '차림표.json'), 'utf8')); mkdirSync(OPEN, { recursive: true })
    writeFileSync(PACK, writePack(meta, (f) => readFileSync(join(dir, f)))); writeFileSync(ALERT, readFileSync(join(dir, 'FolderBot.aiff'))); console.log(`풀린 묶음 ${Object.keys(meta).length}가지 + 알림음 → sounds/open`)
  } else if (cmd === 'seal') {
    const key = randomBytes(32), enc = seal(both(), key); if (!unseal(enc, key).equals(both())) throw new Error('다시 풀어 보니 달라요')
    execFileSync('gh', ['secret', 'set', 'SOUND_KEY'], { input: key.toString('base64'), stdio: ['pipe', 'inherit', 'inherit'], cwd: dirname(ROOT) }); writeFileSync(ENC, enc); console.log(`잠근 묶음 ${Math.round(enc.length / 1024)}KB → sounds/sounds.enc`)
  } else if (cmd === 'open') {
    const must = arg === '--must', k = process.env.SOUND_KEY
    if (!k || !existsSync(ENC)) { console.log(`소리 묶음을 풀지 않았어요 — ${k ? 'sounds.enc 가 없어요' : 'SOUND_KEY 가 없어요'}. 앱은 스스로 만드는 소리로 울려요`); process.exit(must ? 1 : 0) }
    split(unseal(readFileSync(ENC), Buffer.from(k, 'base64'))); console.log('소리 묶음을 풀었어요')
  } else { console.error('stage <폴더> | seal | open [--must]'); process.exit(1) }
}
