import Script from 'next/script'

import { adsenseLoaderSrc } from '@/lib/adsense'

// The AdSense loader. Mounted only through GuideAdSlot, so it never reaches a
// page under the content floor: the homepage and the /guides hub get no ad
// script at all (with Auto ads on, the loader alone can place ads).
export function AdSenseLoader(): React.ReactNode {
  const client = process.env.NEXT_PUBLIC_ADSENSE_CLIENT
  if (!client) return null
  return <Script src={adsenseLoaderSrc(client)} strategy="lazyOnload" crossOrigin="anonymous" />
}
