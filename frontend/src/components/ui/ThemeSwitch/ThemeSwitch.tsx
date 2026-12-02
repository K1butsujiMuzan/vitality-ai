'use client'

import { useThemeSwitch } from '@/components/ui/ThemeSwitch/useThemeSwitch'
import { THEMES } from '@/shared/configs/themes.config'
import {
  ThemeSwitchMoonIcon,
  ThemeSwitchSunIcon,
} from '@/components/ui/ThemeSwitch/ThemeSwitchIcons'
import { useIsMounted } from '@/hooks/useIsMounted'
import clsx from 'clsx'
import styles from './ThemeSwitch.module.scss'

const ThemeSwitch = () => {
  const { theme, toggleTheme } = useThemeSwitch()
  const isMounted = useIsMounted()

  if (!isMounted) {
    return <span aria-hidden={'true'} className={styles.themeSwitchLoader} />
  }

  return (
    <label className={styles.themeSwitchLabel}>
      <input
        className={clsx(styles.themeSwitchInput, 'visually-hidden')}
        role={'switch'}
        aria-label={'Сменить тему'}
        type={'checkbox'}
        onChange={toggleTheme}
        checked={theme === THEMES.DARK}
      />
      <span className={styles.themeSwitchCircle}>
        <ThemeSwitchMoonIcon />
        <ThemeSwitchSunIcon />
      </span>
    </label>
  )
}

export default ThemeSwitch
