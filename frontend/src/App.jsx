import { AnimatePresence } from 'framer-motion';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ProtectedRoute } from './components/common/ProtectedRoute';
import { AppLayout } from './components/layout/AppLayout';
import { ALL_NAV_ITEMS } from './config/navigation';
import { AiInsightsPage } from './pages/AiInsightsPage';
import { AlertsMonitoringPage } from './pages/AlertsMonitoringPage';
import { AnalysisHistoryPage } from './pages/AnalysisHistoryPage';
import { AskReviewsPage } from './pages/AskReviewsPage';
import { AspectAnalysisPage } from './pages/AspectAnalysisPage';
import { AuthPreviewPage } from './pages/AuthPreviewPage';
import { BulkAnalysisPage } from './pages/BulkAnalysisPage';
import { CompetitorComparisonPage } from './pages/CompetitorComparisonPage';
import { LandingPage } from './pages/LandingPage';
import { ModelPerformancePage } from './pages/ModelPerformancePage';
import { ModulePlaceholder } from './pages/ModulePlaceholder';
import { OverviewPage } from './pages/OverviewPage';
import { ReportsPage } from './pages/ReportsPage';
import { SentimentAnalyzerPage } from './pages/SentimentAnalyzerPage';
import { SettingsPage } from './pages/SettingsPage';
import { TrendsAnalyticsPage } from './pages/TrendsAnalyticsPage';

export function App() {
  const location = useLocation();

  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname.startsWith('/app') ? 'app' : location.pathname}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<AuthPreviewPage mode="login" />} />
        <Route path="/register" element={<AuthPreviewPage mode="register" />} />

        <Route
          path="/app"
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="/app/overview" replace />} />
          {ALL_NAV_ITEMS.map((item) => {
            const subPath = item.path.replace('/app/', '');
            const element =
              item.id === 'overview' ? (
                <OverviewPage />
              ) : item.id === 'analyzer' ? (
                <SentimentAnalyzerPage />
              ) : item.id === 'bulk' ? (
                <BulkAnalysisPage />
              ) : item.id === 'aspects' ? (
                <AspectAnalysisPage />
              ) : item.id === 'insights' ? (
                <AiInsightsPage />
              ) : item.id === 'ask-reviews' ? (
                <AskReviewsPage />
              ) : item.id === 'competitors' ? (
                <CompetitorComparisonPage />
              ) : item.id === 'trends' ? (
                <TrendsAnalyticsPage />
              ) : item.id === 'alerts' ? (
                <AlertsMonitoringPage />
              ) : item.id === 'history' ? (
                <AnalysisHistoryPage />
              ) : item.id === 'reports' ? (
                <ReportsPage />
              ) : item.id === 'models' ? (
                <ModelPerformancePage />
              ) : item.id === 'settings' ? (
                <SettingsPage />
              ) : (
                <ModulePlaceholder
                  title={item.label}
                  description={item.description}
                  icon={item.icon}
                />
              );

            return <Route key={item.id} path={subPath} element={element} />;
          })}
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AnimatePresence>
  );
}

export default App;
