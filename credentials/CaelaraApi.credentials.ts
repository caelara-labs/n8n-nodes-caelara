import type { CredentialProperty } from '../nodes/Caelara/types'

export class CaelaraApi {
  name = 'caelaraApi'
  displayName = 'Caelara Labs API'
  documentationUrl = 'https://github.com/caelara-labs/n8n-nodes-caelara#credentials'
  properties: CredentialProperty[] = [
    {
      displayName: 'Caelara Key',
      name: 'apiKey',
      type: 'string',
      typeOptions: { password: true },
      default: '',
      placeholder: 'ck_...',
      description: 'Sent as X-Caelara-Key. Leave empty to have the node fetch a trial key on first use (50 calls over 7 days).',
    },
  ]
}
