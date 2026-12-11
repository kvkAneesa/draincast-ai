import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { AppLayout } from '../components/layout/AppLayout';
import { LoginPage } from '../pages/LoginPage';
import { DashboardPage } from '../pages/DashboardPage';
import { DigitalTwinPage } from '../pages/DigitalTwinPage';
import { DrainIntelligencePage } from '../pages/DrainIntelligencePage';
import { ImageInspectionPage } from '../pages/ImageInspectionPage';
import { AnalyticsPage } from '../pages/AnalyticsPage';
import { CitizenReportingPage } from '../pages/CitizenReportingPage';
import { OfficerWorkspacePage } from '../pages/OfficerWorkspacePage';
import { AIAssistantPage } from '../pages/AIAssistantPage';
import { AlertsPage } from '../pages/AlertsPage';
import { SecurityPage } from '../pages/SecurityPage';
import { SettingsPage } from '../pages/SettingsPage';
import { LoadingState } from '../components/common/StateBlocks';
import { UserRole } from '../types';

function ProtectedRoute({
  children,
  roles,
}: {
  children: React.ReactNode;
  roles?: UserRole[];
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F7FB] p-6">
        <LoadingState message="Verifying authentication session..." />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
}

export function AppRoutes() {
  const { user } = useAuth();

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />

        {/* Publicly accessible Citizen Reporting if unauthenticated, or inside AppLayout if signed in */}
        {!user && (
          <Route
            path="/citizen-reporting"
            element={
              <div className="min-h-screen bg-[#F4F7FB] p-4 sm:p-8 max-w-6xl mx-auto">
                <CitizenReportingPage />
              </div>
            }
          />
        )}

        <Route
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/digital-twin" element={<DigitalTwinPage />} />
          <Route path="/drain-intelligence" element={<DrainIntelligencePage />} />
          <Route path="/image-inspection" element={<ImageInspectionPage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/citizen-reporting" element={<CitizenReportingPage />} />
          <Route
            path="/officer-workspace"
            element={
              <ProtectedRoute roles={['SUPER_ADMIN', 'MUNICIPAL_ADMIN', 'FIELD_OFFICER', 'TECHNICAL_OPERATOR']}>
                <OfficerWorkspacePage />
              </ProtectedRoute>
            }
          />
          <Route path="/ai-assistant" element={<AIAssistantPage />} />
          <Route path="/alerts" element={<AlertsPage />} />
          <Route
            path="/security"
            element={
              <ProtectedRoute roles={['SUPER_ADMIN', 'MUNICIPAL_ADMIN', 'TECHNICAL_OPERATOR']}>
                <SecurityPage />
              </ProtectedRoute>
            }
          />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>

        <Route path="/" element={<Navigate to={user ? '/dashboard' : '/login'} replace />} />
        <Route path="*" element={<Navigate to={user ? '/dashboard' : '/login'} replace />} />
      </Routes>
    </BrowserRouter>
  );
}
