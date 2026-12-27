import { colorAllowed } from './botColor'
import { parse as parseYaml } from 'yaml'
import { idSlug } from './fbmf'

/**
 * 연결(Bridge) 설정 — 볼트 `.claude/bridges.yml` (연결 R1 · 2026-10-09).
 * 자리를 `.folderbot/` 이 아니라 `.claude/` 로 한 이유: `.folderbot` 은 앱 상태 자리라 폴더 감시가 무시한다 —
 * 사람이 고쳐도 다시 안 읽힌다. 오케스트레이터 루틴(`.claude/routines.yml`) 옆에 두면 같은 감시로 다시 읽힌다.
 *
 * ```yaml
 * runs_copy: "2. Area/개인_비서실/할일이/싱크/운영/runs"   # 선택 — 루틴 실행 기록 사본 자리
 * bridges:
 *   - id: halili                 # ASCII · 편지 id 의 보낸쪽 이름과 같게
 *     name: 할일이
 *     icon: ✅                   # 채널 세션 이름 앞에 붙는 표지(화면의 상대 아이콘은 말풍선 캐릭터)
 *     color: "#f0a8c0"           # 선택 — 말풍선 캐릭터 몸 색 · 봇 색 판 12색 중 하나(없으면 id 로 정한다)
 *     mailbox: "2. Area/개인_비서실/할일이/싱크"   # 볼트 기준(또는 절대 경로)
 *     deliver_to: { bot: orch, session: "✅ 할일이 채널" }
 *     may_send: [orch]
 *     trust: propose             # read | propose | act
 *     host: mac-mini             # 이 이름의 호스트만 편지를 가져간다(두 맥이 같은 볼트를 열 때 두 번 넣지 않게)
 *     since: 2026-10-09T20:00:00+09:00   # 처음 켤 때 이 시각 뒤의 편지만 넣는다(없으면 이미 있던 편지는 «본 것»)
 * ```
 */
export type Trust = 'read' | 'propose' | 'act'
export const TRUSTS: readonly Trust[] = ['read', 'propose', 'act']
/**
 * 🔴 CN · «Dave 말» 편지가 열 수 있는 도구 (2026-10-19 Dave «만들기는 바로·옮기기는 폰 승인»).
 * Dave 는 할일이와 말한다. 할일이가 «Dave 말» 로 옮긴 편지면 **되돌리기 쉬운 두 가지**(새 폴더 만들기·봇 켜기)는 그 턴에서 바로 한다.
 * 옮기기·이름 바꾸기·은퇴는 여기 넣을 수 없다 — 편지 한 통이 Dave 말인지는 상대의 말뿐이라, 되돌리기 어려운 일은 사람 승인을 거친다.
 */
export const DAVE_MAY: readonly string[] = ['folder_create', 'bot_start']

