import { runOperation, type Operation, type Send } from './core'
import type { ExecuteContext, NodeItem, NodeProperty, NodeTypeDescription } from './types'

const OPERATIONS: { name: string; value: Operation; description: string }[] = [
  { name: 'Screen Prompt or Text', value: 'screenPrompt', description: 'Caelara Shield: injection patterns, hidden characters, personal data and secrets, with an allow, review or block verdict' },
  { name: 'Screen URL or Link', value: 'screenLink', description: 'Caelara Shield: lookalike and deceptive addresses, injection and secret patterns in a URL or text' },
  { name: 'Redact Output', value: 'screenOutput', description: 'Caelara Shield: check model output for leaked secrets and personal data and return a redacted copy' },
  { name: 'Screen Transaction', value: 'screenTransaction', description: 'Caelara Shield: read-only screen of a token or transaction before anything signs it' },
  { name: 'Pre-Execution Policy Guard', value: 'policyGuard', description: 'Open Edge Network: a signed allow, review or block pass over an action digest' },
  { name: 'Deterministic JS Sandbox', value: 'sandboxEval', description: 'Open Edge Network: run JavaScript with no network, filesystem or environment and get a signed receipt' },
  { name: 'Verify Execution Receipt', value: 'verifyReceipt', description: 'Open Edge Network: check a network-signed receipt or pass and return its claims' },
  { name: 'Get Trial Key', value: 'getTrialKey', description: 'Fetch a trial key for this workflow (50 calls over 7 days)' },
]
const show = (...ops: Operation[]) => ({ show: { operation: ops } })
const PROPERTIES: NodeProperty[] = [
  { displayName: 'Operation', name: 'operation', type: 'options', noDataExpression: true, default: 'screenPrompt', options: OPERATIONS.map((o) => ({ ...o, action: o.name })) },
  { displayName: 'Text', name: 'text', type: 'string', typeOptions: { rows: 4 }, default: '', required: true, description: 'The prompt, message or document text to screen', displayOptions: show('screenPrompt') },
  { displayName: 'Return Redacted Text', name: 'redact', type: 'boolean', default: true, displayOptions: show('screenPrompt') },
  { displayName: 'URL', name: 'url', type: 'string', default: '', placeholder: 'https://example.com/login', displayOptions: show('screenLink') },
  { displayName: 'Text', name: 'text', type: 'string', typeOptions: { rows: 3 }, default: '', description: 'Optional text to screen with the URL', displayOptions: show('screenLink') },
  { displayName: 'Model Output', name: 'output', type: 'string', typeOptions: { rows: 4 }, default: '', required: true, displayOptions: show('screenOutput') },
  { displayName: 'System Prompt', name: 'systemPrompt', type: 'string', typeOptions: { rows: 2 }, default: '', description: 'Optional: used only in this request to detect it being echoed back', displayOptions: show('screenOutput') },
  { displayName: 'Token', name: 'token', type: 'string', default: '', description: 'Token contract or Solana mint', displayOptions: show('screenTransaction') },
  { displayName: 'Transaction Hash', name: 'hash', type: 'string', default: '', displayOptions: show('screenTransaction') },
  { displayName: 'Chain', name: 'chain', type: 'options', default: 'base', options: ['base', 'ethereum', 'arbitrum', 'optimism', 'solana'].map((c) => ({ name: c, value: c })), displayOptions: show('screenTransaction') },
  { displayName: 'Destination', name: 'destination', type: 'string', default: '', description: 'Optional: the address you intend to pay, checked for lookalikes', displayOptions: show('screenTransaction') },
  { displayName: 'Action Type', name: 'actionType', type: 'string', default: '', required: true, placeholder: 'message.send', displayOptions: show('policyGuard') },
  { displayName: 'Payload', name: 'payload', type: 'string', typeOptions: { rows: 3 }, default: '', required: true, description: 'Hashed in this workflow; only its SHA-256 is sent', displayOptions: show('policyGuard') },
  { displayName: 'Context (JSON)', name: 'contextMeta', type: 'json', default: '', description: 'Optional small object your rules can read', displayOptions: show('policyGuard') },
  { displayName: 'Code', name: 'code', type: 'string', typeOptions: { rows: 6 }, default: 'input.rows.length', required: true, description: 'JavaScript; the completion value is the result. The input is available as the global input.', displayOptions: show('sandboxEval') },
  { displayName: 'Input (JSON)', name: 'input', type: 'json', default: '', displayOptions: show('sandboxEval') },
  { displayName: 'Timeout (ms)', name: 'timeoutMs', type: 'number', default: 50, typeOptions: { minValue: 1, maxValue: 50 }, displayOptions: show('sandboxEval') },
  { displayName: 'Receipt', name: 'receipt', type: 'string', default: '', required: true, description: 'A compact JWS, for example an execution receipt or signed pass', displayOptions: show('verifyReceipt') },
  { displayName: 'Use a Trial Key When No Key Is Set', name: 'autoTrial', type: 'boolean', default: true, description: 'Whether to fetch a trial key on first use when the credentials hold no key' },
]

export class Caelara {
  description: NodeTypeDescription = {
    displayName: 'Caelara Labs',
    name: 'caelara',
    icon: 'file:caelara.svg',
    group: ['transform'],
    version: 1,
    subtitle: '={{$parameter["operation"]}}',
    description: 'Caelara Shield and Open Edge Network: screen prompts, links, outputs and transactions before they run, and verify every result',
    defaults: { name: 'Caelara Labs' },
    inputs: ['main'],
    outputs: ['main'],
    credentials: [{ name: 'caelaraApi', required: false }],
    usableAsTool: true,
    properties: PROPERTIES,
  }

  async execute(this: ExecuteContext): Promise<NodeItem[][]> {
    const items = this.getInputData()
    let key: string | undefined
    try { key = String((await this.getCredentials('caelaraApi')).apiKey ?? '').trim() || undefined } catch { key = undefined }
    const store = this.getWorkflowStaticData('global')
    const send: Send = async (req) => {
      const r = await this.helpers.httpRequest({ ...req, json: true, returnFullResponse: true, ignoreHttpStatusErrors: true, timeout: 30_000 })
      return { status: r.statusCode, body: r.body }
    }
    const out: NodeItem[] = []
    for (let i = 0; i < items.length; i++) {
      try {
        const op = this.getNodeParameter('operation', i) as Operation
        const p: Record<string, unknown> = {}
        for (const prop of PROPERTIES) {
          if (prop.name === 'operation' || prop.name === 'autoTrial') continue
          if (prop.displayOptions?.show?.operation && !(prop.displayOptions.show.operation as string[]).includes(op)) continue
          p[prop.name] = this.getNodeParameter(prop.name, i, prop.default)
        }
        const json = await runOperation(op, p, send, {
          key,
          autoTrial: this.getNodeParameter('autoTrial', i, true) !== false,
          getCachedTrial: () => (typeof store.caelaraTrialKey === 'string' ? store.caelaraTrialKey : undefined),
          setCachedTrial: (k) => { store.caelaraTrialKey = k },
        })
        out.push({ json, pairedItem: { item: i } })
      } catch (e) {
        if (!this.continueOnFail()) throw e
        out.push({ json: { error: (e as Error).message }, pairedItem: { item: i } })
      }
    }
    return [out]
  }
}
