/**
 * TK-3 · **앱 연결** — 설정 › 연결에서 고르는 앱과 그 앱에 붙여 넣을 글 (2026-12-28 Dave «다른 사람도 쉽게 할 수 있게» · 안 A «앱이 넣기»).
 * 순수한 것만 둔다. 열쇠와 앱 설정은 host/doorApps.ts, 앱이 띄우는 다리는 host/doorBridge.ts.
 *
 * 🔴 붙여 넣을 글에는 열쇠가 없다. 앱은 `folderbot todo-mcp <앱>` 을 띄우고, 그 명령이 이 맥의 열쇠고리에서 열쇠를 꺼낸다.
 * ⚠ Codex 는 넣지 않는다 — Codex 폴더 봇에게서는 이 도구를 숨길 길이 없다(TK-2 는 Claude 의 `--disallowedTools`).
 */
/** 다른 앱의 설정에 적히는 이름. 폴더 봇 세션은 이 이름의 서버를 아예 띄우지 않는다(`deniedMcpServers` · host/session.ts) */
export const DOOR_SERVER = 'folderbot-todo'
export type DoorAppId = 'claude-code' | 'grok-bot' | 'other'
/** `auto` — Folder Bot 이 그 앱의 설정에 직접 넣는다. 나머지는 사람이 글을 붙여 넣는다 */
export interface DoorApp { id: DoorAppId; name: string; sub: string; how: string; auto?: true }
export const DOOR_APPS: DoorApp[] = [
  { id: 'claude-code', name: 'Claude Code', sub: '깔려 있어요', how: 'Folder Bot 이 Claude Code 설정에 직접 넣었어요. 새로 여는 세션부터 쓸 수 있어요.', auto: true },
  { id: 'grok-bot', name: 'Grok Bot', sub: '맥에서 앱이 켜져 있어야 해요', how: 'Grok Bot 대화에 붙여 넣고, 뜨는 카드에서 «커넥터 추가»를 누르세요.' },
  { id: 'other', name: '그 밖의 앱', sub: 'MCP 를 쓸 수 있는 맥 앱', how: '그 앱의 MCP 설정에 붙여 넣으세요.' }
]
export const doorApp = (id: unknown): DoorApp | undefined => DOOR_APPS.find((a) => a.id === id)

/** 다리를 띄우는 명령 — 앱이면 앱 안의 `folderbot`, 개발 판이면 node 와 스크립트 */
export interface DoorCli { command: string; args: string[] }
export const bridgeArgs = (cli: DoorCli, id: DoorAppId): string[] => [...cli.args, 'todo-mcp', id]
/** 사람이 붙여 넣을 글. 직접 넣는 앱은 없다 */
export function appPaste(id: DoorAppId, cli: DoorCli): string | undefined {
  const args = bridgeArgs(cli, id)
  if (id === 'grok-bot') return `맞춤 MCP 서버를 추가해 줘.\n이름: ${DOOR_SERVER}\n실행 위치: 이 컴퓨터\n명령: ${cli.command}\n인자: ${args.join(', ')}`
  if (id === 'other') return JSON.stringify({ mcpServers: { [DOOR_SERVER]: { command: cli.command, args } } }, null, 2)
  return undefined
}

/** `GET /api/door` — 열쇠 글자는 어디에도 싣지 않는다 */
export interface DoorLink { name: string; app?: DoorAppId; addOnly?: true; lastCall?: string; lastAdd?: string }
export interface DoorView { host: string; claude: boolean; links: DoorLink[] }