export interface PeerDef {
  id: string
  name: string
  icon: string
  /** 말풍선 캐릭터 몸 색 — 봇 색 판(`botColor.PALETTE`) 안의 색만 · 없으면 화면이 id 로 정한다 */
  color?: string
  mailbox: string
  deliver: { bot: string; session: string }
  maySend: string[]
  trust: Trust
  /** CN · «Dave 말» 편지의 턴에서만 여는 도구(`DAVE_MAY` 안) — yml `dave_may: [folder_create, bot_start]` · 없으면 아무것도 안 연다 */
  daveMay: string[]
  host?: string
  since?: number
  enabled: boolean
  /**
   * BQ-8 · 급한 편지를 쓰면 상대를 깨운다 — 웹훅(`env`: 주소·키는 0600 env 파일 · 키체인 아님 · 2026-10-09 Dave) 또는
   * DA · 메일(`mail`·`from`: 상대 자동화의 «메일이 오면» 트리거 · 2026-10-24 Dave «긴급 메일은 Folder Bot 이 자동으로»)
   */
  wake?: { env?: string; mail?: string; from?: string }
  /**
   * 🔴 EB · 무엇에 깨우나 (2026-12-04 Dave 승인 · 할일이 편지 20261204-090111-halili-a521).
   * 급한 편지(`urgent`)는 늘 깨운다. 그 밖은 이 목록 — `needs_human`(사람 결정 필요) · 편지 종류(`done` · `reply` · …).
   * yml 에 `wake_on` 이 없으면 `[needs_human]` — 12월 편지 93통 중 급함 0 · 사람 결정 30 이라 급함만으로는 한 번도 안 울렸다.
   */
  wakeOn: string[]
  /**
   * DA · `folderbot ask` 로 이 상대가 바로 부를 수 있는 봇 — `orch` · 봇 id · 폴더 이름 · 볼트 경로 · 경로 글롭(`2. Area/*`).
   * 비면 받는 봇(`deliver_to`) 하나만. 폴더 봇마다 «<icon> <name> 채널» 이 따로 생긴다(2026-10-24 Dave «폴더 봇 직접 · 시키기까지»)
   */
  mayAsk: string[]
  /** BT · `folderbot todo` 로 할 일을 바로 읽고 고칠 수 있나 — yml `may_todo: true` (2026-12-26 Dave «할일이는 근거 있으면 바로») */
  mayTodo?: true
  /** BQ-8 · 이 시간 안에 상대의 신호(커서 갱신·편지)가 없으면 «상대 끊김» */
  expectEveryMs?: number
  /** 끊겼을 때 따로 울릴 명령 — 메시지가 마지막 인자로 붙는다 */
  fallbackNotify?: string
  /** BQ-11 · 상대가 웹훅으로 편지를 넣을 때 쓰는 토큰 파일(TOKEN=…) — 같은 tailnet·이 맥에서만 받는다 */
  inbound?: { env: string }
}
export interface BridgesConfig { peers: PeerDef[]; runsCopy?: string; errors: string[] }

