import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  CheckCircle2,
  Loader2,
  RotateCcw,
  ChevronDown,
  ChevronRight,
  AlertCircle,
  Terminal,
  Package,
  Layers,
  Cpu,
} from 'lucide-react';
import { useApi } from '../../../hooks/useApi';
import { DEFAULT_FRAMEWORK_PRESETS } from '../wizardState';
import { useWizard } from '../WizardContext';

const NODE_VERSION_OPTIONS = [
  { value: 'auto', label: 'Auto (.nvmrc / default 20)' },
  { value: '22', label: 'Node 22 (LTS)' },
  { value: '20', label: 'Node 20 (LTS)' },
  { value: '18', label: 'Node 18' },
];

export default function BuildSettingsStep() {
  const api = useApi();
  const { state, dispatch } = useWizard();

  const repo = state.selectedRepo;
  const repoId = repo?.repoId;
  const branch = state.selectedBranch || state.defaultBranch || 'main';
  const rootDir = state.selectedRootDirectory || '/';
  const detectionKey = repoId ? `${repoId}:${branch}:${rootDir}` : '';

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showMoreOptions, setShowMoreOptions] = useState(false);

  const presets = useMemo(
    () =>
      state.buildPresets?.length > 0 ? state.buildPresets : DEFAULT_FRAMEWORK_PRESETS,
    [state.buildPresets]
  );

  const runDetection = useCallback(async () => {
    if (!repoId) return;
    try {
      setLoading(true);
      setError('');
      const data = await api.fetchBuildSettingsDetection(repoId, {
        branch,
        root: rootDir,
      });
      dispatch({
        type: 'SET_DETECTED_BUILD_SETTINGS',
        payload: {
          cacheKey: `${repoId}:${branch}:${rootDir}`,
          data,
        },
      });
    } catch (err) {
      setError(
        err.message || 'Could not auto-detect settings. You can still configure them manually below.'
      );
    } finally {
      setLoading(false);
    }
  }, [api, branch, dispatch, repoId, rootDir]);

  useEffect(() => {
    if (!detectionKey) return;
    if (state.loadedBuildForKey === detectionKey) return;
    runDetection();
  }, [detectionKey, state.loadedBuildForKey, runDetection]);

  const activeFramework = state.framework || 'vite';
  const isStaticPreset = activeFramework === 'static';
  const activePresetMeta = presets.find((p) => p.id === activeFramework);
  const detectedPresetLabel =
    presets.find((p) => p.id === state.detectedFramework)?.label ||
    state.buildDefaults?.frameworkLabel ||
    '';

  const nodeSummaryLabel =
    state.nodeVersion === 'auto'
      ? state.detectedNodeVersion
        ? `Auto (${state.detectedNodeVersion})`
        : 'Auto (20)'
      : `Node ${state.nodeVersion}`;

  if (!repo) {
    return (
      <div className="rounded-lg border border-zinc-800 bg-[#101014] p-8 text-center text-xs text-zinc-400">
        Please select a repository first.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* Calm Auto-Detection Summary Banner */}
      <div className="rounded-lg border border-zinc-800 bg-[#101014] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          {loading ? (
            <Loader2 className="h-4 w-4 text-zinc-400 mt-0.5 shrink-0 animate-spin" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0" />
          )}
          <div className="text-xs leading-relaxed">
            {loading ? (
              <span className="text-zinc-300">
                Inspecting <code className="font-mono text-white">{rootDir}</code> to pre-fill your build commands...
              </span>
            ) : detectedPresetLabel ? (
              <span className="text-zinc-300">
                Detected <strong className="font-semibold text-white">{detectedPresetLabel}</strong> in{' '}
                <code className="font-mono text-zinc-200">{rootDir}</code>
                {state.buildDefaults?.hasPackageJson && (
                  <>
                    {' '}
                    using <code className="font-mono text-zinc-200">{state.packageManager}</code>
                  </>
                )}
                . Defaults are ready below.
              </span>
            ) : (
              <span className="text-zinc-400">
                Choose your framework and confirm the commands Tiny Vercel will run to build your app.
              </span>
            )}
          </div>
        </div>

        {state.hasCustomBuildEdits && state.buildDefaults && (
          <button
            type="button"
            onClick={() => dispatch({ type: 'RESET_BUILD_SETTINGS' })}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors shrink-0 self-start sm:self-center"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset defaults</span>
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-amber-900/60 bg-amber-950/20 px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={runDetection}
            className="rounded border border-amber-800/70 px-2.5 py-1 text-[11px] hover:bg-amber-900/30 shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Primary Card: Strictly 3 Essential Fields */}
      {loading && !state.framework ? (
        <div className="rounded-lg border border-zinc-800 bg-[#0d0d10] p-6 space-y-5 animate-pulse">
          {[1, 2, 3].map((row) => (
            <div key={row} className="space-y-2">
              <div className="h-3.5 w-32 rounded bg-zinc-800" />
              <div className="h-9 w-full rounded-md bg-zinc-900" />
              <div className="h-2.5 w-64 rounded bg-zinc-900/80" />
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-zinc-800 bg-[#0d0d10] p-5 sm:p-6 space-y-5">
          {/* 1. Framework Preset */}
          <div>
            <label
              htmlFor="wizard-framework-preset"
              className="flex items-center justify-between text-xs font-medium text-zinc-200 mb-1.5"
            >
              <span className="inline-flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-zinc-400" />
                Framework Preset
              </span>
              {state.detectedFramework && activeFramework === state.detectedFramework && (
                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-mono text-emerald-300">
                  Detected
                </span>
              )}
            </label>

            <select
              id="wizard-framework-preset"
              value={activeFramework}
              onChange={(e) =>
                dispatch({ type: 'SELECT_FRAMEWORK_PRESET', payload: e.target.value })
              }
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-zinc-600 transition-colors"
            >
              {presets.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] text-zinc-500">
              Pre-fills the right build commands for {activePresetMeta?.label || 'your project'}.
            </p>
          </div>

          {/* 2. Install Command */}
          <div>
            <label
              htmlFor="wizard-install-command"
              className="flex items-center justify-between text-xs font-medium text-zinc-200 mb-1.5"
            >
              <span className="inline-flex items-center gap-1.5">
                <Package className="h-3.5 w-3.5 text-zinc-400" />
                Install Command
              </span>
              <span className="text-[11px] font-mono text-zinc-500">
                {state.packageManager}
              </span>
            </label>

            <input
              id="wizard-install-command"
              type="text"
              value={state.installCommand}
              onChange={(e) =>
                dispatch({
                  type: 'UPDATE_BUILD_SETTINGS',
                  payload: { field: 'installCommand', value: e.target.value },
                })
              }
              placeholder={isStaticPreset ? 'Optional (none needed for static HTML)' : 'npm install'}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-mono text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-600 transition-colors"
            />
            <p className="mt-1.5 text-[11px] text-zinc-500">
              Downloads your project&apos;s packages before building.
            </p>
          </div>

          {/* 3. Build Command */}
          <div>
            <label
              htmlFor="wizard-build-command"
              className="flex items-center justify-between text-xs font-medium text-zinc-200 mb-1.5"
            >
              <span className="inline-flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5 text-zinc-400" />
                Build Command
              </span>
              {isStaticPreset && (
                <span className="text-[11px] font-mono text-zinc-500">Optional</span>
              )}
            </label>

            <input
              id="wizard-build-command"
              type="text"
              value={state.buildCommand}
              onChange={(e) =>
                dispatch({
                  type: 'UPDATE_BUILD_SETTINGS',
                  payload: { field: 'buildCommand', value: e.target.value },
                })
              }
              placeholder={isStaticPreset ? 'Leave empty to serve static files directly' : 'npm run build'}
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-mono text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-600 transition-colors"
            />
            <p className="mt-1.5 text-[11px] text-zinc-500">
              Compiles your app into static files ready for hosting.
            </p>
          </div>
        </div>
      )}

      {/* Collapsed "More build options" Disclosure (Output Directory & Node.js Version) */}
      <div className="rounded-lg border border-zinc-800/90 bg-[#0d0d10] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowMoreOptions((prev) => !prev)}
          className="w-full flex items-center justify-between gap-3 px-4 py-3 text-xs hover:bg-zinc-900/60 transition-colors"
        >
          <span className="inline-flex items-center gap-2 font-medium text-zinc-300">
            {showMoreOptions ? (
              <ChevronDown className="h-3.5 w-3.5 text-zinc-500" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
            )}
            <span>More build options</span>
          </span>

          <span className="font-mono text-[11px] text-zinc-500 truncate">
            Output: {state.outputDirectory || 'auto'} · Node: {nodeSummaryLabel}
          </span>
        </button>

        {showMoreOptions && (
          <div className="border-t border-zinc-800/80 px-5 py-4 space-y-4 bg-[#0b0b0e]">
            <div>
              <label
                htmlFor="wizard-output-directory"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                Output Directory
              </label>
              <input
                id="wizard-output-directory"
                type="text"
                value={state.outputDirectory}
                onChange={(e) =>
                  dispatch({
                    type: 'UPDATE_BUILD_SETTINGS',
                    payload: { field: 'outputDirectory', value: e.target.value },
                  })
                }
                placeholder="dist (or leave default auto-detection)"
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-mono text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-600 transition-colors"
              />
              <p className="mt-1.5 text-[11px] text-zinc-500">
                Folder containing your built <code className="font-mono text-zinc-400">index.html</code>. Tiny Vercel automatically checks <code className="font-mono text-zinc-400">dist</code>, <code className="font-mono text-zinc-400">build</code>, <code className="font-mono text-zinc-400">out</code>, <code className="font-mono text-zinc-400">public</code>, and <code className="font-mono text-zinc-400">.</code> if unsure.
              </p>
              {state.outputDirectory.includes('..') && (
                <p className="mt-1 text-[11px] text-rose-400">
                  Output directory cannot contain parent traversal (<code className="font-mono">..</code>).
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="wizard-node-version"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 mb-1.5"
              >
                <Cpu className="h-3.5 w-3.5 text-zinc-400" />
                Node.js Version
              </label>
              <select
                id="wizard-node-version"
                value={state.nodeVersion}
                onChange={(e) =>
                  dispatch({
                    type: 'UPDATE_BUILD_SETTINGS',
                    payload: { field: 'nodeVersion', value: e.target.value },
                  })
                }
                className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-zinc-600 transition-colors"
              >
                {NODE_VERSION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-[11px] text-zinc-500">
                Reads <code className="font-mono text-zinc-400">.nvmrc</code> or <code className="font-mono text-zinc-400">.node-version</code> automatically when set to Auto.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
