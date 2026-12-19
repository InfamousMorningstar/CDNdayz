import type { Metadata } from 'next'
import './globals.css'
import './v2.css'
import './worlds.css'
import { Navbar } from '@/components/layout/Navbar'
import { Footer } from '@/components/layout/Footer'
import { EasterEggs } from '@/components/layout/EasterEggs'
import { ThemeProvider } from '@/components/layout/ThemeProvider'
import { Analytics } from "@vercel/analytics/react"
import { DISCORD_INVITE_URL } from '@/lib/links'

// Each page sets its own `alternates.canonical`; a canonical here would be
// inherited by every route and fold them all into the homepage.
// Icons and the share image come from app/icon.png, app/apple-icon.png and
// app/opengraph-image.tsx.
export const metadata: Metadata = {
  title: {
    default: 'CDN DayZ | Community Servers',
    template: '%s | CDN DayZ',
  },
  description: 'Find a CDN DayZ server, check live player counts, and get ready to play.',
  metadataBase: new URL('https://www.cdndayz.com'),
  openGraph: {
    title: 'CDN - Premium DayZ PvE Network',
    description: 'Track every CDN server, required mods, wipe schedules, and live population intelligence from one place.',
    siteName: 'CDN DayZ',
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'CDN - Premium DayZ PvE Network',
    description: 'Track every CDN server, required mods, wipe schedules, and live population intelligence from one place.',
  },
}

const siteJsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': 'https://www.cdndayz.com/#org',
      name: 'CDN DayZ',
      url: 'https://www.cdndayz.com',
      logo: 'https://www.cdndayz.com/Logo/Logo.png',
      sameAs: [DISCORD_INVITE_URL],
    },
    {
      '@type': 'WebSite',
      '@id': 'https://www.cdndayz.com/#website',
      name: 'CDN DayZ',
      url: 'https://www.cdndayz.com',
      publisher: { '@id': 'https://www.cdndayz.com/#org' },
    },
  ],
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body
        className="min-h-screen font-sans antialiased selection:bg-red-500/20"
        suppressHydrationWarning
      >
        {/* Anti-flash: run before React hydrates */}
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var t=localStorage.getItem('cdn-theme');if(t==='light'){document.documentElement.classList.remove('dark');}else if(!t&&!window.matchMedia('(prefers-color-scheme: dark)').matches){document.documentElement.classList.remove('dark');}}catch(e){}})();` }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(siteJsonLd).replace(/</g, '\\u003c') }}
        />
        <ThemeProvider>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:bg-black focus:text-white focus:px-4 focus:py-2 focus:rounded focus:ring-2 focus:ring-red-500"
          >
            Skip to main content
          </a>
          <div className="relative flex min-h-screen flex-col">
            <Navbar />
            <main id="main-content" className="flex-1 relative z-10">
              {children}
            </main>
            <Footer />
            <EasterEggs />
          </div>
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  )
}
