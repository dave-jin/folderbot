import { cleanTodoPrompt, todoPromptAsk } from '../core/todoPrompt'
import { oneShot } from './oneShot'

/**
 * TP-5 · 할 일 프롬프트를 Haiku 가 짓는다 — `llmTitle` 과 같은 격리된 단발 호출(사람의 CLI 로그인 · 도구 없음 · 한 턴).
 * 실패면 null — 부르는 쪽이 기본 지시문(`fallbackTodoPrompt`)을 쓴다. 끄려면 `FOLDERBOT_TODO_PROMPT_LLM=0`.
 */
const TIMEOUT = 30_000
export async function llmTodoPrompt(t: Parameters<typeof todoPromptAsk>[0], bin?: string): Promise<string | null> {
  if (process.env.FOLDERBOT_TODO_PROMPT_LLM === '0') return null
  const r = await oneShot(todoPromptAsk(t), { model: 'haiku', system: 'You turn a to-do item into a short Korean instruction for a coding/office agent. Reply only with the instruction inside <지시문></지시문>.', timeoutMs: TIMEOUT, bin, dir: 'folderbot-todo-prompt' })
  return r.ok ? cleanTodoPrompt(r.out) || null : null
}
