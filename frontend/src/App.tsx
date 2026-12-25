import { lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { DashboardProvider } from './app/DashboardContext'
import { AppShell } from './components/layout/AppShell'
import { WelcomePage } from './features/welcome/WelcomePage'

const ImplementationGuidePage = lazy(() => import('./features/implementation-guide/ImplementationGuidePage').then((module) => ({ default: module.ImplementationGuidePage })))
const LabControlPage = lazy(() => import('./features/lab-control/LabControlPage').then((module) => ({ default: module.LabControlPage })))
const OverviewPage = lazy(() => import('./features/overview/OverviewPage').then((module) => ({ default: module.OverviewPage })))
const LabExperimentsPage = lazy(() => import('./features/topology/TopologyPage').then((module) => ({ default: module.LabExperimentsPage })))

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<WelcomePage />} />
        <Route
          path="/app"
          element={(
            <DashboardProvider>
              <AppShell />
            </DashboardProvider>
          )}
        >
          <Route index element={<Navigate to="overview" replace />} />
          <Route path="overview" element={<OverviewPage />} />
          <Route path="lab-control" element={<LabControlPage />} />
          <Route path="lab-experiments" element={<LabExperimentsPage />} />
          <Route path="implementation-guide" element={<ImplementationGuidePage />} />
        </Route>
        <Route path="/topology" element={<Navigate to="/app/lab-experiments" replace />} />
        <Route path="/experiments" element={<Navigate to="/app/lab-experiments" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
