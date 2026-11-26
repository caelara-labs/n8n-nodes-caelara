# n8n-nodes-caelara

[![npm version](https://img.shields.io/npm/v/n8n-nodes-caelara?label=npm&color=7FC8A0)](https://www.npmjs.com/package/n8n-nodes-caelara)
[![ci](https://github.com/caelara-labs/n8n-nodes-caelara/actions/workflows/ci.yml/badge.svg)](https://github.com/caelara-labs/n8n-nodes-caelara/actions/workflows/ci.yml)

An n8n community node for **Caelara Shield** and **Open Edge Network** by Caelara Labs: screen prompts, links, model output
and transactions before a workflow acts on them, run checks in a deterministic sandbox, and verify every signed result.
Powered by Caelara Labs (https://caelaralabs.com) · Software that decides, never custody.

## Install

In n8n: **Settings → Community Nodes → Install**, enter `n8n-nodes-caelara`, and confirm. Self-hosted from the command line:

```bash
npm install n8n-nodes-caelara
```

Then add the **Caelara Labs** node to a workflow. It also works as a tool for n8n's AI Agent node.

## One-click workflow import: prompt and link firewall

[`examples/prompt-and-link-firewall.workflow.json`](examples/prompt-and-link-firewall.workflow.json) is a ready workflow:
an incoming message is screened for prompt injection, its link is screened, a receipt is verified, and only an all-clear
result continues; anything else is held for a person.

```text
Trigger -> Incoming message -> Screen prompt -> Screen link -> Verify receipt -> All clear? -> Safe to act
                                                                                          \-> Hold for a person
```

1. Install the node (below), then open the [raw workflow file](https://raw.githubusercontent.com/caelara-labs/n8n-nodes-caelara/main/examples/prompt-and-link-firewall.workflow.json) and copy all of it.
2. In an empty n8n workflow, press **Ctrl+V** (or **Cmd+V**) on the canvas. The whole workflow appears, wired.
   Or use **⋯ → Import from File** with the downloaded `.json`, or **Import from URL** with the raw link above.
3. Click **Test workflow**. With no credential set, the node sets up a trial key on first use; add your own **Caelara Labs API**
   credential at any time.
4. Replace **Incoming message** with your real trigger (Webhook, Telegram, email) and continue from **Safe to act**.

The bundled sample message carries a hidden instruction, so the first run lands on **Hold for a person**: that is the
firewall working. The receipt in it is a real network-signed receipt and verifies.

## Verify receipts offline

```bash
git clone https://github.com/caelara-labs/n8n-nodes-caelara && cd n8n-nodes-caelara
node examples/verify-receipt-offline.mjs                  # bundled sample, pinned key set, no network
node examples/verify-receipt-offline.mjs --live           # refresh the key set from /.well-known/jwks.json first
node examples/verify-receipt-offline.mjs <receipt|file>   # your own receipt or signed pass
```

Zero dependencies (Node's own Ed25519). A one-character change to a receipt is rejected, and audits need no access to
Caelara Labs.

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
- Keys: https://caelaralabs.com. Add yours to the credential at any time.

## Notes

- Screening is heuristic and will miss attacks; treat review as "ask a person".
- Transaction screening is read-only. The node never signs, holds keys or moves anything.
- Errors come back as readable messages; with **Continue On Fail** they become an `error` field on the item.

## Development

```bash
npm install
npm test      # builds to dist/ and runs the unit tests
node examples/verify-receipt-offline.mjs
```

## License

MIT. See `LICENSE`. Powered by Caelara Labs · https://caelaralabs.com
