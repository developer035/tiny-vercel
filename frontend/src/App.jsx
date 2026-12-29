import React, { useEffect } from 'react';
import { createBrowserRouter, Outlet, ScrollRestoration, useLocation } from 'react-router-dom';
import AuthProvider from './auth/AuthProvider';
import Layout from './components/Layout';
import ProtectedRoute from './auth/ProtectedRoute';
import NotFound from './components/errors/NotFound';
import RouteErrorElement from './components/errors/RouteErrorElement';
import Landing from './features/landing/Landing';
import AuthPage from './pages/AuthPage';
import Home from './pages/Home';
import DeploymentWizard from './features/deployment-wizard/DeploymentWizard';
import Project from './pages/Project';
import Deployment from './pages/Deployment';
import ProfileSettingsPage from './pages/ProfileSettingsPage';
import PrivacyPolicyPage from './pages/PrivacyPolicyPage';
import TermsOfServicePage from './pages/TermsOfServicePage';

const APP_TITLE = 'Tiny Vercel';

function RootShell() {
  const location = useLocation();

  useEffect(() => {
    document.title = APP_TITLE;
  }, [location.pathname, location.search, location.hash]);

  return (
    <AuthProvider>
      <Outlet />
      <ScrollRestoration />
    </AuthProvider>
  );
}

export const router = createBrowserRouter([
  {
    element: <RootShell />,
    errorElement: <RouteErrorElement />,
    children: [
      { path: '/', element: <Landing /> },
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
        errorElement: <RouteErrorElement />,
        children: [
          { path: '/sign-in/*', element: <AuthPage mode="sign-in" /> },
          { path: '/sign-up/*', element: <AuthPage mode="sign-up" /> },
          { path: '/privacy', element: <PrivacyPolicyPage /> },
          { path: '/terms', element: <TermsOfServicePage /> },
          {
            path: '/dashboard',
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
      {
        path: '*',
        element: <NotFound />,
      },
    ],
  },
]);

export default function App() {
  return null;
}
