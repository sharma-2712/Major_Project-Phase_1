import { Navigate, Route, Routes } from 'react-router-dom'
import AppLayout from './components/AppLayout.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import MonitoringPage from './pages/MonitoringPage.jsx'
import AnomalyPage from './pages/AnomalyPage.jsx'
import SignalAnalysisPage from './pages/SignalAnalysisPage.jsx'
import ReportsPage from './pages/ReportsPage.jsx'
import ModelPage from './pages/ModelPage.jsx'
import SettingsPage from './pages/SettingsPage.jsx'

export default function App() {
  return <AppLayout><Routes>
    <Route path="/" element={<DashboardPage />} />
    <Route path="/monitoring" element={<MonitoringPage />} />
    <Route path="/anomalies" element={<AnomalyPage />} />
    <Route path="/signals" element={<SignalAnalysisPage />} />
    <Route path="/reports" element={<ReportsPage />} />
    <Route path="/model" element={<ModelPage />} />
    <Route path="/settings" element={<SettingsPage />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></AppLayout>
}
