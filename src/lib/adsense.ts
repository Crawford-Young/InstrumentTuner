// The AdSense publisher account for this site. Public by design: it is in
// public/ads.txt and in every ad request. The verification meta tag uses it
// whether or not ads are switched on, so Google can verify the site at any time.
export const ADSENSE_PUBLISHER_ID = 'ca-pub-4628379278051632'

const LOADER_URL = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js'

export function adsenseLoaderSrc(client: string): string {
  return `${LOADER_URL}?client=${client}`
}