export function parseBridges(text: string): BridgesConfig {
  const errors: string[] = []
  let y: unknown
  try { y = parseYaml(text) } catch (e) { return { peers: [], errors: [`bridges.yml 을 못 읽었어요 — ${(e as Error).message}`] } }
  const doc = (y && typeof y === 'object' ? y : {}) as Record<string, unknown>
  const list = Array.isArray(doc.bridges) ? doc.bridges : []
  const peers: PeerDef[] = []
  const seen = new Set<string>()
  list.forEach((raw, i) => {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
    const id = String(r.id ?? '').trim()
    if (!id || idSlug(id) !== id) { errors.push(`${i + 1}번째 연결: id 는 소문자 ASCII·숫자·하이픈이어야 해요(받은 값 «${id}»)`); return }
    if (seen.has(id)) { errors.push(`연결 «${id}» 가 두 번 있어요`); return }
    const mailbox = String(r.mailbox ?? '').trim()
    if (!mailbox) { errors.push(`연결 «${id}»: mailbox 가 없어요`); return }
    seen.add(id)
    const name = String(r.name ?? id).trim() || id
    const icon = String(r.icon ?? '✉️').trim() || '✉️'
    const color = r.color === undefined ? '' : String(r.color).trim().toLowerCase()
    if (color && !colorAllowed(color)) errors.push(`연결 «${id}»: color 는 봇 색 판 12색 중 하나예요 — 색은 id 로 정해요`)
    const d = (r.deliver_to && typeof r.deliver_to === 'object' ? r.deliver_to : {}) as Record<string, unknown>
    const trust = TRUSTS.includes(String(r.trust) as Trust) ? (String(r.trust) as Trust) : 'propose'
    if (r.trust !== undefined && trust !== r.trust) errors.push(`연결 «${id}»: trust 는 read · propose · act 중 하나예요 — propose 로 둬요`)
    const mayRaw = Array.isArray(r.dave_may) ? (r.dave_may as unknown[]).map((x) => String(x).trim()) : r.dave_may === undefined ? [] : null
    if (mayRaw === null) errors.push(`연결 «${id}»: dave_may 는 목록이에요(예: [folder_create, bot_start])`)
    const daveMay = (mayRaw ?? []).filter((x, k, a) => DAVE_MAY.includes(x) && a.indexOf(x) === k)
    for (const x of mayRaw ?? []) if (!DAVE_MAY.includes(x)) errors.push(`연결 «${id}»: dave_may 에 «${x}» 는 못 넣어요 — ${DAVE_MAY.join(' · ')} 만 돼요(옮기기·은퇴는 사람 승인)`)
    const since = r.since === undefined ? undefined : Date.parse(String(r.since))
    if (r.since !== undefined && !Number.isFinite(since)) errors.push(`연결 «${id}»: since 를 시각으로 못 읽었어요`)
    let wake: PeerDef['wake']
    const wk = (r.wake && typeof r.wake === 'object' ? r.wake : {}) as Record<string, unknown>
    if (r.wake === true) wake = { env: `~/.config/secrets/folderbot-bridge-${id}.env` }
    else if (wk.env || wk.mail) {
      // EB · 웹훅과 메일을 함께 적을 수 있다 — 둘 다 있으면 둘 다 울린다(종전에는 env 가 있으면 메일을 버렸다)
      const w: NonNullable<PeerDef['wake']> = {}
      if (wk.env) w.env = String(wk.env)
      if (wk.mail) {
        const mail = String(wk.mail).trim(), from = String(wk.from ?? '').trim()
        if (!EMAIL.test(mail) || !EMAIL.test(from)) errors.push(`연결 «${id}»: 메일 깨우기는 { mail: 받는 주소, from: 보내는 계정 } 둘 다 메일 주소여야 해요`)
        else { w.mail = mail; w.from = from }
      }
      if (w.env || w.mail) wake = w
    } else if (r.wake !== undefined && r.wake !== false) errors.push(`연결 «${id}»: wake 는 true · { env: 파일 } · { mail, from } · 둘 다 중 하나예요`)
    const onRaw = r.wake_on === undefined ? null : Array.isArray(r.wake_on) ? (r.wake_on as unknown[]).map((x) => String(x).trim()) : [String(r.wake_on).trim()]
    for (const x of onRaw ?? []) if (!WAKE_ON.includes(x)) errors.push(`연결 «${id}»: wake_on 에 «${x}» 는 못 넣어요 — ${WAKE_ON.join(' · ')} 중에서요`)
    const wakeOn = onRaw === null ? [...WAKE_ON_DEFAULT] : onRaw.filter((x, k, a) => WAKE_ON.includes(x) && x !== 'urgent' && a.indexOf(x) === k)
    const askRaw = Array.isArray(r.may_ask) ? (r.may_ask as unknown[]).map((x) => String(x).normalize('NFC').trim()).filter(Boolean) : r.may_ask === undefined ? [] : null
    if (askRaw === null) errors.push(`연결 «${id}»: may_ask 는 목록이에요(예: [orch, "2. Area/*"])`)
    if (r.may_todo !== undefined && typeof r.may_todo !== 'boolean') errors.push(`연결 «${id}»: may_todo 는 true 나 false 예요`)
    let inbound: { env: string } | undefined
    if (r.inbound === true) inbound = { env: `~/.config/secrets/folderbot-bridge-${id}-in.env` }
    else if (r.inbound && typeof r.inbound === 'object' && (r.inbound as Record<string, unknown>).env) inbound = { env: String((r.inbound as Record<string, unknown>).env) }
    const every = r.expect_every === undefined ? undefined : parseDuration(r.expect_every)
    if (r.expect_every !== undefined && every === null) errors.push(`연결 «${id}»: expect_every 를 못 읽었어요(예: 150m · 2h)`)
    const fb = r.fallback_notify && typeof r.fallback_notify === 'object' ? String((r.fallback_notify as Record<string, unknown>).command ?? '').trim() : ''
    peers.push({
      id, name, icon, mailbox,
      ...(color && colorAllowed(color) ? { color } : {}),
      ...(wake ? { wake } : {}),
      ...(inbound ? { inbound } : {}),
      ...(every ? { expectEveryMs: every } : {}),
      ...(fb ? { fallbackNotify: fb } : {}),
      deliver: { bot: String(d.bot ?? 'orch').trim() || 'orch', session: String(d.session ?? `${icon} ${name} 채널`).trim() },
      maySend: Array.isArray(r.may_send) ? (r.may_send as unknown[]).map(String) : ['orch'],
      mayAsk: askRaw ?? [],
      ...(r.may_todo === true ? { mayTodo: true as const } : {}),
      wakeOn,
      trust,
      daveMay,
      ...(r.host ? { host: String(r.host).trim() } : {}),
      ...(Number.isFinite(since) ? { since } : {}),
      enabled: r.enabled !== false,
    })
  })
  return { peers, ...(doc.runs_copy ? { runsCopy: String(doc.runs_copy) } : {}), errors }
}

