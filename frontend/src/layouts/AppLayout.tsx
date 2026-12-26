import { Outlet } from 'react-router-dom'
import { MainNav } from '../components/layout/MainNav'
import { AppBackground } from '../components/common/AppBackground'
import { InstallPrompt } from '../components/pwa/InstallPrompt'

export function AppLayout() {
  return (
    <div className="relative flex min-h-screen flex-col text-on-background">
      <AppBackground />
      <MainNav />
      {/* PageContainer supplies the mobile bottom-nav clearance (pb-24). */}
      <main className="flex flex-1 flex-col">
        <Outlet />
      </main>
      <InstallPrompt />
    </div>
  )
}
