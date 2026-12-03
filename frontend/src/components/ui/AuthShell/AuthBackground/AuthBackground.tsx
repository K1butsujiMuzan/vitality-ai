'use client'

import { useAuthBackground } from './useAuthBackground'
import styles from './AuthBackground.module.scss'

const AuthBackground = () => {
  const canvasRef = useAuthBackground()

  return (
    <canvas ref={canvasRef} className={styles.background} aria-hidden="true" />
  )
}

export default AuthBackground
