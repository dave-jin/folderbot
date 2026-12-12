/**
 * 루트 밖 문서 (RO · 2026-12-12 Dave: «루트 밖의 문서도 문서로 보여져야 해. 다만 루트 밖 문서라는 UI 적 표시가 포함된 채로»).
 *
 * 종전에는 볼트(PARA)·참조 폴더 밖 경로를 호스트 `guard(roots)` 가 막아, 답 속 `/Volumes/…/dev/…/LAYOUT.md` 같은 경로가
 * 칩이 되지 않고 글자로 남았다. 이제 **그 맥의 어디든** 문서 창으로 연다 — 단 비밀이 드는 자리는 막는다(Dave 카드 «어디든 ·
 * 비밀 자리만 막기»). 폰이 원격으로 붙으므로, 막지 않으면 짝지은 기기 토큰 하나로 맥의 열쇠 파일을 읽을 수 있게 된다.
 *
 * 경로 표기는 하나로 둔다 — 봇 폴더 기준 `../` 사슬(`relFrom`). 호스트는 `join(bot.abs, rel)` 로 그대로 풀고,
 * 화면은 `rootOutAbs` 로 «볼트 밖인가» 와 보여 줄 절대 경로를 얻는다.
 * 여기는 순수 함수만 — 화면과 호스트가 같은 판정을 쓴다.
 */

/** 슬래시 경로를 접는다 — `.`·`..`·겹친 `/` 를 푼다. 맨 위(`/`) 위로는 못 올라간다 */
export function posixNorm(p: string): string {
  const abs = p.startsWith('/')
  const out: string[] = []
  for (const s of p.split('/')) {
    if (!s || s === '.') continue
    if (s === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else if (!abs) out.push('..') }
    else out.push(s)
  }
  return (abs ? '/' : '') + out.join('/')
}

/** `base` 에서 `abs` 로 가는 상대 경로(`../` 사슬). 둘 다 절대 경로여야 한다 */
export function relFrom(base: string, abs: string): string {
  const a = posixNorm(base).split('/').filter(Boolean), b = posixNorm(abs).split('/').filter(Boolean)
  let i = 0
  while (i < a.length && i < b.length && a[i].normalize('NFC') === b[i].normalize('NFC')) i++
  return [...a.slice(i).map(() => '..'), ...b.slice(i)].join('/')
}

/** 봇 폴더 기준 rel → 절대 경로 */
export const absOfBotRel = (botAbs: string, rel: string): string => posixNorm(`${botAbs}/${rel}`)

const under = (base: string, abs: string): boolean => {
  const b = posixNorm(base).normalize('NFC'), q = abs.normalize('NFC')
  return q === b || q.startsWith(b === '/' ? '/' : b + '/')
}

/** 이 rel 이 볼트 루트 밖이면 그 절대 경로, 안이면 null. `root` 가 비면(모름) null */
export function rootOutAbs(root: string, botAbs: string, rel: string): string | null {
  if (!root || !botAbs || !rel || !rel.startsWith('../')) return null
  const abs = absOfBotRel(botAbs, rel)
  return under(root, abs) ? null : abs
}

/** 홈 아래면 `~/…` 로 — 띠에 보일 때만 쓴다 */
export function tildePath(abs: string, home?: string): string {
  if (!home) return abs
  const h = posixNorm(home)
  return abs === h ? '~' : abs.startsWith(h + '/') ? `~${abs.slice(h.length)}` : abs
}

/**
 * 🔒 비밀이 드는 자리 — 루트 밖이어도 내용을 보내지 않는다.
 * 폴더(어느 깊이든): `.ssh` `.gnupg` `.aws` `.kube` `.docker` `.password-store` `Keychains` `1Password`
 *   · `.config/secrets` `.config/gh` `.config/op` · `~/Library` 의 앱 데이터·쿠키·키체인·메일·메시지·컨테이너
 *   (Folder Bot 자기 설정 `Application Support/folderbot` — 기기 토큰·VAPID 키 — 도 여기 든다)
 *   ⚠ `folderbot` 이라는 이름 자체는 막지 않는다 — 리포(`dev/folderbot`)가 그 이름이다
 * 파일: `.env`·`.env.*`·`*.pem`·`*.key`·`*.p12`·`*.pfx`·`*.keychain(-db)`·`id_rsa|id_ed25519|id_ecdsa|id_dsa`(+`.pub` 아닌 것)
 *   · `.netrc` `.npmrc` `.pypirc` `.credentials.json` `credentials` `credentials.json` `secrets.json` `token.json`
 * ⚠ 넓게 막는 쪽이 맞다 — 못 여는 것은 «열지 않는 파일» 카드로 알 수 있지만, 새어 나간 열쇠는 못 되돌린다.
 */
const SECRET_DIRS = new Set(['.ssh', '.gnupg', '.aws', '.kube', '.docker', '.password-store', 'keychains', '1password'])
const SECRET_PAIRS = [['.config', 'secrets'], ['.config', 'gh'], ['.config', 'op'],
  ['library', 'application support'], ['library', 'cookies'], ['library', 'keychains'], ['library', 'mail'], ['library', 'messages'], ['library', 'containers'], ['library', 'group containers']]
const SECRET_FILES = new Set(['.netrc', '.npmrc', '.pypirc', '.credentials.json', 'credentials', 'credentials.json', 'secrets.json', 'token.json', '.git-credentials'])
export function isSecretPath(abs: string): boolean {
  const parts = posixNorm(abs).split('/').filter(Boolean).map((s) => s.normalize('NFC').toLowerCase())
  if (!parts.length) return false
  const name = parts[parts.length - 1]
  const dirs = parts.slice(0, -1)
  if (dirs.some((d) => SECRET_DIRS.has(d))) return true
  for (let i = 0; i + 1 < parts.length; i++) if (SECRET_PAIRS.some(([a, b]) => parts[i] === a && parts[i + 1] === b)) return true
  if (SECRET_DIRS.has(name)) return true
  if (SECRET_FILES.has(name)) return true
  if (name === '.env' || name.startsWith('.env.')) return true
  if (/\.(pem|key|p12|pfx|keychain|keychain-db|kdbx|asc|gpg)$/.test(name)) return true
  if (/^id_(rsa|ed25519|ecdsa|dsa)(?!.*\.pub$)/.test(name)) return true
  return false
}
