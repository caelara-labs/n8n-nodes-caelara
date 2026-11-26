// Copies the node icon next to the compiled node, where n8n looks for "file:caelara.svg".
import { copyFileSync, mkdirSync } from 'node:fs'
mkdirSync('dist/nodes/Caelara', { recursive: true })
copyFileSync('nodes/Caelara/caelara.svg', 'dist/nodes/Caelara/caelara.svg')
