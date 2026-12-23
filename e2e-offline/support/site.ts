import { createServer, request as forward } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'

import { test as base } from '@playwright/test'

import { APP_URL, sitePort } from './app'

// The tests bring their own switch, so that they still pass on the day it is used.
const SWITCHED_ON = 'const ENABLED = true'
const SWITCHED_OFF = 'const ENABLED = false'

type Answer = (response: ServerResponse) => void
type Edit = (text: string) => string

/**
 * The production server as one test sees it: it can go away, and it can serve something other
 * than the build. That works the same in every browser, and for requests the worker makes.
 */
export interface Site {
  readonly times: string[]
  readonly note: (text: string) => void
  readonly url: string
  /** Every path asked for, with its query. */
  readonly asked: readonly string[]
  /** Those asked for while the site was unreachable. */
  readonly missed: readonly string[]
  /** Every connection is dropped from here on. */
  readonly disconnect: () => void
  /** Serves the build's own file with changes, as a new deploy would. */
  readonly deploy: (path: string, edit: Edit) => Promise<void>
  /** Answers a path, whatever its query, instead of what is deployed. */
  readonly answer: (path: string, answer: Answer) => void
  readonly stopAnswering: (path: string) => void
}

interface RunningSite {
  readonly site: Site
  readonly close: () => Promise<void>
}

function toApp(request: IncomingMessage, response: ServerResponse): void {
  const upstream = forward(
    `${APP_URL}${request.url}`,
    { method: request.method, headers: request.headers },
    (answer) => {
      const headers = { ...answer.headers }
      // Without this the browser's own HTTP cache could stand in for a file the worker lost.
      if (request.url?.startsWith('/_next/static/')) headers['cache-control'] = 'no-store'
      response.writeHead(answer.statusCode ?? 0, headers)
      answer.pipe(response)
    },
  )
  upstream.on('error', () => response.destroy())
  request.pipe(upstream)
}

async function openSite(port: number): Promise<RunningSite> {
  const deployed = new Map<string, Answer>()
  const answers = new Map<string, Answer>()
  const asked: string[] = []
  const missed: string[] = []
  const opened = Date.now()
  const times: string[] = []
  let connected = true

  const server = createServer((request, response) => {
    const path = request.url ?? ''
    asked.push(path)
    if (!path.startsWith('/_next/')) times.push(`${Date.now() - opened}:${path}`)
    if (!connected) {
      missed.push(path)
      request.socket.destroy()
      return
    }
    const [name] = path.split('?')
    const answer = answers.get(name) ?? deployed.get(name)
    if (answer) answer(response)
    else toApp(request, response)
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, resolve)
  })

  const site: Site = {
    times,
    note: (text) => times.push(`${Date.now() - opened}:${text}`),
    url: `http://localhost:${port}`,
    asked,
    missed,
    disconnect: () => {
      connected = false
    },
    deploy: async (path, edit) => {
      const built = await fetch(`${APP_URL}${path}`)
      const edited = edit((await built.text()).replace(SWITCHED_OFF, SWITCHED_ON))
      const headers = {
        'content-type': built.headers.get('content-type') ?? '',
        'cache-control': built.headers.get('cache-control') ?? '',
      }
      deployed.set(path, (response) => response.writeHead(200, headers).end(edited))
    },
    answer: (path, answer) => {
      answers.set(path, answer)
    },
    stopAnswering: (path) => {
      answers.delete(path)
    },
  }
  const close = (): Promise<void> =>
    new Promise((resolve) => {
      server.close(() => resolve())
      server.closeAllConnections()
    })
  return { site, close }
}

export const test = base.extend<{ readonly site: Site }>({
  site: async ({}, provide, testInfo) => {
    const { site, close } = await openSite(sitePort(testInfo.parallelIndex))
    await site.deploy('/sw.js', (source) => source)
    await provide(site)
    if (testInfo.status !== testInfo.expectedStatus) console.log(`PROBE ${testInfo.repeatEachIndex} ${testInfo.title} | ${site.times.join(' ')}`)
    await close()
  },
})