const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/

/** EB · `wake_on` 에 넣을 수 있는 것 — `urgent` 는 적어도 되고 안 적어도 늘 깨운다 */
export const WAKE_ON: readonly string[] = ['urgent', 'needs_human', 'request', 'reply', 'report', 'done', 'incident', 'briefing']
export const WAKE_ON_DEFAULT: readonly string[] = ['needs_human']
/**
 * EB · 이 편지로 상대를 깨우나. 🔴 `live`(기다리던 쪽이 그 자리에서 받은 ask 답)는 깨우지 않는다 — 이미 받았다.
 * 급함은 늘 · 그다음 `wake_on` 의 `needs_human` · 편지 종류.
 */
export function shouldWake(peer: Pick<PeerDef, 'wake' | 'wakeOn'>, kind: string, o: { urgent?: boolean; needsHuman?: boolean; live?: boolean }): boolean {
  if (!peer.wake || o.live) return false
  if (o.urgent) return true
  const on = peer.wakeOn ?? WAKE_ON_DEFAULT
  return (!!o.needsHuman && on.includes('needs_human')) || on.includes(kind)
}

/* ── DA · `folderbot ask` — 바깥 상대가 봇을 바로 부른다 (2026-10-24 Dave «범용 CLI · 폴더 봇 직접 · 시키기까지») ── */

export interface AskBot { id: string; name: string; rel: string; orchestrator?: boolean }
/** `may_ask` 한 칸이 이 봇을 가리키나 — `orch` · id · 이름 · 경로 · 경로 글롭(`*` 는 한 마디 · `**` 는 여러 마디) */
export function askPatternHits(pat: string, b: AskBot): boolean {
  const p = pat.normalize('NFC').trim().replace(/\/+$/, ''), rel = b.rel.normalize('NFC')
  if (!p) return false
  if (p === 'orch') return !!b.orchestrator || b.id === 'orch'
  if (p === b.id || p === b.name.normalize('NFC') || p === rel) return true
  if (!p.includes('*')) return false
  const re = new RegExp(`^${p.split(/(\*\*|\*)/).map((x) => x === '**' ? '.*' : x === '*' ? '[^/]*' : x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('')}$`)
  return re.test(rel)
}
/** `--to` 값 → 봇. 비었거나 `orch` 면 받는 봇(`deliver_to`). 폴더 이름(경로 끝)·id·경로로 찾는다 */
export function findAskBot(to: string | undefined, bots: AskBot[], deliverBot: string): AskBot | undefined {
  const t = String(to ?? '').normalize('NFC').trim().replace(/\/+$/, '')
  const want = !t || t === 'orch' ? (deliverBot === 'orch' ? 'orch' : deliverBot) : t
  if (want === 'orch') return bots.find((b) => b.orchestrator || b.id === 'orch')
  return bots.find((b) => b.id === want) ?? bots.find((b) => b.rel.normalize('NFC') === want) ?? bots.find((b) => b.name.normalize('NFC') === want) ?? bots.find((b) => b.rel.normalize('NFC').split('/').pop() === want)
}
/**
 * 🔴 DA · 이 상대가 이 봇을 부를 수 있나 — 받는 봇(`deliver_to`)은 늘 된다. 나머지는 `may_ask` 에 들어야 한다.
 * @returns 봇 또는 거절 이유(사람 말 · CLI 가 그대로 찍는다)
 */
