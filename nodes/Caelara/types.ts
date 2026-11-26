// The small part of n8n's node interface this package uses, declared locally so the package has no runtime dependency.
// It matches n8n-workflow's INodeType / IExecuteFunctions for these members.
export interface NodePropertyOption { name: string; value: string; description?: string; action?: string }
export interface NodeProperty {
  displayName: string
  name: string
  type: 'string' | 'boolean' | 'number' | 'options' | 'json' | 'notice'
  default: unknown
  description?: string
  placeholder?: string
  required?: boolean
  noDataExpression?: boolean
  typeOptions?: Record<string, unknown>
  options?: NodePropertyOption[]
  displayOptions?: { show?: Record<string, unknown[]> }
}
export interface NodeTypeDescription {
  displayName: string
  name: string
  icon: string
  group: string[]
  version: number
  subtitle?: string
  description: string
  defaults: { name: string }
  inputs: string[]
  outputs: string[]
  credentials?: { name: string; required: boolean }[]
  usableAsTool?: boolean
  properties: NodeProperty[]
}
export interface NodeItem { json: Record<string, unknown>; pairedItem?: { item: number } }
export interface HttpRequestOptions {
  method: string
  url: string
  headers: Record<string, string>
  body: unknown
  json: boolean
  returnFullResponse: boolean
  ignoreHttpStatusErrors: boolean
  timeout: number
}
export interface ExecuteContext {
  getInputData(): NodeItem[]
  getNodeParameter(name: string, index: number, fallback?: unknown): unknown
  getCredentials(name: string): Promise<Record<string, unknown>>
  getWorkflowStaticData(type: 'global' | 'node'): Record<string, unknown>
  continueOnFail(): boolean
  helpers: { httpRequest(o: HttpRequestOptions): Promise<{ statusCode: number; body: unknown }> }
}
export interface CredentialProperty { displayName: string; name: string; type: 'string'; typeOptions?: { password?: boolean }; default: string; description?: string; placeholder?: string }
