import { Suspense } from 'react'
import RouteAccess from '@/components/providers/RouteAccess/RouteAccess'
import SessionStatus from '@/components/ui/SessionStatus/SessionStatus'
import type { Metadata } from 'next'
import '../styles/styles.scss'
import { FONT_INIKA, FONT_INTER } from '@/shared/constants/fonts.config'
import MainThemeProvider from '@/components/providers/MainThemeProvider/MainThemeProvider'
import Footer from '@/components/layouts/Footer/Footer'

type Props = {
  children: Readonly<React.ReactNode>
}

export const metadata: Metadata = {
  title: 'Vitality Ai',
  description: 'Vitality Ai app',
}

const RootLayout = ({ children }: Props) => {
  return (
    <html
      lang="ru"
      className={`${FONT_INIKA.variable} ${FONT_INTER.variable}`}
      suppressHydrationWarning={true}
    >
      <body>
        <MainThemeProvider>
          <Suspense fallback={<SessionStatus />}>
            <RouteAccess>{children}</RouteAccess>
          </Suspense>
          <Footer />
        </MainThemeProvider>
      </body>
    </html>
  )
}

export default RootLayout
