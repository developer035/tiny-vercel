import React from 'react';
import ErrorPage from './ErrorPage';

export default function ServerError({
  status = 500,
  message,
  onRetry,
  fullScreen = true,
  useAnchorHome = false,
}) {
  return (
    <ErrorPage
      status={status}
      message={message}
      onRetry={onRetry}
      fullScreen={fullScreen}
      useAnchorHome={useAnchorHome}
    />
  );
}
