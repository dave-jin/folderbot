import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { homedir, platform } from 'node:os'
import { join, resolve } from 'node:path'
import { DEFAULT_PORT, type PermissionMode } from '../core/types'
import { isPermMode } from '../core/permPolicy'

export interface HostConfig {
  root: string | null
  port: number
  /** 페어링된 기기 토큰 */
  devices: { id: string; name: string; token: string; createdAt: number; lastSeen: number }[]
  vapid?: { publicKey: string; privateKey: string }
  pushSubs?: { endpoint: string; keys: { p256dh: string; auth: string }; device: string }[]
  quiet?: { from: string; to: string; off?: boolean }
  /** AL · 무엇을 맥과 폰으로 알리나 — 모양과 처음 값은 `core/alarms` 의 `readPrefs` */
  notify?: unknown
  /** FM · 포커스 모드 설정(`core/focusCfg`) */
  focus?: unknown
  claudeBin?: string
  /** claude setup-token 으로 만든 1년짜리 토큰 — 키체인을 못 읽는 문맥(헤드리스)의 대안 */
  claudeOauthToken?: string
  /** 유휴 워커를 재우기까지의 분 — 0 이면 안 재운다 (루프 4/10 · 기본 60) */
  idleMinutes?: number
  /** 새 세션의 기본 모델·생각 레벨 — 바꾸면 다음 세션부터 */
  defaultModel?: string
  defaultEffort?: string
  /**
   * Codex 쪽 기본값 — 🔴 **Claude 것과 섞으면 안 된다.** 이름 체계가 달라서 Claude 모델 이름을
   * Codex 에 넘기면 그 자리에서 죽는다(core/agents.ts 의 `fitsProvider`).
   */
  defaultCodexModel?: string
  defaultCodexEffort?: string
  /** Codex 샌드박스 — 우리가 승인 화면을 못 띄우므로 이 값이 곧 권한 정책이다 */
  codexSandbox?: 'read-only' | 'workspace-write' | 'danger-full-access'
  /**
   * Claude 새 채팅의 기본 권한 모드 (2026-09-17 Dave: «claude 의 경우 새채팅 기본 권한 설정도 빠져있음»).
   * 세션마다 입력창에서 바꾸는 값의 **출발점**이다 — 루틴은 루틴의 승인 설정이 이긴다(routines.ts). 비면 `default`.
   */
  defaultPermissionMode?: PermissionMode
  /** EB · 승인 시간 초과(분) — 루틴·봇·바깥 편지로 시작된 턴의 승인 요청을 이만큼 기다린 뒤 거절한다. 비면 기본(끄기 · 0) · 0 은 끄기(`core/approvalTimeout`) */
  approvalTimeoutMinutes?: number
  /** `codex login` 을 못 쓰는 문맥(헤드리스)의 대안 — 워커 환경에 OPENAI_API_KEY 로 들어간다 */
  openaiApiKey?: string
  /** 메인(호스트) 이름 — 비면 컴퓨터 이름 */
  hostName?: string
  /** 여러 맥 (2026-11-19) — 폰 홈 화면 이름(12자 안). 비우면 «FB » + 맥 이름 · `src/core/homeName.ts` */
  homeName?: string
  /** UN · 칸 순서(`ftdc`) — 맥과 폰이 함께 쓴다 · 비면 처음 값 (`src/core/columns.ts`) */
  cols?: string
  /** 맥락 상황판 — `off` 로 끄고 `dailyCap` 은 Haiku 하루 호출 상한(기본 500) */
  context?: { off?: boolean; dailyCap?: number }
}

export function dataDir(): string {
  if (process.env.FOLDERBOT_DATA) return process.env.FOLDERBOT_DATA
  if (platform() === 'darwin') return join(homedir(), 'Library', 'Application Support', 'folderbot')
  return join(homedir(), '.folderbot')
}

export function ensureDir(p: string): string {
  if (!existsSync(p)) mkdirSync(p, { recursive: true })
  return p
}

const CONFIG = () => join(ensureDir(dataDir()), 'config.json')

export function loadConfig(): HostConfig {
  try {
    const j = JSON.parse(readFileSync(CONFIG(), 'utf8')) as Partial<HostConfig>
    /**
     * 🔴 DB · **읽은 값을 통째로 먼저 깐다** (2026-10-17 Dave: *«새 채팅 기본 권한이 업데이트 할때마다 이전 설정으로 돌아가»*).
     *    종전엔 아는 칸만 골라 옮겨서, 목록에 빠진 `defaultPermissionMode`·`idleMinutes` 가 켤 때마다 사라졌다 —
     *    업데이트는 앱을 다시 켜므로 «업데이트마다 되돌아감» 으로 보였다. 새 칸을 더할 때 여기를 잊어도 이제 남는다.
     */
    // 손으로 고친 설정이 CLI 인자로 그대로 가지 않게 — 모르는 권한 값은 버린다(host.ts PERM_MODES 와 같은 목록)
    if (j.defaultPermissionMode && (!isPermMode(j.defaultPermissionMode) || j.defaultPermissionMode === 'default')) delete j.defaultPermissionMode
    if (j.approvalTimeoutMinutes !== undefined && !(typeof j.approvalTimeoutMinutes === 'number' && j.approvalTimeoutMinutes >= 0)) delete j.approvalTimeoutMinutes
    return { ...j, root: j.root ?? null, port: j.port ?? DEFAULT_PORT, devices: j.devices ?? [], vapid: j.vapid, pushSubs: j.pushSubs ?? [], quiet: j.quiet, claudeBin: j.claudeBin, claudeOauthToken: j.claudeOauthToken, defaultModel: j.defaultModel ?? 'claude-fable-5-1', defaultEffort: j.defaultEffort ?? 'high', defaultCodexModel: j.defaultCodexModel, defaultCodexEffort: j.defaultCodexEffort, codexSandbox: j.codexSandbox, openaiApiKey: j.openaiApiKey, hostName: j.hostName }
  } catch {
    return { root: null, port: DEFAULT_PORT, devices: [], pushSubs: [], defaultModel: 'claude-fable-5-1', defaultEffort: 'high' }
  }
}

/** tmp+rename 원자 쓰기 — 같은 폴더 안에서 (Dropbox·크로스볼륨 안전) */
export function atomicWrite(path: string, data: string): void {
  const tmp = `${path}.tmp-${process.pid}-${Date.now()}`
  writeFileSync(tmp, data)
  renameSync(tmp, path)
}

export function saveConfig(c: HostConfig): void {
  atomicWrite(CONFIG(), JSON.stringify(c, null, 2))
}

export function absRoot(c: HostConfig): string {
  if (!c.root) throw new Error('root not set — run: folderbot init <folder>')
  return resolve(c.root)
}
