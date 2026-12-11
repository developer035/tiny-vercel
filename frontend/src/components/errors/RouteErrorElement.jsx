import React from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router-dom';
import NotFound from './NotFound';
import ServerError from './ServerError';

export default function RouteErrorElement() {
  const error = useRouteError();

  if (isRouteErrorResponse(error)) {
    if (error.status === 404) {
      return <NotFound message={error.data?.message || undefined} />;
    }
    return (
      <ServerError
        status={error.status}
        message={error.data?.message || error.statusText || undefined}
      />
    );
  }

  const status = error?.status || 500;
  const message = error instanceof Error ? error.message : undefined;
  if (status === 404) {
    return <NotFound message={message} />;
  }

  return <ServerError status={status} message={message} />;
}
