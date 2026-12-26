import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider'
import { RequireAuth } from './components/auth/RequireAuth'
import { AppLayout } from './layouts/AppLayout'
import { AuthPage } from './features/auth/AuthPage'
import { DashboardPage } from './features/dashboard/DashboardPage'
import { LiveMatchPage } from './features/live-match/LiveMatchPage'
import { PredictionsPage } from './features/predictions/PredictionsPage'
import { LeaderboardPage } from './features/leaderboard/LeaderboardPage'
import { FanChatPage } from './features/fan-chat/FanChatPage'
import { AskMatchPage } from './features/ask-match/AskMatchPage'
import { ProfilePage } from './features/profile/ProfilePage'
import { AdminPage } from './features/admin/AdminPage'
import { OpeningSplash } from './components/pwa/OpeningSplash'

export default function App() {
  return (
    <>
      <OpeningSplash />
      <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<AuthPage />} />
          <Route element={<AppLayout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/live" element={<LiveMatchPage />} />
            <Route path="/predictions" element={<PredictionsPage />} />
            <Route path="/leaderboard" element={<LeaderboardPage />} />
            <Route path="/chat" element={<FanChatPage />} />
            <Route path="/ask" element={<AskMatchPage />} />
            <Route
              path="/profile"
              element={
                <RequireAuth>
                  <ProfilePage />
                </RequireAuth>
              }
            />
            <Route
              path="/admin"
              element={
                <RequireAuth roles={['ADMIN']}>
                  <AdminPage />
                </RequireAuth>
              }
            />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
      </BrowserRouter>
    </>
  )
}
