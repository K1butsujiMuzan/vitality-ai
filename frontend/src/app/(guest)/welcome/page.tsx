import type { Metadata } from 'next'
import Welcome from '@/components/widgets/Welcome/Welcome'

export const metadata: Metadata = {
  title: 'Vitality AI — документы в одном ИИ-чате',
  description:
    'Поиск по документам, сравнение версий и проверка регламентов в одном рабочем пространстве.',
}
export default function WelcomePage() {
  return <Welcome />
}
