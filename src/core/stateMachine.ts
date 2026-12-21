import type { SessionEvent, SessionState } from './types'

/** 대기 → 일하는 중 → 확인해 주세요 → 끝났어요 / 문제 있어요. 허용되지 않은 전이는 현재 상태 유지. */
export function transition(state: SessionState, event: SessionEvent): SessionState {
  switch (event.kind) {
    case 'user_sent': return 'running'
    case 'permission_requested': return state === 'running' ? 'awaiting_input' : state
    case 'input_provided': return state === 'awaiting_input' ? 'running' : state
    case 'result_received': return event.isError ? 'error' : 'done'
    case 'process_exited':
      /**
       * 🔴 AO · 워커가 끝났으면 «일하는 중» 도 «답 기다림» 도 아니다 (2026-12-21 Dave 스크린샷_1442). 종전에는 답 기다림에서 신호로 끝나면
       *    상태가 그대로 남았다 — 카드는 워커와 함께 사라졌는데 새 말은 대기열에 묶이고 멈추기도 안 들었다. code null = 신호로 바로 죽음.
       */
      if (event.code === 0 && state === 'running') return 'done'
      if (event.code === 0 || event.code === 143 || event.code === 137 || event.code === null) return state === 'running' || state === 'awaiting_input' ? 'idle' : state
      return 'error'
    case 'stream_activity': return state === 'awaiting_input' ? state : 'running'
    case 'acknowledged': return state === 'done' || state === 'error' ? 'idle' : state
  }
}

export function shouldNotify(prev: SessionState, next: SessionState): boolean {
  if (prev === next) return false
  return next === 'done' || next === 'awaiting_input' || next === 'error'
}
