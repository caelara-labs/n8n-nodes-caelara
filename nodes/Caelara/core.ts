// Pure core of the Caelara Labs n8n node: which route each operation calls, the request body it sends, the trial key
// flow (with its small proof of work) and readable errors. No n8n import, so it is tested directly with node --test.
import { createHash } from 'node:crypto'

export const SHIELD_HOST = 'https://shield.caelaralabs.com'
export const API_HOST = 'https://api.caelaralabs.com'
export const USER_AGENT = 'CaelaraLabs-n8n/1.0'
export const TRIAL_SOURCE = 'runtime_n8n'

export type Operation =
  | 'screenPrompt' | 'screenLink' | 'screenOutput' | 'screenTransaction'
  | 'policyGuard' | 'sandboxEval' | 'verifyReceipt' | 'getTrialKey'

export interface HttpRequest { method: 'POST'; url: string; headers: Record<string, string>; body: Record<string, unknown> }
export interface HttpResponse { status: number; body: unknown }
export type Send = (req: HttpRequest) => Promise<HttpResponse>

// Routes that answer without a key: the link screen has a small free daily allowance, receipt checks are always free.
export const KEYLESS: ReadonlySet<Operation> = new Set<Operation>(['screenLink', 'verifyReceipt', 'getTrialKey'])

const sha256Hex = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex')
const text = (v: unknown, name: string, max: number): string => {
  if (typeof v !== 'string' || !v.trim()) throw new Error(`${name} is required.`)
  if (v.length > max) throw new Error(`${name} must be at most ${max} characters.`)
  return v
}
const optText = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
const jsonObject = (v: unknown, name: string): Record<string, unknown> | undefined => {
  if (v === undefined || v === null || v === '') return undefined
  const o = typeof v === 'string' ? JSON.parse(v) : v
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error(`${name} must be a JSON object.`)
  return o as Record<string, unknown>
}

// One route and body per operation. Parameters come straight from the node's fields.
export function buildCall(op: Operation, p: Record<string, unknown>): { url: string; body: Record<string, unknown> } {
  switch (op) {
    case 'screenPrompt':
      return { url: `${SHIELD_HOST}/v1/shield/prompt`, body: { text: text(p.text, 'Text', 200_000), redact: p.redact !== false } }
    case 'screenLink': {
      const url = optText(p.url), t = optText(p.text)
      if (!url && !t) throw new Error('Send a URL, some text, or both.')
      return { url: `${API_HOST}/v1/shield/inspect`, body: { ...(url ? { url } : {}), ...(t ? { text: t } : {}) } }
    }
    case 'screenOutput': {
      const sp = optText(p.systemPrompt)
      return { url: `${SHIELD_HOST}/v1/shield/output`, body: { output: text(p.output, 'Output', 200_000), redact: true, ...(sp ? { system_prompt: sp } : {}) } }
    }
    case 'screenTransaction': {
      const token = optText(p.token), hash = optText(p.hash), destination = optText(p.destination)
      if (!token && !hash) throw new Error('Send a token (contract or Solana mint) or a transaction hash.')
      return { url: `${SHIELD_HOST}/v1/shield/tx`, body: { chain: optText(p.chain) ?? 'base', ...(token ? { token } : {}), ...(hash ? { hash } : {}), ...(destination ? { destination } : {}) } }
    }
    case 'policyGuard': {
      // The payload is hashed here; only its SHA-256 leaves the workflow.
      const meta = jsonObject(p.contextMeta, 'Context')
      return { url: `${API_HOST}/v1/guard/eval`, body: { action_type: text(p.actionType, 'Action type', 120), payload_sha256: sha256Hex(text(p.payload, 'Payload', 1_000_000)), ...(meta ? { context_meta: meta } : {}) } }
    }
    case 'sandboxEval': {
      const input = jsonObject(p.input, 'Input')
      const t = Number(p.timeoutMs)
      return { url: `${API_HOST}/v1/sandbox/eval`, body: { runtime: 'js', code: text(p.code, 'Code', 65_536), ...(input ? { input_json: input } : {}), ...(Number.isInteger(t) && t >= 1 && t <= 50 ? { timeout_ms: t } : {}) } }
    }
    case 'verifyReceipt':
      return { url: `${API_HOST}/v1/receipts/verify`, body: { receipt: text(p.receipt, 'Receipt', 16_384).trim() } }
    case 'getTrialKey':
      return { url: `${API_HOST}/v1/keys/trial-key`, body: { source: TRIAL_SOURCE } }
  }
}

