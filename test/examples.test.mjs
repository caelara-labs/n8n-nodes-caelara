// node --test test/
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { verifyReceipt, sampleReceipt, pinnedKeys, tamper } from '../examples/verify-receipt-offline.mjs'

const wf = JSON.parse(readFileSync(new URL('../examples/prompt-and-link-firewall.workflow.json', import.meta.url), 'utf8'))

test('the example workflow is importable n8n JSON wired end to end', () => {
  assert.equal(typeof wf.name, 'string')
  const names = new Set(wf.nodes.map((n) => n.name))
  assert.equal(names.size, wf.nodes.length, 'node names are unique')
  assert.equal(new Set(wf.nodes.map((n) => n.id)).size, wf.nodes.length, 'node ids are unique')
  for (const n of wf.nodes) {
    assert.ok(n.type && Number.isFinite(n.typeVersion) && Array.isArray(n.position) && n.position.length === 2, n.name)
  }
  for (const [from, c] of Object.entries(wf.connections)) {
    assert.ok(names.has(from), from)
    for (const branch of c.main) for (const t of branch) assert.ok(names.has(t.node), t.node)
  }
  const reached = new Set(['When clicking Test workflow'])
  let grew = true
  while (grew) { grew = false; for (const [from, c] of Object.entries(wf.connections)) if (reached.has(from)) for (const b of c.main) for (const t of b) if (!reached.has(t.node)) { reached.add(t.node); grew = true } }
  assert.equal(reached.size, wf.nodes.length, 'every node is reachable from the trigger')
})

test('the workflow uses the Caelara Labs node for the prompt screen, the link screen and receipt verification', () => {
  const ops = wf.nodes.filter((n) => n.type === 'n8n-nodes-caelara.caelara').map((n) => n.parameters.operation)
  assert.deepEqual(ops, ['screenPrompt', 'screenLink', 'verifyReceipt'])
  const set = wf.nodes.find((n) => n.name === 'Incoming message')
  const receipt = set.parameters.assignments.assignments.find((a) => a.name === 'receipt').value
  assert.equal(verifyReceipt(receipt, pinnedKeys()).valid, true, 'the bundled receipt is real and verifies')
  assert.ok(!JSON.stringify(wf).match(/ck_(trial|edge|pass|live)_[A-Za-z0-9]{8,}/), 'no key in the workflow')
  assert.ok(!('credentials' in wf.nodes.find((n) => n.type === 'n8n-nodes-caelara.caelara')), 'credentials are left to the importer')
})

test('verify-receipt-offline: the bundled receipt verifies against the pinned keys and tampering is rejected', () => {
  assert.equal(verifyReceipt(sampleReceipt(), pinnedKeys()).valid, true)
  assert.equal(verifyReceipt(tamper(sampleReceipt()), pinnedKeys()).valid, false)
  assert.equal(verifyReceipt(sampleReceipt(), []).reason, 'unknown_key')
})
