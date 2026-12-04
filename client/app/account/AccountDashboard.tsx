type AccountDashboardProps = { user: { name: string; email: string } };
export default function AccountDashboard({ user }: AccountDashboardProps) {
  return <main className="min-h-screen bg-slate-50 px-4 py-10"><section className="mx-auto grid max-w-md gap-4 rounded-2xl bg-white p-8 text-slate-900"><h1 className="text-2xl font-bold">Личный кабинет</h1><p className="break-words">Имя: {user.name}</p><p className="break-words">Почта: {user.email}</p></section></main>;
}
