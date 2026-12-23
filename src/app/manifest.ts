import type { MetadataRoute } from 'next'

// The dark theme's --background, the site's default theme.
const THEME_COLOR = '#09090b'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Cy's Music",
    short_name: "Cy's Music",
    description: 'Real-time chromatic instrument tuner',
    start_url: '/',
    display: 'standalone',
    background_color: THEME_COLOR,
    theme_color: THEME_COLOR,
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