export function askTarget(peer: Pick<PeerDef, 'name' | 'deliver' | 'mayAsk'>, bots: AskBot[], to?: string): { bot: AskBot } | { error: string } {
  const b = findAskBot(to, bots, peer.deliver.bot)
  if (!b) return { error: `«${to}» 라는 봇을 못 찾았어요 — 폴더 이름이나 볼트 경로로 주세요` }
  const isDeliver = (x: AskBot) => peer.deliver.bot === x.id || peer.deliver.bot === x.name || peer.deliver.bot === x.rel || (peer.deliver.bot === 'orch' && (!!x.orchestrator || x.id === 'orch'))
  if (isDeliver(b) || peer.mayAsk.some((p) => askPatternHits(p, b))) return { bot: b }
  return { error: `«${peer.name}» 은 ${b.name} 봇을 바로 부를 수 없어요(may_ask 밖) — 오케스트레이터에게 물어 주세요` }
}
/** DA · 긴급 메일 한 통 — 제목은 `[긴급] <제목>`, 본문은 제목·편지 id·경로·답하는 법만(편지 내용은 싣지 않는다) */
export interface WakePayload { id: string; kind: string; path: string; urgent: boolean; needs_human: boolean; title?: string; re?: string; more?: { id: string; kind: string; re?: string }[] }
/**
 * 깨우기 메일 — 제목 머리는 까닭 하나(급함 > 결정 필요 > 완료 > 답 > 편지). 본문에는 편지 id·경로·원 편지(re)·함께 묶인 편지 id 만.
 * 🔴 편지 내용은 싣지 않는다 — 상대는 우편함에서 읽는다.
 */
export function wakeMail(peer: Pick<PeerDef, 'id' | 'name'>, p: { id: string; kind: string; path: string; title?: string; urgent?: boolean; needs_human?: boolean; re?: string; more?: { id: string; kind: string; re?: string }[] }): { subject: string; body: string } {
  const t = (p.title ?? '').replace(/\s+/g, ' ').trim() || `${p.kind} 편지`
  const urgent = p.urgent !== false   // 옛 부르는 쪽(급한 편지만 메일)은 urgent 를 안 넘긴다
  const head = urgent ? '[긴급]' : p.needs_human ? '[결정 필요]' : p.kind === 'done' ? '[완료]' : p.kind === 'reply' ? '[답]' : '[편지]'
  const n = 1 + (p.more?.length ?? 0)
  return {
    subject: `${head} ${n > 1 ? `편지 ${n}통 · ` : ''}${t}`.slice(0, 120),
    body: [
      `${peer.name}, Folder Bot 이 ${urgent ? '급한 ' : ''}편지를 썼어요${p.needs_human ? ' (Dave 결정 필요)' : ''}.`,
      `편지: ${p.id}`, `경로: ${p.path}`,
      ...(p.re ? [`원 편지: ${p.re}`] : []),
      ...(p.more?.length ? [`함께 온 편지: ${p.more.map((m) => `${m.id}(${m.kind}${m.re ? ` · re ${m.re}` : ''})`).join(', ')}`] : []),
      `답: folderbot ask --as ${peer.id} --re ${p.id} "…"`,
    ].join('\n'),
  }
}

