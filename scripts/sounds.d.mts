export const PACK: string, ALERT: string, ENC: string
export function writePack(meta: Record<string, { file: string; [k: string]: unknown }>, bytesOf: (file: string) => Buffer): Buffer
export function seal(plain: Buffer, key: Buffer): Buffer
export function unseal(b: Buffer, key: Buffer): Buffer
export function staged(): { source: Buffer; fileName: string } | null
