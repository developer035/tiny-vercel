import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, RotateCw } from 'lucide-react';

export const DEFAULT_ERROR_MESSAGES = {
  400: 'The request could not be processed.',
  401: 'Please log in to view this page.',
  403: 'You do not have permission to view this resource.',
  404: "This page doesn't exist.",
  500: 'An unexpected error occurred.',
  502: 'Unable to reach the upstream server.',
  503: 'The service is temporarily unavailable.',
  504: 'The server took too long to respond.',
};

export function normalizeHttpStatus(status) {
  const num = Number(status);
  if (Number.isInteger(num) && num >= 400 && num <= 599) {
    return num;
  }
  return 500;
}

export function getHttpCatUrl(status, useExtension = false) {
  const code = normalizeHttpStatus(status);
  return useExtension ? `https://http.cat/${code}.jpg` : `https://http.cat/${code}`;
}

export default function ErrorPage({
  status = 500,
  message,
  onRetry,
  fullScreen = true,
  useAnchorHome = false,
}) {
  const code = normalizeHttpStatus(status);
  const defaultMessage =
    DEFAULT_ERROR_MESSAGES[code] || DEFAULT_ERROR_MESSAGES[code >= 500 ? 500 : 400];
  const [imgStep, setImgStep] = useState(0);

  useEffect(() => {
    setImgStep(0);
  }, [code]);

  const resolvedMessage = message || defaultMessage;
  const imgSrc = imgStep === 0 ? getHttpCatUrl(code, false) : getHttpCatUrl(code, true);

  return (
    <main
      className={`${
        fullScreen ? 'min-h-screen px-4 py-12' : 'min-h-[65vh] px-4 py-8'
      } bg-[#09090b] text-zinc-100 flex flex-col items-center justify-center text-center`}
    >
      <div className="w-full max-w-md space-y-6">
        {imgStep < 2 ? (
          <div className="overflow-hidden rounded-xl border border-zinc-800/90 bg-[#121214] shadow-2xl">
            <img
              src={imgSrc}
              alt={`HTTP ${code}`}
              onError={() => setImgStep((prev) => prev + 1)}
              className="w-full h-auto block object-cover"
            />
          </div>
        ) : (
          <h1 className="text-7xl font-bold tracking-tight text-white">{code}</h1>
        )}

        <h2 className="text-xl font-semibold tracking-tight text-white">
          {resolvedMessage}
        </h2>

        <div className="flex flex-wrap items-center justify-center gap-3">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-2.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>Try again</span>
            </button>
          )}

          {useAnchorHome ? (
            <a
              href="/"
              className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-xs font-semibold text-black hover:bg-zinc-200 transition-colors shadow-sm"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Return home</span>
            </a>
          ) : (
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-xs font-semibold text-black hover:bg-zinc-200 transition-colors shadow-sm"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Return home</span>
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
