import React, { useEffect, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import AnsiText from './AnsiText';
import {
  DEPLOYMENT_PHASES,
  formatPhaseDuration,
  parseLogTimestamp,
  stripAnsi,
} from '../../utils/deploymentPhases';

const BYTE_KEYS = new Set(['size', 'totalBytes']);

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function formatTime(ms) {
  const date = new Date(ms);
  const time = date.toLocaleTimeString('en-GB');
  return `${date.toLocaleDateString()} ${time}.${String(date.getMilliseconds()).padStart(3, '0')}`;
}

/** Turns a camelCase or snake_case key into a readable label. */
function humanizeKey(key) {
  const words = key.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function buildMetaRows(meta) {
  const { current, total, ...rest } = meta || {};
  const rows = [];
  if (current !== undefined && total !== undefined) {
    rows.push(['Progress', `${current} / ${total}`]);
  }
  for (const [key, value] of Object.entries(rest)) {
    if (value === null || value === '') continue;
    if (BYTE_KEYS.has(key) && typeof value === 'number') {
      rows.push([humanizeKey(key), formatBytes(value)]);
    } else {
      rows.push([humanizeKey(key), typeof value === 'object' ? JSON.stringify(value) : String(value)]);
    }
  }
  return rows;
}

function DetailSection({ title, rows }) {
  const visibleRows = rows.filter(([, value]) => value !== null && value !== undefined && value !== '');
  if (visibleRows.length === 0) return null;

  return (
    <section>
      <h4 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">{title}</h4>
      <dl className="divide-y divide-zinc-900 border-y border-zinc-900">
        {visibleRows.map(([label, value]) => (
          <div key={label} className="flex items-start justify-between gap-4 py-1">
            <dt className="shrink-0 text-zinc-500">{label}</dt>
            <dd className="min-w-0 break-all text-right text-zinc-200">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * Side panel describing the selected log line. Rendered beside the terminal, never over it.
 */
export default function LogDetailsPanel({ logEntry, firstTimestampMs, onClose }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [logEntry?.event_id]);

  const handleCopy = () => {
    navigator.clipboard.writeText(stripAnsi(logEntry.log));
    setCopied(true);
  };

  const renderDetails = () => {
    const { log, stage, level, category, severity, execution, attempt, seq, event_id, meta } = logEntry;
    const timeMs = parseLogTimestamp(logEntry.timestamp);
    const sinceStart =
      timeMs !== null && firstTimestampMs !== null ? timeMs - firstTimestampMs : null;
    const phaseTitle = DEPLOYMENT_PHASES.find((phase) => phase.key === stage)?.title || stage;

    return (
      <div className="space-y-4 p-4">
        <section>
          <div className="mb-1.5 flex items-center justify-between">
            <h4 className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Message</h4>
            <button
              type="button"
              onClick={handleCopy}
              className="rounded p-1 text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
              title="Copy message"
              aria-label="Copy message"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            </button>
          </div>
          <div className="rounded-md border border-zinc-800 bg-[#060608] p-2.5 leading-relaxed text-zinc-200">
            <AnsiText text={log} />
          </div>
        </section>

        <DetailSection
          title="Timing"
          rows={[
            ['Time', timeMs !== null ? formatTime(timeMs) : null],
            ['Since first line', sinceStart > 0 ? `+${formatPhaseDuration(sinceStart)}` : null],
          ]}
        />
        <DetailSection
          title="Context"
          rows={[
            ['Phase', phaseTitle],
            ['Level', level],
            ['Category', category],
            ['Severity', severity],
          ]}
        />
        <DetailSection title="Data" rows={buildMetaRows(meta)} />
        <DetailSection
          title="Source"
          rows={[
            ['Execution', execution],
            ['Attempt', Number.isInteger(attempt) ? attempt + 1 : null],
            ['Line number', Number.isInteger(seq) ? seq + 1 : null],
            ['Log ID', event_id],
          ]}
        />
      </div>
    );
  };

  return (
    // The inner box is absolutely positioned on large screens so its content scrolls
    // instead of stretching the row past the height of the terminal
    <aside
      aria-label="Log details"
      className="relative w-full shrink-0 font-mono text-xs lg:w-80 xl:w-96"
    >
      <div className="flex max-h-[480px] flex-col overflow-hidden rounded-xl border border-zinc-800 bg-[#09090b] shadow-2xl lg:absolute lg:inset-0 lg:max-h-none">
        <div className="flex shrink-0 items-center justify-between border-b border-zinc-800/80 bg-[#121215] px-4 py-2.5">
          <h3 className="font-semibold tracking-tight text-zinc-300">Log details</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
            title="Close details"
            aria-label="Close details"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {logEntry ? (
            renderDetails()
          ) : (
            <p className="px-4 py-10 text-center text-zinc-500">
              Select a log line to see its details
            </p>
          )}
        </div>
      </div>
    </aside>
  );
}
