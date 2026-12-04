import { Suspense } from 'react'
import Link from 'next/link'
import { TemplateForm } from '@/components/widgets/DocumentWorkflow/DocumentWorkflow'

async function Content({
  params,
}: {
  params: Promise<{ templateId: string }>
}) {
  const { templateId } = await params
  return <TemplateForm templateId={templateId} />
}

export default function Page({
  params,
}: {
  params: Promise<{ templateId: string }>
}) {
  return (
    <main>
      <Link href="/templates">Шаблоны</Link>
      <Suspense fallback={<p>Загружаем шаблон…</p>}>
        <Content params={params} />
      </Suspense>
    </main>
  )
}
