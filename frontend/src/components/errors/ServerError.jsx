import React from 'react';
import ErrorPage from './ErrorPage';

export default function ServerError({
  status = 500,
  title,
  message,
  onRetry,
  fullScreen = true,
  useAnchorHome = false,
}) {
  return (
    <ErrorPage
      status={status}
      title={title}
      message={message}
      onRetry={onRetry}
      fullScreen={fullScreen}
      useAnchorHome={useAnchorHome}
    />
  );
}
