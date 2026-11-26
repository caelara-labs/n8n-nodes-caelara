# n8n-nodes-caelara

An n8n community node for **Caelara Shield** and **Open Edge Network** by Caelara Labs: screen prompts, links, model output
and transactions before a workflow acts on them, run checks in a deterministic sandbox, and verify every signed result.

## Install

In n8n: **Settings → Community Nodes → Install**, enter `n8n-nodes-caelara`, and confirm. Self-hosted from the command line:

```bash
npm install n8n-nodes-caelara
```

Then add the **Caelara Labs** node to a workflow. It also works as a tool for n8n's AI Agent node.

## Operations

| Operation | Route | What it returns |
|---|---|---|
| Screen Prompt or Text | `POST https://shield.caelaralabs.com/v1/shield/prompt` | allow, review or block, a risk score, findings and an optional redacted copy |
| Screen URL or Link | `POST https://api.caelaralabs.com/v1/shield/inspect` | allow, warn or block with reason codes (lookalike and deceptive addresses, injection, secrets) |
| Redact Output | `POST https://shield.caelaralabs.com/v1/shield/output` | a verdict on leaked secrets and personal data, and a redacted copy of the output |
| Screen Transaction | `POST https://shield.caelaralabs.com/v1/shield/tx` | a read-only token and transaction screen before anything signs it |
| Pre-Execution Policy Guard | `POST https://api.caelaralabs.com/v1/guard/eval` | an Ed25519-signed allow, review or block pass over an action digest |
| Deterministic JS Sandbox | `POST https://api.caelaralabs.com/v1/sandbox/eval` | the result of JavaScript run with no network, filesystem or environment, with a signed execution receipt |
| Verify Execution Receipt | `POST https://api.caelaralabs.com/v1/receipts/verify` | the claims of a network-signed receipt or pass, or why it does not verify |
| Get Trial Key | `POST https://api.caelaralabs.com/v1/keys/trial-key` | a trial key for this workflow (50 calls over 7 days), shown only as a masked hint |

The Policy Guard hashes the payload inside the workflow: only its SHA-256 is sent. Receipts verify offline too, against
`https://api.caelaralabs.com/.well-known/jwks.json`.

## Credentials

Create a **Caelara Labs API** credential and paste a Caelara key (sent as `X-Caelara-Key`). The credential is optional:

- With no key, the node fetches a trial key on first use (50 calls over 7 days) and keeps it in the workflow's static
  data, so later runs reuse it. Switch this off with **Use a Trial Key When No Key Is Set**.
- Screen URL or Link and Verify Execution Receipt also answer without a key.
- For more volume, get a key or a one-time prepaid pack at https://caelaralabs.com/pass/ and add it to the credential.

## Notes

- Screening is heuristic and will miss attacks; treat review as "ask a person".
- Transaction screening is read-only. The node never signs, holds keys or moves funds.
- Errors come back as readable messages; with **Continue On Fail** they become an `error` field on the item.

## Development

```bash
npm install
npm test      # builds to dist/ and runs the unit tests
```

## License

MIT. See `LICENSE`. Powered by Caelara Labs · https://caelaralabs.com
