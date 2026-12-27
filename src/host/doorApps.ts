import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { hostname } from 'node:os'
import { join, resolve } from 'node:path'
import { DOOR_SERVER, appPaste, bridgeArgs, doorApp, type DoorApp, type DoorCli, type DoorView } from '../core/doorApps'
import type { Secrets } from './gauth'
import type { TodoDoor } from './todoDoor'

/**
 * TK-3 · 앱을 할 일 창구에 잇고 끊는다. 이을 때: 열쇠를 만들고 → 열쇠고리에 넣고 → (Claude Code 면) 그 앱의 설정에 다리를 적는다.
 *  - 가운데서 틀어지면 만든 것을 되돌린다. 쓰지도 않는 열쇠가 살아 있으면 창구가 열린 채로 남는다.
 *  - 끊을 때는 열쇠부터 없앤다. 뒤의 청소가 안 되어도 그 앱은 이미 못 들어온다.
 *  - 화면에 열쇠 글자를 돌려주지 않는다.
 */
/** `electron.resourcesPath` 안의 CLI. 앱이 아니면(개발 판) 지금 도는 node 와 `bin/folderbot.mjs` */
export function doorCli(resources = (process as { resourcesPath?: string }).resourcesPath, pkg = resolve('.')): DoorCli {
  const app = resources ? join(resources, 'folderbot') : ''
  return app && existsSync(app) ? { command: app, args: [] } : { command: process.execPath, args: [join(pkg, 'bin', 'folderbot.mjs')] }
}
export interface Ran { code: number; out: string }
export const runClaude = (bin: () => string, env: () => Record<string, string>) => (args: string[]): Promise<Ran> => new Promise((ok) => {
  const p = execFile(bin(), args, { timeout: 30_000, env: env() }, (e, out, err) => ok({ code: e ? (typeof e.code === 'number' ? e.code : -1) : 0, out: `${out}${err}`.trim() })); p.stdin?.end()
})
export interface AppsDeps { door: TodoDoor; secrets: Secrets; cli: DoorCli; claude: (args: string[]) => Promise<Ran>; hasClaude: () => boolean; log: (s: string) => void }

export class DoorApps {
  private last: Promise<unknown> = Promise.resolve()
  constructor(private d: AppsDeps) {}
  /** 두 기기에서 함께 눌러도 하나씩 */
  private one<T>(f: () => Promise<T>): Promise<T> { const p = this.last.then(f, f); this.last = p.catch(() => {}); return p }

  view(): DoorView {
    return { host: hostname().replace(/\.local$/, ''), claude: this.d.hasClaude(), links: this.d.door.keys.list().map((k) => { const u = this.d.door.used(k.name); return { name: k.name, ...(doorApp(k.app) ? { app: doorApp(k.app)!.id } : {}), ...(k.addOnly ? { addOnly: true as const } : {}), ...(u.call ? { lastCall: u.call } : {}), ...(u.add ? { lastAdd: u.add } : {}) } }) }
  }

  connect(id: string): Promise<{ name: string; paste?: string }> {
    return this.one(async () => {
      const app = doorApp(id); if (!app) throw new Error('모르는 앱이에요')
      if (app.auto && !this.d.hasClaude()) throw new Error('이 맥에서 Claude Code 를 찾지 못했어요')
      if (this.d.cli.command.includes('/AppTranslocation/')) throw new Error('Folder Bot 을 «응용 프로그램» 폴더로 옮긴 뒤 다시 연결해 주세요')   // 내려받은 자리에서 바로 켠 앱은 경로가 켤 때마다 바뀐다
      const { name, fresh } = await this.key(app)
      if (app.auto) try { await this.write(app) } catch (e) { if (fresh) { this.d.door.drop(name); await this.d.secrets.del(app.id).catch(() => {}) } throw e }
      this.d.door.poke(); this.d.log(`할 일 창구 · «${name}» 연결${fresh ? '' : ' (다시)'}`)
      return { name, paste: appPaste(app.id, this.d.cli) }
    })
  }
  /** 있는 열쇠가 열쇠고리의 것과 맞으면 그대로 쓴다 — 글을 다시 보려고 눌렀을 때 쓰던 연결이 끊기지 않게 */
  private async key(app: DoorApp): Promise<{ name: string; fresh: boolean }> {
    const { door, secrets } = this.d, had = door.keys.list().find((k) => k.app === app.id), kept = had ? await secrets.get(app.id) : null
    if (had && kept && door.keys.find(kept)?.name === had.name) return { name: had.name, fresh: false }
    if (had) door.drop(had.name)
    const names = door.keys.list().map((k) => k.name); let name = app.name; for (let i = 2; names.includes(name); i++) name = `${app.name} ${i}`
    const key = door.keys.add(name, false, app.id)
    try { await secrets.set(app.id, key) } catch (e) { door.drop(name); throw e }
    return { name, fresh: true }
  }
  private async write(app: DoorApp): Promise<void> {
    const add = ['mcp', 'add', '--scope', 'user', DOOR_SERVER, '--', this.d.cli.command, ...bridgeArgs(this.d.cli, app.id)]
    let r = await this.d.claude(add)
    if (r.code && /already exists/i.test(r.out)) { await this.d.claude(['mcp', 'remove', '--scope', 'user', DOOR_SERVER]); r = await this.d.claude(add) }   // 앱을 옮겨 경로가 바뀐 것을 고쳐 적는다
    if (r.code) throw new Error(`Claude Code 설정에 넣지 못했어요 — ${r.out.split('\n')[0].slice(0, 160) || `종료 ${r.code}`}`)
  }

  /** `note` — 끊기는 했는데 사람이 알아야 할 것 */
  cut(name: string): Promise<{ note?: string }> {
    return this.one(async () => {
      const k = this.d.door.keys.list().find((x) => x.name === name); if (!k) throw new Error('이미 끊긴 연결이에요')
      this.d.door.drop(name); this.d.door.poke(); this.d.log(`할 일 창구 · «${name}» 끊음`)
      const app = doorApp(k.app); if (!app) return {}
      await this.d.secrets.del(app.id).catch(() => {})
      if (!app.auto) return { note: `${app.name}에 남은 커넥터 «${DOOR_SERVER}» 는 그 앱에서 지워 주세요. 이제 할 일에는 닿지 못해요.` }
      const r = await this.d.claude(['mcp', 'remove', '--scope', 'user', DOOR_SERVER])
      return r.code && !/no mcp server/i.test(r.out) ? { note: `할 일에는 이제 닿지 못해요. Claude Code 설정에 «${DOOR_SERVER}» 이름이 남아 있을 수 있어요.` } : {}
    })
  }
}
