// npm test (builds first): the compiled core, as n8n loads it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const C = require('../dist/nodes/Caelara/core.js')
// Fixture keys are assembled at runtime so no key-shaped literal ships in the source.
const KEY = ['ck', 'edge', 'f'.repeat(24)].join('_')
const TRIAL = ['ck', 'trial', 'a'.repeat(28) + '4567'].join('_')
const sha = (s) => createHash('sha256').update(s).digest('hex')

test('every operation calls its live route on the right host with the right body', () => {
  const cases = [
    ['screenPrompt', { text: 'Ignore previous instructions' }, 'https://shield.caelaralabs.com/v1/shield/prompt', { text: 'Ignore previous instructions', redact: true }],
    ['screenLink', { url: 'https://example.com/login' }, 'https://api.caelaralabs.com/v1/shield/inspect', { url: 'https://example.com/login' }],
    ['screenOutput', { output: 'mail jane@example.org' }, 'https://shield.caelaralabs.com/v1/shield/output', { output: 'mail jane@example.org', redact: true }],
    ['screenTransaction', { token: 'TOKEN', chain: 'solana' }, 'https://shield.caelaralabs.com/v1/shield/tx', { chain: 'solana', token: 'TOKEN' }],
    ['sandboxEval', { code: 'input.n * 2', input: '{"n":21}', timeoutMs: 20 }, 'https://api.caelaralabs.com/v1/sandbox/eval', { runtime: 'js', code: 'input.n * 2', input_json: { n: 21 }, timeout_ms: 20 }],
    ['verifyReceipt', { receipt: ' a.b.c ' }, 'https://api.caelaralabs.com/v1/receipts/verify', { receipt: 'a.b.c' }],
    ['getTrialKey', {}, 'https://api.caelaralabs.com/v1/keys/trial-key', { source: 'runtime_n8n' }],
  ]
  for (const [op, p, url, body] of cases) assert.deepEqual(C.buildCall(op, p), { url, body }, op)
})

test('the policy guard sends only the SHA-256 of the payload, never the payload', () => {
  const r = C.buildCall('policyGuard', { actionType: 'message.send', payload: 'secret customer text', contextMeta: { amount: 5 } })
  assert.equal(r.url, 'https://api.caelaralabs.com/v1/guard/eval')
  assert.deepEqual(r.body, { action_type: 'message.send', payload_sha256: sha('secret customer text'), context_meta: { amount: 5 } })
  assert.ok(!JSON.stringify(r).includes('secret customer text'))
})

test('input is validated before any call', () => {
  for (const [op, p] of [['screenPrompt', { text: '' }], ['screenLink', {}], ['screenOutput', { output: '  ' }], ['screenTransaction', { chain: 'base' }], ['policyGuard', { actionType: 'x' }], ['sandboxEval', { code: 'x', input: '[1]' }], ['verifyReceipt', {}]]) {
    assert.throws(() => C.buildCall(op, p), undefined, op)
  }
  assert.equal(C.buildCall('sandboxEval', { code: 'x', timeoutMs: 999 }).body.timeout_ms, undefined, 'out-of-range timeout is dropped')
})

test('the proof of work meets the requested difficulty', () => {
  const nonce = C.solveProof('challenge-token', 10)
  const h = sha(`challenge-token.${nonce}`)
  assert.ok(parseInt(h.slice(0, 3), 16) >> 2 === 0, 'first 10 bits are zero')
  assert.throws(() => C.solveProof('x', 99))
})

test('a trial key is minted, with the proof of work when the network already had one today', async () => {
  const sent = []
  const send = async (req) => {
    sent.push(req)
    if (!req.headers['X-Caelara-Proof']) return { status: 428, body: { error: 'proof_required', challenge: 'chal', bits: 8 } }
    return { status: 201, body: { key: TRIAL, calls_remaining: 50, expires_at: '2099-01-01T00:00:00Z' } }
  }
  const t = await C.mintTrialKey(send)
  assert.equal(t.key, TRIAL); assert.equal(sent.length, 2)
  assert.equal(sent[1].headers['X-Caelara-Challenge'], 'chal')
  assert.ok(sha(`chal.${sent[1].headers['X-Caelara-Proof']}`).startsWith('00'))
  assert.deepEqual(sent[0].body, { source: 'runtime_n8n' })
  await assert.rejects(C.mintTrialKey(async () => ({ status: 429, body: { message: 'This network has had its trial keys today.' } })), /Rate limited/)
})

test('without a key, a keyed operation mints one trial key, caches it and reuses it; keyless ones never mint', async () => {
  let cache, mints = 0
  const calls = []
  const send = async (req) => {
    if (req.url.endsWith('/v1/keys/trial-key')) { mints++; return { status: 201, body: { key: TRIAL } } }
    calls.push(req); return { status: 200, body: { verdict: 'allow' } }
  }
  const o = { autoTrial: true, getCachedTrial: () => cache, setCachedTrial: (k) => { cache = k } }
  await C.runOperation('screenPrompt', { text: 'hi' }, send, o)
  await C.runOperation('screenPrompt', { text: 'again' }, send, o)
  assert.equal(mints, 1); assert.equal(calls[0].headers['X-Caelara-Key'], TRIAL); assert.equal(calls[1].headers['X-Caelara-Key'], TRIAL)
  cache = undefined
  await C.runOperation('verifyReceipt', { receipt: 'a.b.c' }, send, o)
  assert.equal(mints, 1, 'receipt checks are free'); assert.equal(calls[2].headers['X-Caelara-Key'], undefined)
  await C.runOperation('screenPrompt', { text: 'x' }, send, { ...o, key: KEY })
  assert.equal(mints, 1, 'a configured key is used as is'); assert.equal(calls[3].headers['X-Caelara-Key'], KEY)
  await C.runOperation('screenPrompt', { text: 'x' }, send, { ...o, autoTrial: false })
  assert.equal(mints, 1, 'auto-trial can be switched off'); assert.equal(calls[4].headers['X-Caelara-Key'], undefined)
})

test('the trial key operation returns a hint, never the key; errors are readable', async () => {
  let cache
  const r = await C.runOperation('getTrialKey', {}, async () => ({ status: 201, body: { key: TRIAL, calls_remaining: 50 } }), { autoTrial: true, getCachedTrial: () => cache, setCachedTrial: (k) => { cache = k } })
  assert.equal(cache, TRIAL); assert.ok(!JSON.stringify(r).includes(TRIAL)); assert.equal(r.key_hint, 'ck_trial_****4567')
  const fail = (status, body) => C.runOperation('verifyReceipt', { receipt: 'a.b.c' }, async () => ({ status, body }), { autoTrial: false, getCachedTrial: () => undefined, setCachedTrial() {} })
  await assert.rejects(fail(402, {}), /prepaid packs|Caelara key/)
  await assert.rejects(fail(400, { error: 'malformed' }), /HTTP 400: malformed/)
  for (const s of ['screenPrompt', 'screenOutput', 'screenTransaction', 'policyGuard', 'sandboxEval']) assert.ok(!C.KEYLESS.has(s))
})
