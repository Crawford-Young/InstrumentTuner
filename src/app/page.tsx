import { TunerApp } from '@/app/_components/TunerApp'
import { HomeIntro } from '@/components/HomeIntro'
import { OfflineSupport } from '@/components/OfflineSupport'

// Server component: the intro renders on the server and is passed into the
// client-side tool, so its guide registry (and zod) stays out of the browser bundle.
export default function Home(): React.ReactNode {
  return (
    <>
      <TunerApp>
        <HomeIntro />
      </TunerApp>
      <OfflineSupport />
    </>
  )
}
