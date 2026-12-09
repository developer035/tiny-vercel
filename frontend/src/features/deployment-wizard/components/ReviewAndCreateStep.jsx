import React from 'react';
import { Link } from 'react-router-dom';
import {
  GitBranch,
  Terminal,
  Lock,
  Globe,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import GithubIcon from '../../../components/GithubIcon';
import { getAppUrl } from '../../../config';
import { DEFAULT_FRAMEWORK_PRESETS } from '../wizardState';
import { useWizard } from '../WizardContext';

function SummaryRow({ icon: Icon, title, editStep, children, disabled }) {
  const { dispatch } = useWizard();
  return (
    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 py-3.5 first:pt-0 last:pb-0">
      <div className="flex items-start gap-2.5 min-w-0">
        <Icon className="h-4 w-4 text-zinc-400 mt-0.5 shrink-0" />
        <div className="min-w-0 space-y-1">
          <div className="text-xs font-medium text-zinc-300">{title}</div>
          <div className="text-xs text-zinc-400">{children}</div>
        </div>
      </div>

      <button
        type="button"
        disabled={disabled}
        onClick={() => dispatch({ type: 'GO_TO_STEP', payload: editStep })}
        className="text-[11px] font-medium text-zinc-400 hover:text-white disabled:opacity-40 transition-colors self-start shrink-0"
      >
        Edit
      </button>
    </div>
  );
}

export default function ReviewAndCreateStep({
  submitting = false,
  submitError = '',
  partialCreatedProject = null,
}) {
  const { state } = useWizard();

  const repo = state.selectedRepo;
  const presets = state.buildPresets?.length ? state.buildPresets : DEFAULT_FRAMEWORK_PRESETS;
  const frameworkLabel = presets.find((p) => p.id === state.framework)?.label || state.framework || 'Custom';

  const prodVars = state.envVars?.PRODUCTION || [];
  const previewVars = state.envVars?.PREVIEW || [];
  const deployVars = state.envVars?.DEPLOYMENT || [];
  const totalEnvCount = prodVars.length + previewVars.length + deployVars.length;
  const envKeysPreview = [...prodVars, ...previewVars, ...deployVars]
    .map((v) => v.key)
    .filter(Boolean);

  const prodBranch = state.productionBranch || state.selectedBranch || state.defaultBranch || 'main';
  const liveUrl = getAppUrl(state.subDomain);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {submitError && (
        <div className="rounded-xl border border-rose-900/70 bg-rose-950/30 p-4 space-y-2 text-xs text-rose-300">
          <div className="flex items-start gap-2">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-rose-400" />
            <span>{submitError}</span>
          </div>
          {partialCreatedProject?.id && (
            <div>
              <Link
                to={`/project/${partialCreatedProject.id}`}
                className="inline-flex items-center gap-1 rounded-md border border-rose-800/80 bg-rose-950/60 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-rose-900/50 transition-colors"
              >
                Open Project ({partialCreatedProject.name})
                <ExternalLink className="h-3 w-3" />
              </Link>
            </div>
          )}
        </div>
      )}

      <div className="rounded-xl border border-zinc-800 bg-[#0d0d10] p-5 divide-y divide-zinc-800/80">
        <SummaryRow icon={GithubIcon} title="Source" editStep={2} disabled={submitting}>
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-white">
            <span>{repo?.fullName}</span>
            <span className="text-zinc-600">•</span>
            <span className="inline-flex items-center gap-1 text-zinc-300">
              <GitBranch className="h-3 w-3 text-zinc-500" />
              {state.selectedBranch || state.defaultBranch || 'main'}
            </span>
            <span className="text-zinc-600">•</span>
            <span className="text-zinc-300">{state.selectedRootDirectory || '/'}</span>
          </div>
        </SummaryRow>

        <SummaryRow icon={Terminal} title="Build Settings" editStep={3} disabled={submitting}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-zinc-300">
            <span className="text-white font-sans font-medium">{frameworkLabel}</span>
            <span>Install: {state.installCommand || 'None'}</span>
            <span>Build: {state.buildCommand || 'None'}</span>
            <span>Output: {state.outputDirectory || '.'}</span>
            <span>Node: {state.nodeVersion === 'auto' ? 'Auto' : `v${state.nodeVersion}`}</span>
          </div>
        </SummaryRow>

        <SummaryRow icon={Lock} title="Environment Variables" editStep={4} disabled={submitting}>
          {totalEnvCount === 0 ? (
            <span className="text-zinc-500">None</span>
          ) : (
            <div className="space-y-1.5">
              <div className="font-mono text-[11px] text-zinc-300">
                {prodVars.length} PRODUCTION · {previewVars.length} PREVIEW · {deployVars.length} DEPLOYMENT
              </div>
              <div className="flex flex-wrap gap-1.5">
                {envKeysPreview.slice(0, 8).map((key, idx) => (
                  <span
                    key={`${key}-${idx}`}
                    className="rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300"
                  >
                    {key}
                  </span>
                ))}
                {envKeysPreview.length > 8 && (
                  <span className="text-[11px] text-zinc-500">+{envKeysPreview.length - 8} more</span>
                )}
              </div>
            </div>
          )}
        </SummaryRow>

        <SummaryRow icon={Globe} title="Name, Subdomain & Rules" editStep={5} disabled={submitting}>
          <div className="space-y-1 font-mono text-[11px]">
            <div className="text-white">{state.projectName}</div>
            <div className="text-zinc-400">{liveUrl}</div>
            <div className="text-zinc-400 font-sans">
              Auto-deploy: <span className="text-zinc-200">{state.autoDeploy ? 'On' : 'Off'}</span> · Prod branch:{' '}
              <span className="font-mono text-zinc-200">{prodBranch}</span>
            </div>
          </div>
        </SummaryRow>
      </div>
    </div>
  );
}