/** `150m` · `2h` · `60s` · `90` (분) → ms. 못 읽으면 null */
export function parseDuration(v: unknown): number | null {
  if (typeof v === 'number' && v > 0) return v * 60_000
  const m = /^\s*(\d+(?:\.\d+)?)\s*(s|sec|초|m|min|분|h|시간)?\s*$/i.exec(String(v ?? ''))
  if (!m) return null
  const n = Number(m[1]); const unit = (m[2] ?? 'm').toLowerCase()
  const per = unit === 'h' || unit === '시간' ? 3600_000 : unit === 's' || unit === 'sec' || unit === '초' ? 1000 : 60_000
  return Math.round(n * per) || null
}

/** 이 호스트가 그 연결의 주인인가 — `host` 를 안 적었으면 누구든. 이름은 대소문자·`.local` 을 가리지 않는다 */
export function ownsPeer(peer: Pick<PeerDef, 'host'>, names: string[]): boolean {
  if (!peer.host) return true
  const n = (s: string) => s.toLowerCase().replace(/\.local$/, '').trim()
  return names.filter(Boolean).some((x) => n(x) === n(peer.host!))
}

/** Folder Bot 자기 MCP 도구 이름 — CLI 에는 `mcp__folderbot__<이름>` 으로 보인다 */
const fb = (names: string[]) => names.map((n) => `mcp__folderbot__${n}`)
const WRITE_BUILTINS = ['Bash', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'WebFetch', 'WebSearch']

/**
 * 🔴 **편지를 받는 채널 세션의 울타리 — trust 를 CLI 인자로 집행한다** (BQ-5 · 2026-10-09).
 *
 * 권한 요청으로 막으면 새어 나간다: 사용자 설정(`~/.claude/settings.json`)이 `Write`·`Edit` 를 «항상 허용» 해 두면
 * CLI 는 묻지도 않고 쓴다(Dave 맥미니 실측 — defaultMode auto · allow 에 Write·Edit). 그래서 세션을 띄울 때
 *  - `--permission-mode default` 를 **명시**하고(설정의 auto/bypass 를 따라가지 않게)
 *  - `--strict-mcp-config` 로 Folder Bot MCP 하나만 붙이고(claude.ai 커넥터 706개가 0개 — 메일 발송 같은 바깥 도구가 사라진다)
 *  - `--disallowedTools` 로 쓰기·명령·웹 도구를 **목록에서 지운다**(맥미니 실측: 도구 목록에서 빠진다).
 * read    — 읽기와 답장(`bridge_send`)만. Folder Bot 도구 중 바꾸는 것은 다 뺀다
 * propose — 읽기 + 봇에게 나눠 주기(`bot_send`)·할 일 남기기. 파일 쓰기·명령·웹·루틴 바꾸기는 뺀다(= 제안만)
 * act     — 제한 없음(`bypassPermissions`). 사람 승인이 필요한 세 도구는 그래도 턴 출처로 막힌다(core/turnGuard)
 * ⚠ 세션 단위다 — 채널 세션에 사람이 직접 쳐도 같은 울타리다. 넓게 하려면 다른 세션을 쓴다.
 */
export function channelSpawn(trust: Trust, daveMay: readonly string[] = []): { permissionMode: 'default' | 'bypassPermissions'; strictMcp: boolean; disallowed: string[]; allowed: string[] } {
  if (trust === 'act') return { permissionMode: 'bypassPermissions', strictMcp: false, disallowed: [], allowed: [] }
  // CN · dave_may 는 목록에 남겨 두고(세션은 하나라 턴마다 못 바꾼다) 턴 출처로 MCP 가 거른다(core/turnGuard · «Dave 말» 턴만)
  const open = fb(daveMay.filter((x) => DAVE_MAY.includes(x)))
  // HB · 습관은 바깥 상대에게 보이지 않는다 — 도구뿐 아니라 파일로도
  const own = ['Read(**/.folderbot/habits.md)', 'Read(**/.folderbot/habits/**)']
  const always = fb(['folder_move', 'folder_create', 'bot_retire', 'routine_add', 'routine_update', 'routine_remove', 'routine_run', 'orch_ask', 'todo_update', 'todo_replan', 'habit_list', 'habit_log']).filter((x) => !open.includes(x))
  if (trust === 'propose') return { permissionMode: 'default', strictMcp: true, disallowed: [...WRITE_BUILTINS, ...own, ...always], allowed: [...CHANNEL_ALLOW.propose, ...open] }
  return { permissionMode: 'default', strictMcp: true, disallowed: [...WRITE_BUILTINS, ...own, ...always, ...fb(['bot_send', 'todo_add', 'todo_propose', 'bot_start', 'bot_stop', 'bots_reorder']).filter((x) => !open.includes(x))], allowed: [...CHANNEL_ALLOW.read, ...open] }
}

