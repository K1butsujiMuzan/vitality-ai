import Dashboard from '@/components/widgets/Dashboard/Dashboard'
import { Suspense } from 'react'
import RequireSession from '@/components/providers/RequireSession/RequireSession'
import DashboardSkeleton from '@/components/widgets/Dashboard/DashboardSkeleton'

export default function MainPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <RequireSession>{(user) => <Dashboard user={user} />}</RequireSession>
    </Suspense>
  )
}
