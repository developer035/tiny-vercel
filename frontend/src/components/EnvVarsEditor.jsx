import React, { useState, useMemo } from 'react';
import {
  Plus,
  Trash2,
  Eye,
  EyeOff,
  Lock,
  Search,
  Check,
  RotateCcw,
  Shield,
  SlidersHorizontal,
} from 'lucide-react';

const SCOPE_OPTIONS = [
  { id: 'PRODUCTION', label: 'Production' },
  { id: 'PREVIEW', label: 'Preview' },
  { id: 'DEPLOYMENT', label: 'Deployment' },
];

export default function EnvVarsEditor({
  envs = [],
  onChange,
  readOnly = false,
  badge = '',
  environmentType = null,
  onEnvironmentChange = null,
  countsByScope = null,
  searchQuery = null,
  onSearchChange = null,
  onApply = null,
  applying = false,
  isDirty = false,
  applyLabel = 'Apply Changes',
}) {
  const [showValues, setShowValues] = useState({});
  const [internalSearch, setInternalSearch] = useState('');

  const activeSearch = searchQuery !== null ? searchQuery : internalSearch;
  const setSearch = onSearchChange || setInternalSearch;

  const filteredEntries = useMemo(() => {
    const q = activeSearch.trim().toLowerCase();
    return envs
      .map((env, originalIndex) => ({ env, originalIndex }))
      .filter(({ env }) => !q || String(env.key || '').toLowerCase().includes(q));
  }, [envs, activeSearch]);

  const toggleShowValue = (index) => {
    setShowValues((prev) => ({
      ...prev,
      [index]: !prev[index],
    }));
  };

  const handleAdd = () => {
    if (readOnly) return;
    onChange([...envs, { key: '', kind: 'CONFIG', value: '', keepExisting: false, persisted: false }]);
  };

  const handleRemove = (originalIndex) => {
    if (readOnly) return;
    onChange(envs.filter((_, i) => i !== originalIndex));
  };

  const handleKeyChange = (originalIndex, rawVal) => {
    if (readOnly) return;
    const sanitized = rawVal.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
    const next = [...envs];
    next[originalIndex] = { ...next[originalIndex], key: sanitized };
    onChange(next);
  };

  const handleValueChange = (originalIndex, val) => {
    if (readOnly) return;
    const next = [...envs];
    next[originalIndex] = {
      ...next[originalIndex],
      value: val,
      keepExisting: false,
    };
    onChange(next);
  };

  const handleKindChange = (originalIndex, nextKind) => {
    if (readOnly) return;
    const current = envs[originalIndex];
    if (!current || current.kind === nextKind) return;

    const next = [...envs];
    if (nextKind === 'SECURE') {
      // Mask immediately and hide any previous plaintext eye toggle
      setShowValues((prev) => ({ ...prev, [originalIndex]: false }));
      next[originalIndex] = {
        ...current,
        kind: 'SECURE',
        value: current.persisted && current.keepExisting ? null : current.value || '',
        keepExisting: Boolean(current.persisted && current.keepExisting),
      };
    } else {
      // Switching a locked SECURE key to CONFIG requires typing a fresh value (never exposes prior secret)
      next[originalIndex] = {
        ...current,
        kind: 'CONFIG',
        value: current.persisted && current.keepExisting ? '' : current.value || '',
        keepExisting: false,
      };
    }
    onChange(next);
  };

  const handleStartOverwrite = (originalIndex) => {
    if (readOnly) return;
    const next = [...envs];
    next[originalIndex] = {
      ...next[originalIndex],
      keepExisting: false,
      value: '',
    };
    onChange(next);
  };

  const handleCancelOverwrite = (originalIndex) => {
    if (readOnly) return;
    const next = [...envs];
    next[originalIndex] = {
      ...next[originalIndex],
      keepExisting: true,
      value: null,
    };
    onChange(next);
  };

  return (
    <div className="space-y-4">
      {/* Top Environment Scope Switcher & Summary */}
      {environmentType && onEnvironmentChange && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-zinc-800 bg-[#0d0d10] p-1">
            {SCOPE_OPTIONS.map((scope) => {
              const active = environmentType === scope.id;
              const count = countsByScope?.[scope.id] ?? 0;
              return (
                <button
                  key={scope.id}
                  type="button"
                  onClick={() => onEnvironmentChange(scope.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-zinc-800 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span>{scope.label}</span>
                  {count > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-mono ${
                        active ? 'bg-zinc-700 text-zinc-100' : 'bg-zinc-900 text-zinc-500'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {badge && (
            <span className="text-[11px] font-mono text-zinc-500">{badge}</span>
          )}
        </div>
      )}

      {/* Search + Add + Whole-Document Apply Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="relative flex-1">
          <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={activeSearch}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search variables by key..."
            className="w-full rounded-lg border border-zinc-800 bg-[#101013] pl-9 pr-3 py-2 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-600 transition-colors"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!readOnly && (
            <button
              type="button"
              onClick={handleAdd}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Variable</span>
            </button>
          )}

          {onApply && !readOnly && (
            <button
              type="button"
              onClick={onApply}
              disabled={applying || !isDirty}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{applying ? 'Applying...' : applyLabel}</span>
            </button>
          )}
        </div>
      </div>

      {/* Variables List */}
      {envs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-800/90 p-8 text-center text-xs text-zinc-500">
          No variables configured in this scope yet. Click &ldquo;Add Variable&rdquo; to add CONFIG or SECURE entries.
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-800/90 p-6 text-center text-xs text-zinc-500">
          No variables match &ldquo;{activeSearch.trim()}&rdquo; ({envs.length} hidden in document).
        </div>
      ) : (
        <div className="space-y-2">
          {filteredEntries.map(({ env, originalIndex }) => {
            const isSecure = env.kind === 'SECURE';
            const isLockedSavedSecret = Boolean(env.persisted && isSecure && env.keepExisting);
            const isUpdatingLockedSecret = Boolean(env.persisted && isSecure && !env.keepExisting);
            const isVisibleConfig = !isSecure && Boolean(showValues[originalIndex]);

            return (
              <div
                key={originalIndex}
                className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-lg border border-zinc-800 bg-[#101014] p-2.5 text-xs font-mono"
              >
                {/* Key Input */}
                <input
                  type="text"
                  placeholder="KEY_NAME"
                  value={env.key || ''}
                  disabled={readOnly}
                  onChange={(e) => handleKeyChange(originalIndex, e.target.value)}
                  className="sm:w-52 rounded-md bg-zinc-950 px-2.5 py-1.5 text-zinc-100 placeholder-zinc-600 border border-zinc-800 focus:outline-none focus:border-zinc-600 transition-colors"
                />

                {/* SECURE vs CONFIG Toggle */}
                <div className="inline-flex rounded-md border border-zinc-800 bg-zinc-950 p-0.5 shrink-0 self-start sm:self-center">
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() => handleKindChange(originalIndex, 'CONFIG')}
                    title="CONFIG: value remains viewable via eye toggle"
                    className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-sans font-medium transition-colors ${
                      !isSecure
                        ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                        : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    <SlidersHorizontal className="h-2.5 w-2.5" />
                    <span>CONFIG</span>
                  </button>
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() => handleKindChange(originalIndex, 'SECURE')}
                    title="SECURE: encrypted and hidden forever after saving (no eye reveal)"
                    className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-sans font-medium transition-colors ${
                      isSecure
                        ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                        : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    <Shield className="h-2.5 w-2.5" />
                    <span>SECURE</span>
                  </button>
                </div>

                {/* Value Field: Locked SECURE vs Input SECURE (no eye) vs CONFIG (with eye toggle) */}
                <div className="relative flex-1 flex items-center gap-2">
                  {isLockedSavedSecret ? (
                    <div className="w-full flex items-center justify-between rounded-md border border-dashed border-zinc-800 bg-zinc-950/70 px-2.5 py-1.5 text-zinc-500">
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <Lock className="h-3 w-3 text-amber-400 shrink-0" />
                        <span>••••••••••••••••••••</span>
                        <span className="font-sans text-[10px] text-amber-300/80">(Locked secret)</span>
                      </span>

                      {!readOnly && (
                        <button
                          type="button"
                          onClick={() => handleStartOverwrite(originalIndex)}
                          className="font-sans text-[11px] font-medium text-zinc-300 hover:text-white underline underline-offset-2 shrink-0 ml-2"
                        >
                          Update
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="relative flex-1">
                        <input
                          type={isVisibleConfig ? 'text' : 'password'}
                          placeholder={isSecure ? 'Paste secret value (cannot be viewed later)' : 'Value'}
                          // Stops the browser filling a saved login password into a variable
                          autoComplete="new-password"
                          value={env.value ?? ''}
                          disabled={readOnly}
                          onChange={(e) => handleValueChange(originalIndex, e.target.value)}
                          className={`w-full rounded-md bg-zinc-950 pl-2.5 py-1.5 text-zinc-200 placeholder-zinc-600 border border-zinc-800 focus:outline-none focus:border-zinc-600 transition-colors ${
                            isSecure ? 'pr-20' : 'pr-9'
                          }`}
                        />

                        {isSecure ? (
                          <span
                            title="SECURE variables cannot be revealed with an eye toggle"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 font-sans text-[10px] text-amber-400/90 select-none"
                          >
                            <Lock className="h-3 w-3" />
                            <span>Hidden</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => toggleShowValue(originalIndex)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-zinc-500 hover:text-zinc-200 transition-colors"
                            title={isVisibleConfig ? 'Hide CONFIG value' : 'Show CONFIG value'}
                          >
                            {isVisibleConfig ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                      </div>

                      {isUpdatingLockedSecret && !readOnly && (
                        <button
                          type="button"
                          onClick={() => handleCancelOverwrite(originalIndex)}
                          title="Keep previously saved secret"
                          className="p-1.5 rounded text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors shrink-0"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </>
                  )}
                </div>

                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => handleRemove(originalIndex)}
                    className="p-1.5 rounded text-zinc-500 hover:text-rose-400 hover:bg-rose-950/20 transition-colors self-end sm:self-center shrink-0"
                    title="Remove variable"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
