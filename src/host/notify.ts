import { execFile } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { platform } from 'node:os'
import { join } from 'node:path'
import webpush from 'web-push'
import { isAlarm, readPrefs, type AlarmRef, type NotifyPrefs } from '../core/alarms'
import type { NotifyEvent, NotifyKind } from '../core/types'
import { atomicWrite, dataDir, ensureDir, type HostConfig, saveConfig } from './paths'

export class Notifier {
  events: NotifyEvent[] = []
  private file = join(ensureDir(dataDir()), 'notifications.json')
  onEvent: (n: NotifyEvent) => void = () => {}
  /** CF-④ · 푸시 성공·실패를 호스트 로그에 한 줄씩 — 종전엔 다 삼켜서 구독 0건·403 을 몇 주 아무도 몰랐다. endpoint 전체·키는 안 쓴다 */
  log: (s: string) => void = () => {}
  /** 마지막 푸시 결과 — /api/health 가 감시기에 내보낸다 */
  lastPush: { t: number; ok: number; fail: number; code?: number } | null = null
  /** FM · 지금은 모아 둘 소식인가 — 집중하는 동안 다른 폴더의 «끝남» · «루틴» 은 울리지 않고 목록에만 남는다 */
  held: (kind: NotifyKind, botId: string) => boolean = () => false
  constructor(private cfg: HostConfig) {
    try { this.events = JSON.parse(readFileSync(this.file, 'utf8')) as NotifyEvent[] } catch { this.events = [] }
    if (!cfg.vapid) { const k = webpush.generateVAPIDKeys(); cfg.vapid = { publicKey: k.publicKey, privateKey: k.privateKey }; saveConfig(cfg) }
    webpush.setVapidDetails(vapidSubject(), cfg.vapid!.publicKey, cfg.vapid!.privateKey)
  }
  quiet(): boolean {
    const q = this.cfg.quiet ?? { from: '23:00', to: '07:00' }
    if (q.off) return false   // 끔 — 시각은 남겨 두고 거르기만 멈춘다(2026-10-19 Dave «켜고 끌 수 있으면»)
    const [fh, fm] = q.from.split(':').map(Number), [th, tm] = q.to.split(':').map(Number)
    const d = new Date(); const cur = d.getHours() * 60 + d.getMinutes(); const f = fh * 60 + fm, t = th * 60 + tm
    return f > t ? cur >= f || cur < t : cur >= f && cur < t
  }
  prefs(): NotifyPrefs { return readPrefs(this.cfg.notify) }
  /**
   * 목록에는 늘 남기고, 맥 배너와 폰 푸시는 설정(`prefs`)이 정한다 (AL · 2026-12-27 · 종전에는 폰에 «내 답 기다림» 만 갔다).
   * 조용한 시간에도 «내 답 기다림» 은 울리고, 일정 · 할 일은 «조용한 시간에도 울리기» 를 켠 동안 울린다.
   * `push: false` 는 이 한 건만 폰에 안 보낸다(루틴마다 끌 수 있다) · `silent` 는 목록에만 · `force` 는 시험(설정과 밤을 안 본다).
   */
  emit(kind: NotifyKind, botId: string, title: string, body: string, sessionId?: string, opts: { push?: boolean; mac?: boolean; force?: boolean; silent?: boolean; ref?: AlarmRef; /** 폰이 꺼져 있으면 이때까지만 들고 있는다 */ until?: number } = {}): NotifyEvent {
    const p = this.prefs(), loud = !!opts.force || (!opts.silent && !this.held(kind, botId) && !(this.quiet() && kind !== 'awaiting' && !(p.quietPass && isAlarm(kind)))), mac = loud && opts.mac !== false && (!!opts.force || p.kinds[kind].mac), phone = loud && (!!opts.force || (p.kinds[kind].phone && opts.push !== false))
    const n: NotifyEvent = { id: `n_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, t: Date.now(), kind, botId, sessionId, title, body, read: false, ...(opts.ref ? { ref: opts.ref } : {}), ...(mac ? {} : { mac: false as const }) }
    this.events.unshift(n); this.events = this.events.slice(0, 300)
    atomicWrite(this.file, JSON.stringify(this.events))
    this.onEvent(n)
    if (mac) this.mac(title, body, n)
    if (phone) void this.push(n, opts.until)
    return n
  }
  markRead(ids?: string[]): void {
    for (const e of this.events) if (!ids || ids.includes(e.id)) e.read = true
    atomicWrite(this.file, JSON.stringify(this.events))
  }
  /** S · 그 세션의 대화를 다 읽었으면 그 세션 알림도 읽음이다 — 두 표면이 어긋나면 배지를 못 믿는다 */
  markReadBySession(sessionId: string): void {
    let hit = false
    for (const e of this.events) if (e.sessionId === sessionId && !e.read) { e.read = true; hit = true }
    if (hit) atomicWrite(this.file, JSON.stringify(this.events))
  }
  /**
   * macOS 알림 센터 — terminal-notifier 가 있으면 클릭 시 **그 대화**(`#bot=…&s=…`)를 열고, 없으면 osascript(클릭 없음).
   * ⚠ 데스크톱 앱이 호스트를 안에서 돌릴 때는 `FOLDERBOT_NO_MAC_NOTIFY` 로 꺼진다 — 배너는 앱이 띄우고 앱이 연다.
   *    이 경로는 터미널로 띄운 호스트의 것이라 갈 곳이 브라우저뿐이다(2026-09-17).
   */
  private mac(title: string, body: string, n?: NotifyEvent): void {
    if (platform() !== 'darwin' || process.env.FOLDERBOT_NO_MAC_NOTIFY) return
    const tn = ['/opt/homebrew/bin/terminal-notifier', '/usr/local/bin/terminal-notifier'].find((p) => existsSync(p))
    const hash = n?.botId ? `#bot=${encodeURIComponent(n.botId)}${n.sessionId ? `&s=${encodeURIComponent(n.sessionId)}` : ''}${n.ref ? `&al=${encodeURIComponent(n.id)}` : ''}` : ''
    const url = `http://127.0.0.1:${this.cfg.port}/${hash}`
    if (tn) execFile(tn, ['-title', title, '-message', body, '-open', url, '-sound', 'default', '-group', 'folderbot'], () => {})
    else execFile('/usr/bin/osascript', ['-e', `display notification ${JSON.stringify(body)} with title ${JSON.stringify(title)} sound name "default"`], () => {})
  }
  async push(n: NotifyEvent, until?: number): Promise<void> {
    const subs = this.cfg.pushSubs ?? []
    if (!subs.length) { this.lastPush = { t: Date.now(), ok: 0, fail: 0 }; return }
    const payload = JSON.stringify({ title: n.title, body: n.body, botId: n.botId, sessionId: n.sessionId, kind: n.kind, id: n.id, ...(n.ref ? { al: n.id } : {}) })   // 회의 링크와 장소는 싣지 않는다 — 누르면 화면이 번호로 찾는다
    const dead: string[] = []; let ok = 0, fail = 0, last: number | undefined
    await Promise.all(subs.map(async (s) => {
      const where = pushHost(s.endpoint)
      try {
        const r = await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, { TTL: until ? Math.max(60, Math.min(3 * 3600, Math.round((until - Date.now()) / 1000))) : 3600, urgency: n.kind === 'awaiting' || isAlarm(n.kind) ? 'high' : 'normal' })
        ok++; last = r.statusCode; this.log(`푸시 ${n.kind} → ${s.device} (${where}) ${r.statusCode}`)
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode, why = String((e as { body?: string }).body ?? (e as Error).message ?? '').slice(0, 80)
        fail++; last = code; this.log(`⚠ 푸시 실패 ${code ?? 'net'} → ${s.device} (${where}) ${why}`)
        if (code === 404 || code === 410) dead.push(s.endpoint)
      }
    }))
    this.lastPush = { t: Date.now(), ok, fail, code: last }
    if (dead.length) { this.cfg.pushSubs = subs.filter((s) => !dead.includes(s.endpoint)); saveConfig(this.cfg) }
  }
  addSub(sub: { endpoint: string; keys: { p256dh: string; auth: string } }, device: string): void {
    const subs = (this.cfg.pushSubs ?? []).filter((s) => s.endpoint !== sub.endpoint)
    subs.push({ ...sub, device }); this.cfg.pushSubs = subs; saveConfig(this.cfg)
  }
  vapidPublic(): string { return this.cfg.vapid!.publicKey }
  /** 구독 목록 — 기기 이름과 푸시 서버 호스트만(endpoint 전체·키는 내보내지 않는다) */
  subsView(): { device: string; host: string }[] { return (this.cfg.pushSubs ?? []).map((s) => ({ device: s.device, host: pushHost(s.endpoint) })) }
}

const pushHost = (endpoint: string): string => { try { return new URL(endpoint).host } catch { return '?' } }

/**
 * CF-④ · VAPID `sub` 는 실제로 닿는 `mailto:` 나 `https:` 여야 한다(RFC 8292 §2.1).
 *   Apple 은 `mailto:folderbot@local` 같은 .local·localhost 주소를 `403 BadJwtToken` 으로 거절한다 — 종전 값이 그것이었다.
 */
export function vapidSubject(env: string | undefined = process.env.FOLDERBOT_VAPID_SUBJECT): string {
  return env && validVapidSubject(env) ? env : 'https://folderbot.dev'
}
export function validVapidSubject(s: string): boolean {
  const m = /^mailto:[^@\s]+@([^\s>]+)$/.exec(s) ?? /^https:\/\/([^/:\s]+)/.exec(s)
  if (!m) return false
  const host = m[1].toLowerCase()
  return host.includes('.') && !/(^|\.)(local|localhost|internal|lan|home)$/.test(host) && host !== 'localhost'
}
