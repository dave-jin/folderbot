import { cleanTaskSum, taskSumPrompt } from '../core/oneThread'
import { oneShot } from './oneShot'

/**
 * OS · 작업 카드 밑 답 요약을 Haiku 가 짓는다 (2026-12-03 Dave 카드 «나 · Haiku 요약»).
 * 세션 제목(`titleLLM.ts`)과 같은 격리된 단발 claude 를 쓴다. 실패(로그인 없음·시간 초과·이상한 답)면 null —
 * 호출한 쪽이 답 앞 세 줄을 그대로 둔다. 다시 묻지 않는다.
 */
const TIMEOUT = 45_000
export async function llmTaskSum(request: string, answer: string, bin?: string): Promise<string[] | null> {
  if (process.env.FOLDERBOT_SUM_LLM === '0') return null
  const r = await oneShot(taskSumPrompt(request, answer), { model: 'haiku', system: 'You summarize a delegated task result in 2-3 short Korean bullet lines. Reply with the lines only.', timeoutMs: TIMEOUT, bin, dir: 'folderbot-tasksum' })
  if (!r.ok) return null
  const lines = cleanTaskSum(r.out)
  return lines.length ? lines : null
}
