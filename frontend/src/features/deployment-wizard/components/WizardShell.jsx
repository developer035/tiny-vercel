import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Check, GitBranch, FolderTree, Globe, Loader2, Rocket } from 'lucide-react';
import ProfileMenu from '../../../auth/ProfileMenu';
import BrandLogo from '../../../components/BrandLogo';
import { getAppHost, getAppUrl } from '../../../config';
import {
  DEFAULT_FRAMEWORK_PRESETS,
  WIZARD_STEPS,
  canProceedFromStep5,
  validateWizardEnvScopes,
} from '../wizardState';
import { useWizard } from '../WizardContext';

export default function WizardShell({
  children,
  canContinue = false,
  continueHint = '',
  submittingMode = null,
  onCreateOnly,
  onCreateAndDeploy,
  disableActions = false,
}) {
  const { state, dispatch } = useWizard();
  const {
    currentStep,
    selectedRepo,
    selectedBranch,
    selectedRootDirectory,
    framework,
    buildPresets,
    envVars,
    subDomain,
  } = state;

  const totalEnvVars =
    (envVars?.PRODUCTION?.length || 0) +
    (envVars?.PREVIEW?.length || 0) +
    (envVars?.DEPLOYMENT?.length || 0);

  const totalSteps = WIZARD_STEPS.length;
  const progressPercent = Math.round((currentStep / totalSteps) * 100);
  const currentStepMeta = WIZARD_STEPS.find((s) => s.id === currentStep);
  const nextStepMeta = WIZARD_STEPS.find((s) => s.id === currentStep + 1);
  const isAtImplementedBoundary = Boolean(nextStepMeta && !nextStepMeta.implemented);

  return (
    <div className="min-h-screen flex flex-col bg-[#09090b] text-zinc-100">
      {/* Top Wizard Header */}
      <header className="sticky top-0 z-40 border-b border-zinc-800/90 bg-[#09090b]/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6 gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900/70 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Projects</span>
            </Link>

            <div className="flex items-center gap-2.5 min-w-0">
              <BrandLogo className="h-6 w-6" />
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-semibold tracking-tight text-white whitespace-nowrap">
                  New Project Setup
                </span>
                {selectedRepo && (
                  <span className="hidden md:inline-flex items-center rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-zinc-300 truncate max-w-[220px]">
                    {selectedRepo.fullName}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-[11px] font-mono text-zinc-500">
              Step {currentStep} of {totalSteps}
            </span>
            <ProfileMenu />
          </div>
        </div>

        {/* Step Indicator Strip */}
        <div className="border-t border-zinc-900 bg-[#0c0c0f]">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <nav aria-label="Setup steps" className="flex items-center overflow-x-auto no-scrollbar gap-1 py-2">
              {WIZARD_STEPS.map((step, index) => {
                const isActive = step.id === currentStep;
                const isCompleted = step.id < currentStep;
                const isBusy = Boolean(submittingMode);
                const canClick =
                  !isBusy &&
                  step.implemented &&
                  (step.id <= currentStep ||
                    (Boolean(selectedRepo) &&
                      (step.id === 2 ||
                        (step.id === 3 && (currentStep >= 2 || Boolean(selectedBranch))) ||
                        (step.id === 4 &&
                          (currentStep >= 3 || Boolean(framework) || Boolean(selectedRootDirectory))) ||
                        (step.id === 5 &&
                          !validateWizardEnvScopes(envVars) &&
                          (currentStep >= 4 || Boolean(framework) || Boolean(selectedRootDirectory))) ||
                        (step.id === 6 &&
                          !validateWizardEnvScopes(envVars) &&
                          canProceedFromStep5(state)))));

                return (
                  <React.Fragment key={step.id}>
                    <button
                      type="button"
                      disabled={!canClick}
                      onClick={() => canClick && dispatch({ type: 'GO_TO_STEP', payload: step.id })}
                      className={`group flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left transition-colors whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'bg-zinc-800/90 text-white'
                          : isCompleted
                            ? 'text-zinc-200 hover:bg-zinc-900'
                            : canClick
                              ? 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60'
                              : 'text-zinc-600 cursor-not-allowed'
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] font-mono transition-colors ${
                          isCompleted
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                            : isActive
                              ? 'border-white bg-white text-black font-semibold'
                              : step.implemented
                                ? 'border-zinc-700 bg-zinc-900 text-zinc-400'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-600'
                        }`}
                      >
                        {isCompleted ? <Check className="h-3 w-3" /> : step.id}
                      </span>
                      <span className="text-xs font-medium">{step.title}</span>
                    </button>

                    {index < WIZARD_STEPS.length - 1 && (
                      <div className="h-px w-4 bg-zinc-800/80 shrink-0 hidden sm:block" />
                    )}
                  </React.Fragment>
                );
              })}
            </nav>
          </div>
        </div>

        {/* Continuous Progress Bar */}
        <div className="h-[2px] w-full bg-zinc-900">
          <div
            className="h-full bg-zinc-200 transition-all duration-300 ease-out"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 mx-auto w-full max-w-5xl px-4 sm:px-6 py-8">
        <div className="mb-6">
          <h1 className="text-xl font-semibold tracking-tight text-white">
            {currentStepMeta?.title}
          </h1>
          <p className="text-xs text-zinc-400 mt-1">{currentStepMeta?.description}</p>
        </div>

        {children}
      </main>

      {/* Sticky Footer Navigation */}
      <footer className="sticky bottom-0 z-30 border-t border-zinc-800/90 bg-[#09090b]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-6 py-3.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 min-w-0">
            {selectedRepo ? (
              <>
                <span className="font-mono text-zinc-200 truncate max-w-[200px]">
                  {selectedRepo.fullName}
                </span>
                {selectedBranch && (
                  <span className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-zinc-300">
                    <GitBranch className="h-3 w-3 text-zinc-500" />
                    {selectedBranch}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-zinc-300">
                  <FolderTree className="h-3 w-3 text-zinc-500" />
                  {selectedRootDirectory}
                </span>
                {framework && (
                  <span className="hidden sm:inline-flex items-center rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-300">
                    {(buildPresets?.length ? buildPresets : DEFAULT_FRAMEWORK_PRESETS).find(
                      (p) => p.id === framework
                    )?.label || framework}
                  </span>
                )}
                {totalEnvVars > 0 && (
                  <span className="hidden md:inline-flex items-center rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-zinc-300">
                    {totalEnvVars} {totalEnvVars === 1 ? 'env' : 'envs'}
                  </span>
                )}
                {currentStep >= 5 && subDomain && (
                  <span
                    className="hidden md:inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-zinc-300 max-w-[260px] truncate"
                    title={getAppUrl(subDomain)}
                  >
                    <Globe className="h-3 w-3 text-zinc-500 shrink-0" />
                    <span className="truncate">{getAppHost(subDomain)}</span>
                  </span>
                )}
              </>
            ) : (
              <span className="text-zinc-500">Select a GitHub repository to begin initial project setup.</span>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 shrink-0">
            {currentStep > 1 ? (
              <button
                type="button"
                disabled={Boolean(submittingMode)}
                onClick={() => dispatch({ type: 'PREV_STEP' })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:opacity-40 transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
            ) : (
              <Link
                to="/dashboard"
                className="inline-flex items-center rounded-lg border border-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200 transition-colors"
              >
                Cancel
              </Link>
            )}

            {currentStep === 6 ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(submittingMode) || disableActions}
                  onClick={onCreateOnly}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  {submittingMode === 'create' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Create Project</span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(submittingMode) || disableActions}
                  onClick={onCreateAndDeploy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  {submittingMode === 'deploy' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Rocket className="h-3.5 w-3.5" />
                  )}
                  <span>{submittingMode === 'deploy' ? 'Deploying...' : 'Create & Deploy'}</span>
                </button>
              </div>
            ) : isAtImplementedBoundary ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled
                  title="Coming soon"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-400 cursor-not-allowed"
                >
                  <span>{nextStepMeta?.title} (Coming Soon)</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={!canContinue}
                onClick={() => dispatch({ type: 'NEXT_STEP' })}
                title={continueHint || undefined}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <span>Continue</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