const leadingZeroBits = (hex: string): number => {
  let n = 0
  for (const ch of hex) { const v = parseInt(ch, 16); if (v === 0) { n += 4; continue } return n + Math.clz32(v) - 28 }
  return n
}
// Finds a decimal nonce so that SHA-256("<challenge>.<nonce>") starts with the requested zero bits.
export function solveProof(challenge: string, bits: number, limit = 50_000_000): string {
  if (!Number.isInteger(bits) || bits < 0 || bits > 32) throw new Error('The trial service asked for an unexpected proof size.')
  for (let n = 0; n < limit; n++) if (leadingZeroBits(sha256Hex(`${challenge}.${n}`)) >= bits) return String(n)
  throw new Error('Could not solve the trial proof of work.')
}

const headers = (key?: string, extra: Record<string, string> = {}): Record<string, string> =>
  ({ 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': USER_AGENT, ...(key ? { 'X-Caelara-Key': key } : {}), ...extra })

export interface TrialKey { key: string; calls_remaining?: number; expires_at?: string }
// One trial key: 50 calls over 7 days. A second key from the same network the same day needs a small proof of work.
export async function mintTrialKey(send: Send): Promise<TrialKey> {
  const { url, body } = buildCall('getTrialKey', {})
  let r = await send({ method: 'POST', url, headers: headers(), body })
  const b = r.body as Record<string, unknown> | null
  if (r.status === 428 && b && typeof b.challenge === 'string' && typeof b.bits === 'number') {
    const nonce = solveProof(b.challenge, b.bits)
    r = await send({ method: 'POST', url, headers: headers(undefined, { 'X-Caelara-Challenge': b.challenge, 'X-Caelara-Proof': nonce }), body })
  }
  const k = r.body as Record<string, unknown> | null
  if ((r.status === 200 || r.status === 201) && k && typeof k.key === 'string') {
    return { key: k.key, ...(typeof k.calls_remaining === 'number' ? { calls_remaining: k.calls_remaining } : {}), ...(typeof k.expires_at === 'string' ? { expires_at: k.expires_at } : {}) }
  }
  throw new Error(readable(r))
}

export function readable(r: HttpResponse): string {
  const b = (r.body && typeof r.body === 'object' ? r.body : {}) as Record<string, unknown>
  const msg = typeof b.message === 'string' ? b.message : typeof b.error === 'string' ? b.error : ''
  if (r.status === 401) return `A Caelara key is required for this operation. ${msg}`.trim()
  if (r.status === 402) return 'This call needs a key with balance: add a Caelara key to the credentials, or enable the trial key. Prepaid packs: https://caelaralabs.com/pass/'
  if (r.status === 429) return `Rate limited: ${msg || 'try again shortly.'}`
  return `Caelara Labs answered HTTP ${r.status}${msg ? `: ${msg}` : ''}`
}

export interface RunOptions { key?: string; autoTrial: boolean; getCachedTrial(): string | undefined; setCachedTrial(k: string): void }
// Runs one operation. Without a configured key, keyed operations use a cached trial key, minting one on first use.
export async function runOperation(op: Operation, p: Record<string, unknown>, send: Send, o: RunOptions): Promise<Record<string, unknown>> {
  if (op === 'getTrialKey') {
    const t = await mintTrialKey(send)
    o.setCachedTrial(t.key)
    return { key_issued: true, key_hint: `${t.key.slice(0, 9)}****${t.key.slice(-4)}`, ...(t.calls_remaining !== undefined ? { calls_remaining: t.calls_remaining } : {}), ...(t.expires_at ? { expires_at: t.expires_at } : {}), note: 'The key is kept in this workflow only and used when no Caelara key is set in the credentials.' }
  }
  const call = buildCall(op, p)
  let key = o.key || o.getCachedTrial()
  if (!key && !KEYLESS.has(op) && o.autoTrial) { key = (await mintTrialKey(send)).key; o.setCachedTrial(key) }
  const r = await send({ method: 'POST', url: call.url, headers: headers(key), body: call.body })
  if (r.status >= 200 && r.status < 300 && r.body && typeof r.body === 'object') return r.body as Record<string, unknown>
  throw new Error(readable(r))
}
