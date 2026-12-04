import { Suspense } from 'react'
import { redirect } from 'next/navigation'

type Props = { params: Promise<{ id: string }> }

async function OpenGeneration({ params }: Props) {
  const { id } = await params
  return redirect('/?generation=' + encodeURIComponent(id))
}

export default function Page({ params }: Props) {
  return (
    <Suspense fallback={<p>Загружаем результат…</p>}>
      <OpenGeneration params={params} />
    </Suspense>
  )
}
