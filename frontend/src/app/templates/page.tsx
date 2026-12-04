import Link from 'next/link'
import { TemplateCatalog } from '@/components/widgets/DocumentWorkflow/DocumentWorkflow'

export default function Page() {
  return (
    <main>
      <Link href="/">Рабочее пространство</Link>
      <h1>Шаблоны</h1>
      <TemplateCatalog />
    </main>
  )
}
