import { AdBanner } from '@/components/AdBanner'
import { AdSenseLoader } from '@/components/AdSenseLoader'
import { MIN_GUIDE_WORDS } from '@/lib/guide-content'

interface GuideAdSlotProps {
  readonly wordCount: number
}

// The only place ads mount: the loader and the unit render together, and only
// on a page that clears the content floor.
export function GuideAdSlot({ wordCount }: GuideAdSlotProps): React.ReactNode {
  if (wordCount < MIN_GUIDE_WORDS) return null
  return (
    <>
      <AdSenseLoader />
      <AdBanner />
    </>
  )
}
