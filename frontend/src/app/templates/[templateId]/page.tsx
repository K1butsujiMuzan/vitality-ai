import { Suspense } from 'react'
import { redirect } from 'next/navigation'

type Props = { params: Promise<{ templateId: string }> }

async function OpenTemplate({ params }: Props) {
  const { templateId } = await params
  return redirect('/?template=' + encodeURIComponent(templateId))
}

export default function Page({ params }: Props) {
  return (
    <Suspense fallback={<p>Загружаем шаблон…</p>}>
      <OpenTemplate params={params} />
    </Suspense>
  )
}
