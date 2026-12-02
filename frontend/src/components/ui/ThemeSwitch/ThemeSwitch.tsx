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
import { useId } from 'react'

const ThemeSwitch = () => {
  const { theme, toggleTheme } = useThemeSwitch()
  const isMounted = useIsMounted()
  const id = useId()

  if (!isMounted) {
    return <span aria-hidden={'true'} className={styles.themeSwitchLoader} />
  }

  return (
    <label className={styles.themeSwitchLabel} htmlFor={id}>
      <input
        className={clsx(styles.themeSwitchInput, 'visually-hidden')}
        role={'switch'}
        aria-label={'Сменить тему'}
        type={'checkbox'}
        onChange={toggleTheme}
        checked={theme === THEMES.DARK}
        id={id}
      />
      <span className={styles.themeSwitchCircle}>
        <ThemeSwitchMoonIcon />
        <ThemeSwitchSunIcon />
      </span>
    </label>
  )
}

export default ThemeSwitch
