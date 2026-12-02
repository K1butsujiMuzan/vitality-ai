'use client'

import { ThemeProvider } from 'next-themes'
import { THEMES } from '@/shared/configs/themes.config'
import { LOCAL_STORAGE_KEYS } from '@/shared/configs/local-storage-keys.config'

type Props = {
  children: Readonly<React.ReactNode>
}

const MainThemeProvider = ({ children }: Props) => {
  return (
    <ThemeProvider
      attribute={'class'}
      defaultTheme={THEMES.SYSTEM}
      themes={[THEMES.DARK, THEMES.LIGHT]}
      enableSystem={true}
      storageKey={LOCAL_STORAGE_KEYS.THEME}
      disableTransitionOnChange={true}
      enableColorScheme={true}
    >
      {children}
    </ThemeProvider>
  )
}

export default MainThemeProvider
