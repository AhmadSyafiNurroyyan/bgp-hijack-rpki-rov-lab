import { lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { DashboardProvider } from './app/DashboardContext'
import { AppShell } from './components/layout/AppShell'

const ExperimentsPage = lazy(() => import('./features/experiments/ExperimentsPage').then((module) => ({ default: module.ExperimentsPage })))
const ImplementationGuidePage = lazy(() => import('./features/implementation-guide/ImplementationGuidePage').then((module) => ({ default: module.ImplementationGuidePage })))
const LabControlPage = lazy(() => import('./features/lab-control/LabControlPage').then((module) => ({ default: module.LabControlPage })))
const OverviewPage = lazy(() => import('./features/overview/OverviewPage').then((module) => ({ default: module.OverviewPage })))
const TopologyPage = lazy(() => import('./features/topology/TopologyPage').then((module) => ({ default: module.TopologyPage })))

export default function App() {
  return (
    <BrowserRouter>
      <DashboardProvider>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<OverviewPage />} />
            <Route path="lab-control" element={<LabControlPage />} />
            <Route path="topology" element={<TopologyPage />} />
            <Route path="experiments" element={<ExperimentsPage />} />
            <Route path="implementation-guide" element={<ImplementationGuidePage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </DashboardProvider>
    </BrowserRouter>
  )
}
