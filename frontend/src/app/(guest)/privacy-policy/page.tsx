import type { Metadata } from 'next'
import PrivacyPolicy from '@/components/widgets/PrivacyPolicy/PrivacyPolicy'

export const metadata: Metadata = {
  title: 'Политика обработки персональных данных — Vitality',
  description:
    'Информация о данных, целях их обработки и управлении конфиденциальностью в Vitality.',
}

export default function PrivacyPolicyPage() {
  return <PrivacyPolicy />
}
