// npm test (builds first): the compiled node and credential, driven through a stand-in for n8n's execute context.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { Caelara } = require('../dist/nodes/Caelara/Caelara.node.js')
const { CaelaraApi } = require('../dist/credentials/CaelaraApi.credentials.js')
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const TRIAL = ['ck', 'trial', 'b'.repeat(28) + '9999'].join('_')

function context({ params, items = [{ json: {} }], apiKey, failOpen = false, reply }) {
  const store = {}, calls = []
  return {
    calls, store,
    ctx: {
      getInputData: () => items,
      getNodeParameter: (name, i, fallback) => (name in params ? (typeof params[name] === 'function' ? params[name](i) : params[name]) : fallback),
      getCredentials: async () => { if (apiKey === undefined) throw new Error('no credentials'); return { apiKey } },
      getWorkflowStaticData: () => store,
      continueOnFail: () => failOpen,
      helpers: { httpRequest: async (o) => { calls.push(o); return reply(o) } },
    },
  }
}

test('the package follows the n8n community node manifest', () => {
  assert.match(pkg.name, /^n8n-nodes-/)
  assert.ok(pkg.keywords.includes('n8n-community-node-package'))
  assert.equal(pkg.n8n.n8nNodesApiVersion, 1)
  for (const f of [...pkg.n8n.nodes, ...pkg.n8n.credentials]) assert.ok(existsSync(new URL('../' + f, import.meta.url)), f)
  assert.ok(existsSync(new URL('../dist/nodes/Caelara/caelara.svg', import.meta.url)), 'icon next to the node')
  assert.equal(pkg.license, 'MIT'); assert.ok(!pkg.dependencies, 'no runtime dependencies')
  const d = new Caelara().description
  assert.equal(d.name, 'caelara'); assert.equal(d.icon, 'file:caelara.svg'); assert.deepEqual(d.credentials, [{ name: 'caelaraApi', required: false }])
  assert.deepEqual(d.properties[0].options.map((o) => o.value), ['screenPrompt', 'screenLink', 'screenOutput', 'screenTransaction', 'policyGuard', 'sandboxEval', 'verifyReceipt', 'getTrialKey'])
  const c = new CaelaraApi()
  assert.equal(c.name, 'caelaraApi'); assert.equal(c.properties[0].typeOptions.password, true)
})

test('each item runs once with the configured key, and the result is paired to its item', async () => {
  const { ctx, calls } = context({
    apiKey: 'configured-key-value',
    items: [{ json: { a: 1 } }, { json: { a: 2 } }],
    params: { operation: 'screenPrompt', text: (i) => `text ${i}`, redact: true, autoTrial: true },
    reply: (o) => ({ statusCode: 200, body: { verdict: o.body.text === 'text 1' ? 'block' : 'allow' } }),
  })
  const [out] = await new Caelara().execute.call(ctx)
  assert.deepEqual(out.map((o) => [o.json.verdict, o.pairedItem.item]), [['allow', 0], ['block', 1]])
  assert.equal(calls.length, 2); assert.equal(calls[0].url, 'https://shield.caelaralabs.com/v1/shield/prompt')
  assert.equal(calls[0].headers['X-Caelara-Key'], 'configured-key-value'); assert.equal(calls[0].ignoreHttpStatusErrors, true)
  assert.ok(!('url' in calls[0].body), 'parameters of other operations are not sent')
})

test('with no credentials the node fetches one trial key, keeps it in the workflow and reuses it', async () => {
  const { ctx, calls, store } = context({
    params: { operation: 'sandboxEval', code: 'input.n', input: '{"n":1}', timeoutMs: 50, autoTrial: true },
    items: [{ json: {} }, { json: {} }],
    reply: (o) => (o.url.endsWith('/v1/keys/trial-key') ? { statusCode: 201, body: { key: TRIAL } } : { statusCode: 200, body: { result: 1 } }),
  })
  const [out] = await new Caelara().execute.call(ctx)
  assert.equal(out.length, 2); assert.equal(store.caelaraTrialKey, TRIAL)
  assert.equal(calls.filter((c) => c.url.endsWith('/v1/keys/trial-key')).length, 1)
  assert.ok(calls.filter((c) => c.url.endsWith('/v1/sandbox/eval')).every((c) => c.headers['X-Caelara-Key'] === TRIAL))
  assert.ok(!JSON.stringify(out).includes(TRIAL), 'the key never appears in the output')
})

test('errors stop the run, or become an error item when the workflow continues on fail', async () => {
  const base = { apiKey: 'k', params: { operation: 'verifyReceipt', receipt: 'a.b.c', autoTrial: false }, reply: () => ({ statusCode: 400, body: { error: 'malformed' } }) }
  await assert.rejects(new Caelara().execute.call(context(base).ctx), /HTTP 400/)
  const [out] = await new Caelara().execute.call(context({ ...base, failOpen: true }).ctx)
  assert.match(out[0].json.error, /HTTP 400: malformed/)
})
