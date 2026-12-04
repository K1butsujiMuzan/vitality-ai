import AppIcon, { type AppIconName } from '@/components/ui/AppIcon/AppIcon'
import styles from './HeroScene.module.scss'

const symbols: AppIconName[] = [
  'document',
  'layers',
  'search',
  'shield',
  'compare',
  'sparkle',
  'folder',
  'history',
  'tasks',
  'database',
  'chat',
  'attach',
]

export default function HeroScene() {
  return (
    <div className={styles.scene} aria-hidden="true">
      <div className={styles.halo} />
      <div className={styles.pattern} />
      <div className={styles.orbit} />
      <div className={styles.tiles}>
        {symbols.map((name) => (
          <span key={name} className={styles.tile}>
            <AppIcon name={name} />
          </span>
        ))}
      </div>
    </div>
  )
}
