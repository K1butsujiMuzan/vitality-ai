import { Suspense } from 'react'
import { GenerationResult } from '@/components/widgets/DocumentWorkflow/DocumentWorkflow'

async function Content({ params }: { params: Promise<{ id: string }> }) {
  return <GenerationResult id={(await params).id} />
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<p>Загружаем результат…</p>}>
      <Content params={params} />
    </Suspense>
  )
}
