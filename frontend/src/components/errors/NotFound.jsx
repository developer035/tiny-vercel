import React from 'react';
import ErrorPage from './ErrorPage';

export default function NotFound({ title, message, fullScreen = true }) {
  return <ErrorPage status={404} title={title} message={message} fullScreen={fullScreen} />;
}
