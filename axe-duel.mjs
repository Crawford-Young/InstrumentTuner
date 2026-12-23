// axe-core sweep of the whole Duel flow, both themes:
// Tap mode:   privacy gate -> tap turn (setup is scanned in the guess pass).
// Guess mode: setup -> privacy gate -> guess turn -> round result -> match over.
// Runs wcag2a/wcag2aa plus page-has-heading-one (a best-practice rule, so the
// tags alone would miss a missing h1).
// Usage: start a server (pnpm dev or pnpm build && pnpm start), then
//   node axe-duel.mjs [baseUrl]        (default http://localhost:3000)
import { chromium } from '@playwright/test'
import { axeSource } from './e2e/support/axe-source.mjs'

const BASE_URL = process.argv[2] ?? 'http://localhost:3000'
const THEMES = ['dark', 'light']
// P2 guesses the far end of the range so rounds are rarely tied; a tie
// (target 160) just costs another loop, and this cap bounds the loop.
const MAX_ROUNDS = 20

// A new Duel screen ignores presses for a little less than this.
const LOOK_MS = 700

const AXE = axeSource()

async function press(button) {
  await button.waitFor()
  await button.page().waitForTimeout(LOOK_MS)
  await button.click()
}

async function runAxe(page, label) {
  await page.addScriptTag({ content: AXE })
  const results = await page.evaluate(() =>
    window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } }),
  )
  const headingResults = await page.evaluate(() =>
    window.axe.run(document, { runOnly: { type: 'rule', values: ['page-has-heading-one'] } }),
  )
  const v = [...results.violations, ...headingResults.violations]
  console.log(`\n=== ${label}: ${v.length} violations ===`)
  for (const item of v) {
    console.log(`  [${item.impact}] ${item.id}: ${item.help} (${item.nodes.length} nodes)`)
    for (const n of item.nodes) {
      console.log(`    target: ${n.target.join(' ')}`)
      console.log(`    why: ${n.failureSummary?.replace(/\n/g, ' ')}`)
    }
  }
  return v.length
}

async function playTurn(page, player, guessToEnd) {
  await page.getByRole('heading', { level: 1, name: `${player}'s turn` }).waitFor()
  await press(page.getByRole('button', { name: /ready/i }))
  if (guessToEnd) {
    const slider = page.getByRole('slider', { name: /your guess/i })
    await slider.focus()
    await page.keyboard.press('End')
  }
  await press(page.getByRole('button', { name: /submit/i }))
}

const browser = await chromium.launch()
let total = 0
async function openDuel(theme) {
  const ctx = await browser.newContext()
  // next-themes ignores prefers-color-scheme here (enableSystem={false}), so the
  // theme must be seeded through its storage key, not colorScheme.
  await ctx.addInitScript((t) => localStorage.setItem('theme', t), theme)
  const page = await ctx.newPage()
  await page.goto(BASE_URL, { waitUntil: 'networkidle' })
  const htmlClass = await page.evaluate(() => document.documentElement.className)
  if (!htmlClass.split(/\s+/).includes(theme)) throw new Error(`theme ${theme} not applied`)
  await page.getByRole('tab', { name: 'Duel' }).click()
  return { ctx, page }
}

// Tap mode first, so the tap-turn screen stays guarded.
for (const theme of THEMES) {
  const { ctx, page } = await openDuel(theme)
  await page.getByRole('button', { name: /tap the bpm/i }).click()
  await press(page.getByRole('button', { name: /start match/i }))
  total += await runAxe(page, `tap: privacy gate (${theme})`)
  await press(page.getByRole('button', { name: /ready/i }))
  await page.getByRole('button', { name: /^tap$/i }).waitFor()
  total += await runAxe(page, `tap turn (${theme})`)
  await ctx.close()
}

for (const theme of THEMES) {
  const { ctx, page } = await openDuel(theme)
  total += await runAxe(page, `setup (${theme})`)

  await page.getByRole('button', { name: /guess the bpm/i }).click()
  await press(page.getByRole('button', { name: /start match/i }))
  total += await runAxe(page, `privacy gate (${theme})`)

  await press(page.getByRole('button', { name: /ready/i }))
  total += await runAxe(page, `guess turn (${theme})`)
  await press(page.getByRole('button', { name: /submit/i }))
  await playTurn(page, 'P2', true)

  const resultHeading = page.getByRole('heading', { level: 1, name: /round result|match over/i })
  const matchOver = page.getByRole('heading', { level: 1, name: 'Match over' })
  await resultHeading.waitFor()
  let round = 1
  let resultSwept = false
  while (!(await matchOver.isVisible())) {
    if (!resultSwept) {
      total += await runAxe(page, `round result (${theme})`)
      resultSwept = true
    }
    if (round >= MAX_ROUNDS) throw new Error(`no victory after ${MAX_ROUNDS} rounds`)
    await press(page.getByRole('button', { name: /next round/i }))
    await playTurn(page, 'P1', false)
    await playTurn(page, 'P2', true)
    await resultHeading.waitFor()
    round += 1
  }
  if (!resultSwept) throw new Error('match ended in round 1; round result screen never shown')
  total += await runAxe(page, `match over after ${round} rounds (${theme})`)
  await ctx.close()
}
await browser.close()
console.log(`\nTOTAL VIOLATIONS: ${total}`)
process.exit(total === 0 ? 0 : 1)
