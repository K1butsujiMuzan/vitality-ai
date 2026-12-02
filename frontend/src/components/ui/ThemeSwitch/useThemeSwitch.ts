import { useTheme } from 'next-themes'
import { useCallback } from 'react'
import { THEMES } from '@/shared/configs/themes.config'

export const useThemeSwitch = () => {
  const { resolvedTheme, setTheme } = useTheme()

  const toggleTheme = useCallback(() => {
    setTheme(resolvedTheme === THEMES.DARK ? THEMES.LIGHT : THEMES.DARK)
  }, [resolvedTheme, setTheme])

  return {
    theme: resolvedTheme,
    toggleTheme,
  }
}
