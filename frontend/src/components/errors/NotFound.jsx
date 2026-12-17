import React from 'react';
import ErrorPage from './ErrorPage';

export default function NotFound({ message, fullScreen = true }) {
  return <ErrorPage status={404} message={message} fullScreen={fullScreen} />;
}
