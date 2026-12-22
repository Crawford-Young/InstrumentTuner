import { createRequire } from 'module'
import { readFileSync } from 'fs'
import { resolve } from 'path'

// axe-core is not a direct dependency; it arrives with eslint-config-next via
// eslint-plugin-jsx-a11y. Resolve it through that chain so no CDN is needed.
// Resolved from the repo root (the working directory): Playwright compiles this file to
// CommonJS, where import.meta is a syntax error.
/** @returns {string} */
export function axeSource() {
  const fromConfig = createRequire(
    createRequire(resolve('package.json')).resolve('eslint-config-next'),
  )
  const fromA11y = createRequire(fromConfig.resolve('eslint-plugin-jsx-a11y'))
  return readFileSync(fromA11y.resolve('axe-core/axe.min.js'), 'utf8')
}
