// Copyright (C) 2026 devsimsek

import { chmodSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Keep the full renderer dependency trees out of the CLI installation.
function library(name) {
  const dir = dirname(fileURLToPath(import.meta.resolve(name)))
  const read = (file) => readFileSync(join(dir, file))
  const license = read('../LICENSE').toString().replaceAll('--', '- -')
  const js = read(`${name}.min.js`)
  const notice = `<!-- ${license} -->`
  if (name === 'mermaid')
    return `${notice}<script type="text/plain" id="mermaid-source">${js.toString('base64')}</script>`
  const css = read('katex.min.css')
    .toString()
    .replace(
      /src:url\((fonts\/[^)]+\.woff2)\)[^}]+/g,
      (_, font) =>
        `src:url(data:font/woff2;base64,${read(font).toString('base64')}) format("woff2")`,
    )
  if (css.includes('url(fonts/')) throw Error('KaTeX contains external fonts')
  return `${notice}<style>${css}</style><script>${js.toString().replace(/<\/script/gi, '<\\/script')}</script>`
}

for (const name of ['katex', 'mermaid']) writeFileSync(`dist/${name}.fragment`, library(name))
chmodSync('dist/cli.js', 0o755)
