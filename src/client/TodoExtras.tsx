import { useEffect, useRef, useState } from 'react'
import type { Bot, TodoItem } from '../core/types'
import { api, token } from './api'
import { ClipGhost } from './ClipGhost'
import { Icon } from './FolderBot'
import { useStore } from './store'

/**
 * 🔴 **TP-3 · 할 일 세부 칸 — 사진 · 봇에게 맡길 프롬프트** (2026-12-08 Dave: «현재 할일에 이미지를 첨부하고 싶어» ·
 *    «할일 제목과 그 할일을 수행할 프롬프트 입력 부분이 추가되면 좋겠어» → 목업 1번 그림).
 *
 * 맥은 줄을 펼친 자리에서, 폰은 전체 화면 편집기 안에서 같은 부품을 쓴다.
 * · 사진은 고르면 바로 올라간다(`todo.assets/<id>-n.png`) — 저장 단추를 기다리지 않는다.
 * · 프롬프트는 칸을 떠날 때(blur) 저장한다. 비워 두면 채팅에서 불러올 때 Haiku 가 짓는다 — [✨ 지금 만들기] 로 미리 지을 수도 있다.
 * · 새 할 일(아직 줄이 없다)은 `pending` 에 모아 두었다가 줄이 생긴 뒤 `flushPending` 으로 올린다.
 */
export interface NoteView { prompt: string; history: string; images: { file: string; rel: string }[] }
export interface Pending { prompt: string; files: File[] }
export const emptyPending = (): Pending => ({ prompt: '', files: [] })

export function fileB64(f: Blob): Promise<string> {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).replace(/^data:[^,]*,/, '')); r.onerror = () => rej(r.error); r.readAsDataURL(f) })
}
const rawUrl = (bot: Bot, rel: string) => `/api/bots/${bot.id}/raw?rel=${encodeURIComponent(rel)}&token=${encodeURIComponent(token())}`

/** 새 할 일을 만든 뒤 — 모아 둔 사진·프롬프트를 그 줄에 붙인다 */
export async function flushPending(bot: Bot, t: { line: number; title: string }, p: Pending): Promise<void> {
  for (const f of p.files) await api(`/bots/${bot.id}/todo/image`, { body: { line: t.line, title: t.title, name: f.name || 'image.png', data: await fileB64(f) } })
  if (p.prompt.trim()) await api(`/bots/${bot.id}/todo/note`, { body: { line: t.line, title: t.title, prompt: p.prompt } })
}

