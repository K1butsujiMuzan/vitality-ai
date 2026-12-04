import { Suspense } from 'react'
import RouteAccess from '@/components/providers/RouteAccess/RouteAccess'
import type { Metadata } from 'next'
import '../styles/styles.scss'
import { FONT_INIKA, FONT_INTER } from '@/shared/constants/fonts.config'
import MainThemeProvider from '@/components/providers/MainThemeProvider/MainThemeProvider'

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
          <Suspense fallback={null}>
            <RouteAccess />
          </Suspense>
          {children}
        </MainThemeProvider>
      </body>
    </html>
  )
}

export default RootLayout
