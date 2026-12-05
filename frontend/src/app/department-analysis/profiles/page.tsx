import { Suspense } from 'react'
import RequireSession from '@/components/providers/RequireSession/RequireSession'
import DepartmentProfiles from '@/components/widgets/DepartmentAnalysis/DepartmentProfiles'
import Dashboard from '@/components/widgets/Dashboard/Dashboard'
import DashboardSkeleton from '@/components/widgets/Dashboard/DashboardSkeleton'

export default function DepartmentProfilesPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <RequireSession>
        {(user) => (
          <Dashboard user={user} activeSection="department-analysis">
            <DepartmentProfiles />
          </Dashboard>
        )}
      </RequireSession>
    </Suspense>
  )
}
