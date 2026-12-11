import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, RotateCw } from 'lucide-react';

export const HTTP_STATUS_META = {
  400: {
    title: 'Bad request',
    message: 'The request could not be processed.',
  },
  401: {
    title: 'Authentication required',
    message: 'Please log in to view this page.',
  },
  403: {
    title: 'Access denied',
    message: 'You do not have permission to view this resource.',
  },
  404: {
    title: 'Page not found',
    message: "This page doesn't exist.",
  },
  500: {
    title: 'Something went wrong',
    message: 'An unexpected error occurred.',
  },
  502: {
    title: 'Bad gateway',
    message: 'Unable to reach the upstream server.',
  },
  503: {
    title: 'Service unavailable',
    message: 'The service is temporarily unavailable.',
  },
  504: {
    title: 'Gateway timeout',
    message: 'The server took too long to respond.',
  },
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
  title,
  message,
  onRetry,
  fullScreen = true,
  useAnchorHome = false,
}) {
  const code = normalizeHttpStatus(status);
  const meta = HTTP_STATUS_META[code] || HTTP_STATUS_META[code >= 500 ? 500 : 400];
  const [imgStep, setImgStep] = useState(0);

  useEffect(() => {
    setImgStep(0);
  }, [code]);

  const resolvedTitle = title || meta.title;
  const resolvedMessage = message || meta.message;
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

        <div className="space-y-1.5">
          {imgStep < 2 && (
            <p className="font-mono text-xs uppercase tracking-widest text-zinc-500">
              HTTP {code}
            </p>
          )}
          <h2 className="text-xl font-semibold tracking-tight text-white">{resolvedTitle}</h2>
          <p className="text-xs leading-relaxed text-zinc-400">{resolvedMessage}</p>
        </div>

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
