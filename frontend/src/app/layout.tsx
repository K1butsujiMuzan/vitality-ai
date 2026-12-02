import type { Metadata } from 'next'
import '../styles/styles.scss'
import { FONT_INIKA, FONT_INTER } from '@/shared/constants/fonts.config'

export const metadata: Metadata = {
  title: 'Vitality Ai',
  description: 'Vitality Ai app',
}

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ru" className={`${FONT_INIKA.variable} ${FONT_INTER.variable}`}>
      <body>{children}</body>
    </html>
  )
}
