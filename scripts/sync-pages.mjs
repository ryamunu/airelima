import { cp, mkdir, rm } from 'node:fs/promises'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const dist = resolve(root, 'dist')
const docs = resolve(root, 'docs')

await mkdir(docs, { recursive: true })
for (const path of ['assets', 'data', 'index.html', 'favicon.svg']) {
  await rm(resolve(docs, path), { recursive: true, force: true })
  await cp(resolve(dist, path), resolve(docs, path), { recursive: true })
}
console.log('GitHub Pages files copied into docs/.')
