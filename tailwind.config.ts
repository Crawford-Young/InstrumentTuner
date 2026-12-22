import { cyUIPreset } from '@crawfordyoung/ui/tailwind'
import type { Config } from 'tailwindcss'

// The library's own colours, so a new token never needs copying here. Only the colours:
// the full preset would also change this site's radii, borders and fonts.
const colors = cyUIPreset.theme?.extend?.colors
if (!colors) throw new Error('@crawfordyoung/ui/tailwind no longer exports its colours')

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{ts,tsx}', './node_modules/@crawfordyoung/ui/src/**/*.{ts,tsx}'],
  theme: {
    extend: { colors },
  },
  plugins: [],
}

export default config