/**
 * 🔴 **채널 세션은 승인을 기다리지 않는다 — 허용 목록 안이면 바로 허용, 밖이면 바로 거절** (2026-10-11 오케스트레이터 실측).
 * 채널 세션에는 승인할 사람이 없다. 그런데 `--permission-mode default` 에서는 MCP 도구가 쓸 때마다 물어서,
 * 맥미니 0.2.179 「✅ 할일이 채널」(trust propose)이 `bridge_send` 승인에 7시간 43분, `todo_add` 승인에 4시간 넘게 섰다.
 * 그동안 들어온 편지는 큐에 쌓였다. `--disallowedTools` 는 목록에서 지울 뿐 «안 지운 도구» 는 여전히 묻는다.
 *  - 허용 목록은 `--allowedTools` 로 CLI 에 미리 주고(묻지도 않게), 그래도 물음이 오면 호스트가 이 판정으로 바로 답한다.
 *  - 목록 밖은 거절하되 «제안으로 남겨라» 를 사유로 돌려준다 — 모델이 멈추지 않고 답장에 적고 넘어간다.
 *  - `AskUserQuestion` 은 어느 trust 에서도 거절한다(물어볼 사람이 없다). act 는 그것만 빼고 다 허용.
 * read    — 읽기 + 답장(`bridge_send`) + 오케스트레이터 보고(`orch_report`)
 * propose — read + 봇에게 나눠 주기(`bot_send`) · 할 일 남기기(`todo_add`). 봇 켜고 끄기·순서는 «제안» 이 아니라 뺀다
 */
const READ_BUILTINS = ['Read', 'Grep', 'Glob', 'LS', 'NotebookRead', 'TodoWrite']
const FB_READ = fb(['bots_list', 'bot_status', 'bot_sessions', 'vault_tree', 'vault_search', 'rules_get', 'routine_list', 'inbox_list', 'bots_candidates', 'todo_list', 'bridge_send', 'orch_report'])
export const CHANNEL_ALLOW: Record<'read' | 'propose', readonly string[]> = {
  read: [...READ_BUILTINS, ...FB_READ],
  propose: [...READ_BUILTINS, ...FB_READ, ...fb(['bot_send', 'todo_add', 'todo_propose'])],   // CK-3 · 바깥 상대의 턴에서 todo_add 는 제안으로 내려간다
}
export function channelVerdict(trust: Trust, toolName: string, daveMay: readonly string[] = []): { allow: true } | { allow: false; message: string } {
  if (toolName === 'AskUserQuestion') return { allow: false, message: '이 세션은 연결(Bridge) 채널이라 물어볼 사람이 없습니다. 묻지 말고, 정할 것이 있으면 답장(bridge_send)에 needs_human 으로 적어 넘기세요.' }
  if (trust === 'act' || CHANNEL_ALLOW[trust].includes(toolName) || fb(daveMay.filter((x) => DAVE_MAY.includes(x))).includes(toolName)) return { allow: true }
  return { allow: false, message: `이 연결 채널(trust ${trust})에서는 ${toolName} 을 쓸 수 없고, 승인할 사람도 없습니다. 하려던 일은 답장(bridge_send)에 «제안» 으로 적어 남기고 다음으로 넘어가세요.` }
}
