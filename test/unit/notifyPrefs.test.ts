import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AlarmRef } from '../../src/core/alarms'

/** AL · 어디에 울릴지 — 설정과 조용한 시간이 맥 배너와 폰 푸시를 정한다. 목록에는 늘 남는다 */
const sent: { body: string; opts: { TTL: number; urgency: string } }[] = []
vi.mock('web-push', () => ({ default: { generateVAPIDKeys: () => ({ publicKey: 'a', privateKey: 'b' }), setVapidDetails: () => {}, sendNotification: async (_: unknown, body: string, opts: never) => { sent.push({ body, opts }); return { statusCode: 201 } } } }))
process.env.FOLDERBOT_DATA = mkdtempSync(join(tmpdir(), 'fb-np-')); process.env.FOLDERBOT_NO_MAC_NOTIFY = '1'
const ref: AlarmRef = { k: 'event', id: 'e1', start: 0, end: 1, allDay: false, join: 'https://meet.google.com/secret', place: '우리 집' } as never
const mk = async (notify?: unknown, quiet = { from: '00:00', to: '00:00' }) => { const { Notifier } = await import('../../src/host/notify'); return new Notifier({ port: 0, quiet, notify, pushSubs: [{ endpoint: 'https://web.push.apple.com/a', keys: { p256dh: 'p', auth: 'a' }, device: 'iPhone' }] } as never) }
const NIGHT = { from: '00:00', to: '23:59' }
beforeEach(() => { sent.length = 0 })
describe('알림이 갈 곳', () => {
  it('일정 · 할 일 · 모음은 처음부터 맥과 폰에 간다', async () => { const n = await mk(); for (const k of ['event', 'task', 'day'] as const) expect(n.emit(k, '', 't', 'b', undefined, { ref }).mac).toBeUndefined(); expect(sent).toHaveLength(3); expect(sent.every((s) => s.opts.urgency === 'high')).toBe(true) })
  it('끈 자리에는 안 가고 목록에는 남는다', async () => {
    const n = await mk({ kinds: { event: { mac: false, phone: true }, task: { mac: true, phone: false } } }); expect(n.emit('event', '', 'e', '').mac).toBe(false); expect(sent).toHaveLength(1); expect(n.emit('task', '', 't', '').mac).toBeUndefined(); expect(sent).toHaveLength(1)
    expect(n.events.slice(0, 2).map((e) => e.title)).toEqual(['t', 'e'])
  })
  it('조용한 시간 — 일정과 할 일은 울리고 끄면 안 울린다, 내 답 기다림은 늘, 끝남은 안 울린다', async () => {
    const a = await mk({ kinds: { done: { phone: true } } }, NIGHT); a.emit('event', '', 't', ''); a.emit('done', '', 't', ''); expect(sent).toHaveLength(1)
    const b = await mk({ quietPass: false }, NIGHT); expect(b.emit('task', '', 't', '').mac).toBe(false); expect(sent).toHaveLength(1); b.emit('awaiting', '', 't', ''); expect(sent).toHaveLength(2)
  })
  it('늦은 것은 목록에만', async () => { const n = await mk(); expect(n.emit('event', '', 't', '', undefined, { silent: true }).mac).toBe(false); expect(sent).toHaveLength(0) })
  it('루틴에서 폰을 끈 것은 폰 설정이 켜져 있어도 안 간다', async () => { const n = await mk({ kinds: { routine: { phone: true } } }); n.emit('routine', 'b', 't', '', undefined, { push: false }); expect(sent).toHaveLength(0); n.emit('routine', 'b', 't', ''); expect(sent).toHaveLength(1) })
  it('🔴 폰으로 가는 글에 회의 링크와 장소를 싣지 않는다 — 번호만', async () => { const n = await mk(), e = n.emit('event', '', 't', 'b', undefined, { ref }); expect(sent[0].body).not.toMatch(/secret|우리 집/); expect(JSON.parse(sent[0].body).al).toBe(e.id) })
  it('폰이 꺼져 있으면 일정이 끝날 때까지만 들고 있는다', async () => { const n = await mk(); n.emit('event', '', 't', '', undefined, { until: Date.now() + 20 * 60_000 }); expect(sent[0].opts.TTL).toBeGreaterThan(1100); expect(sent[0].opts.TTL).toBeLessThanOrEqual(1200) })
})
