import React from 'react';

/**
 * Renders the Tiny Vercel brand mark image inside a consistent dark icon frame.
 */
export default function BrandLogo({ className = 'h-7 w-7', rounded = 'rounded-md' }) {
  return (
    <span
      className={`relative inline-flex items-center justify-center overflow-hidden bg-[#010103] border border-zinc-800/80 shrink-0 ${rounded} ${className}`}
    >
      <img
        src="/logo.png"
        alt="Tiny Vercel"
        className="h-full w-full object-contain scale-[1.3] select-none"
        draggable={false}
      />
    </span>
  );
}
