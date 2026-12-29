// Copyright (C) 2026 devsimsek

import { parse as yaml } from 'yaml'
import { validate, type Worksheet } from './model.js'

export function parse(source: string, format = 'auto'): Worksheet {
  let text = source.trim()
  if (
    format === 'md' ||
    format === 'markdown' ||
    (format === 'auto' && /^(#|```)/.test(text) && text.includes('```'))
  ) {
    const block = /^```(json|yaml|yml|paperloop)[ \t]*\r?\n([\s\S]*?)^```[ \t]*\r?$/m.exec(text)
    if (!block) throw Error('Expected a fenced json or yaml worksheet in Markdown')
    format = block[1]
    text = block[2].trim()
  }
  const data: unknown =
    format === 'json' || (format === 'auto' && text.startsWith('{'))
      ? JSON.parse(text)
      : yaml(text, { maxAliasCount: 0, logLevel: 'error' })
  validate(data)
  return data
}
