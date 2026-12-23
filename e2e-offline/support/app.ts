const DEFAULT_PORT = 3095

/** The production server. Each test reaches it through a site of its own on one of the next ports. */
export const APP_PORT = Number(process.env.PORT ?? DEFAULT_PORT)
export const APP_URL = `http://localhost:${APP_PORT}`

/** What the build is told it is; as on Vercel, every file URL ends in `?dpl=` and this. */
export const DEPLOYMENT = 'dpl_first'

/** How many tests run at once, and so how many ports the sites need. */
export const MAX_SITES = 4

export function sitePort(parallelIndex: number): number {
  return APP_PORT + 1 + parallelIndex
}