export function TodoExtras({ bot, item, phone, pending, onPending, onStart, say }: {
  bot: Bot
  /** null = 새 할 일 — 사진·프롬프트를 `pending` 에 모은다 */
  item: TodoItem | null
  phone?: boolean
  pending?: Pending
  onPending?: (p: Pending) => void
  /** [채팅에서 시작] — 채팅 입력칸에 할 일 칩·프롬프트를 넣는다 */
  onStart?: (t: TodoItem) => void
  say?: (m: string) => void
}) {
  const [note, setNote] = useState<NoteView | null>(null)
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState<'' | 'img' | 'gen'>('')
  const fileRef = useRef<HTMLInputElement>(null)
  const key = item ? `${item.line}|${item.title}|${item.note ?? ''}` : ''
  /* 사진을 더해도 줄(todo.md)은 그대로라 key 만 보면 다시 읽지 않는다 — 다른 기기·봇이 붙인 사진이 안 보였다(12/8 스모크).
     폴더 파일이 바뀌면(filesTick) 세부 파일도 다시 읽되, 사람이 고치던 프롬프트는 덮지 않는다. */
  const tick = useStore().s.filesTick[bot.id] ?? 0
  const seen = useRef({ key: '', prompt: '' })
  const promptNow = useRef(prompt); promptNow.current = prompt
  useEffect(() => {
    if (!item) { setNote(null); seen.current = { key: '', prompt: '' }; return }
    let alive = true
    void api<NoteView>(`/bots/${bot.id}/todo/note?line=${item.line}&title=${encodeURIComponent(item.title)}`).then((n) => {
      if (!alive) return
      const fresh = seen.current.key !== key
      setNote(n)
      if (fresh || promptNow.current === seen.current.prompt) setPrompt(n.prompt)
      seen.current = { key, prompt: n.prompt }
    }).catch(() => {})
    return () => { alive = false }
  }, [key, tick]) // eslint-disable-line react-hooks/exhaustive-deps

  const addFiles = async (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|heic|heif)$/i.test(f.name))
    if (!imgs.length) { say?.('그림 파일만 붙일 수 있어요'); return }
    if (!item) { onPending?.({ ...(pending ?? { prompt: '', files: [] }), files: [...(pending?.files ?? []), ...imgs] }); return }
    setBusy('img')
    try {
      let last: NoteView | null = null
      for (const f of imgs) last = await api<NoteView>(`/bots/${bot.id}/todo/image`, { body: { line: item.line, title: item.title, name: f.name || 'image.png', data: await fileB64(f) } })
      if (last) setNote(last)
    } catch (e) { say?.(`사진을 못 올렸어요 — ${(e as Error).message}`) } finally { setBusy('') }
  }
  const delImage = async (file: string) => {
    if (!item) return
    try { setNote(await api<NoteView>(`/bots/${bot.id}/todo/image/delete`, { body: { line: item.line, title: item.title, file } })) } catch (e) { say?.(`사진을 못 뺐어요 — ${(e as Error).message}`) }
  }
  const savePrompt = async (v: string) => {
    if (!item) { onPending?.({ ...(pending ?? { prompt: '', files: [] }), prompt: v }); return }
    if ((note?.prompt ?? '') === v) return
    try { const n = await api<NoteView>(`/bots/${bot.id}/todo/note`, { body: { line: item.line, title: item.title, prompt: v } }); setNote(n) } catch (e) { say?.(`프롬프트를 못 남겼어요 — ${(e as Error).message}`) }
  }
  const gen = async () => {
    if (!item) return
    setBusy('gen')
    try {
      if (prompt.trim() !== (note?.prompt ?? '').trim()) await savePrompt(prompt)
      const r = await api<{ prompt: string; generated: boolean; fallback?: boolean }>(`/bots/${bot.id}/todo/prompt`, { body: { line: item.line, title: item.title } })
      setPrompt(r.prompt); setNote((n) => (n ? { ...n, prompt: r.prompt } : n))
      if (r.fallback) { say?.('Haiku 가 답하지 않아 기본 문장을 넣었어요 — 고쳐서 쓰세요'); await savePrompt(r.prompt) }
    } catch (e) { say?.(`프롬프트를 못 만들었어요 — ${(e as Error).message}`) } finally { setBusy('') }
  }

  const shown = item ? note?.images ?? [] : []
  const pend = !item ? pending?.files ?? [] : []
  return <div className={`textra ${phone ? 'ph' : ''}`} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
    <div className="tx-k">사진</div>
    <div className="tx-thumbs">
      {shown.map((im) => <span key={im.file} className="tx-th"><img src={rawUrl(bot, im.rel)} alt="" draggable={false} /><button className="x" aria-label="사진 빼기" onClick={() => void delImage(im.file)}>×</button></span>)}
      {pend.map((f, i) => <span key={i} className="tx-th"><img src={URL.createObjectURL(f)} alt="" draggable={false} /><button className="x" aria-label="사진 빼기" onClick={() => onPending?.({ ...(pending ?? { prompt: '', files: [] }), files: pend.filter((_, j) => j !== i) })}>×</button></span>)}
      <button className="tx-add" aria-label="사진 더하기" disabled={busy === 'img'} onClick={() => fileRef.current?.click()}>{busy === 'img' ? <span className="spin" /> : <Icon n="plus" size={16} />}</button>
      <ClipGhost onImage={(f) => void addFiles([f])} className="tx-clip" />
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; if (fs.length) void addFiles(fs) }} />
    </div>
    <div className="tx-k">봇에게 맡길 프롬프트</div>
    <textarea className="tx-prompt" rows={phone ? 4 : 3} value={item ? prompt : pending?.prompt ?? ''} placeholder="비워 두면 불러올 때 Haiku 가 자동으로 만들어요"
      onChange={(e) => { if (item) setPrompt(e.target.value); else onPending?.({ ...(pending ?? { prompt: '', files: [] }), prompt: e.target.value }) }}
      onBlur={(e) => { if (item) void savePrompt(e.target.value) }} />
    {item ? <div className="tx-acts">
      <button className="tx-gen" disabled={!!busy} onMouseDown={(e) => e.preventDefault()} onClick={() => void gen()}>{busy === 'gen' ? <><span className="spin" />만드는 중…</> : <>✨ 지금 만들기</>}</button>
      {onStart && !item.done ? <button className="tx-start" onMouseDown={(e) => e.preventDefault()} onClick={async () => { if (prompt.trim() !== (note?.prompt ?? '').trim()) await savePrompt(prompt); onStart(item) }}>봇에게 맡기기 ›</button> : null}
    </div> : null}
  </div>
}
