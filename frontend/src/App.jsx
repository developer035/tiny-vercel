import React from 'react';
import { createBrowserRouter, Outlet } from 'react-router-dom';
import AuthProvider from './auth/AuthProvider';
import Layout from './components/Layout';
import ProtectedRoute from './auth/ProtectedRoute';
import AuthPage from './pages/AuthPage';
import Home from './pages/Home';
import DeploymentWizard from './features/deployment-wizard/DeploymentWizard';
import Project from './pages/Project';
import Deployment from './pages/Deployment';
import ProfileSettingsPage from './pages/ProfileSettingsPage';
import PrivacyPolicyPage from './pages/PrivacyPolicyPage';
import TermsOfServicePage from './pages/TermsOfServicePage';

export const router = createBrowserRouter([
  {
    element: (
      <AuthProvider>
        <Outlet />
      </AuthProvider>
    ),
    children: [
      {
        path: '/new',
        element: (
          <ProtectedRoute>
            <DeploymentWizard />
          </ProtectedRoute>
        ),
      },
      {
        element: <Layout />,
        children: [
          { path: '/sign-in/*', element: <AuthPage mode="sign-in" /> },
          { path: '/sign-up/*', element: <AuthPage mode="sign-up" /> },
          { path: '/privacy', element: <PrivacyPolicyPage /> },
          { path: '/terms', element: <TermsOfServicePage /> },
          {
            path: '/',
            element: (
              <ProtectedRoute>
                <Home />
              </ProtectedRoute>
            ),
          },
          {
            path: '/project/:id',
            element: (
              <ProtectedRoute>
                <Project />
              </ProtectedRoute>
            ),
          },
          {
            path: '/deployment/:deploymentId',
            element: (
              <ProtectedRoute>
                <Deployment />
              </ProtectedRoute>
            ),
          },
          {
            path: '/settings',
            element: (
              <ProtectedRoute>
                <ProfileSettingsPage />
              </ProtectedRoute>
            ),
          },
        ],
      },
    ],
  },
]);

export default function App() {
  return null;
}
