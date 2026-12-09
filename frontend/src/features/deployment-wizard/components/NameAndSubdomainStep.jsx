import React, { useEffect, useCallback, useRef } from 'react';
import {
  Globe,
  GitBranch,
  Check,
  X,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { CONFIG, getAppUrl } from '../../../config';
import { useApi } from '../../../hooks/useApi';
import { useWizard } from '../WizardContext';
import {
  SUBDOMAIN_REGEX,
  PROJECT_NAME_MAX_LENGTH,
  EMPTY_STEP5_AVAILABILITY,
  buildStep5AvailabilityKey,
  deriveDefaultProjectName,
  deriveDefaultSubDomain,
} from '../wizardState';

function FieldStatusIcon({ checking, available, showError }) {
  if (checking) {
    return <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-400" />;
  }
  if (available === true) {
    return <Check className="h-3.5 w-3.5 text-emerald-400" />;
  }
  if (showError) {
    return <X className="h-3.5 w-3.5 text-rose-400" />;
  }
  return null;
}

export default function NameAndSubdomainStep() {
  const api = useApi();
  const { state, dispatch } = useWizard();

  const repo = state.selectedRepo;
  const rootDir = state.selectedRootDirectory || '/';
  const repoName = repo?.name || '';

  const defaultProjectName = deriveDefaultProjectName(repoName, rootDir);
  const defaultSubDomain = deriveDefaultSubDomain(repoName, rootDir);
  const defaultProdBranch = state.selectedBranch || state.defaultBranch || 'main';
  const activeProdBranch = state.productionBranch || defaultProdBranch;

  const trimmedName = String(state.projectName || '').trim();
  const trimmedSubDomain = String(state.subDomain || '').trim().toLowerCase();
  const currentCheckKey = buildStep5AvailabilityKey(trimmedName, trimmedSubDomain);
  const availability = state.step5Availability || EMPTY_STEP5_AVAILABILITY;
  const isUpToDate = availability.checkedKey === currentCheckKey && !availability.checking;

  const requestSeqRef = useRef(0);
  const debounceTimerRef = useRef(null);

  const runAvailabilityCheck = useCallback(
    async ({ nameToCheck, subDomainToCheck }) => {
      const targetKey = buildStep5AvailabilityKey(nameToCheck, subDomainToCheck);
      if (!nameToCheck && !subDomainToCheck) {
        dispatch({
          type: 'SET_STEP5_AVAILABILITY',
          payload: {
            ...EMPTY_STEP5_AVAILABILITY,
            checkedKey: targetKey,
            nameAvailable: false,
            nameReason: 'Project name is required.',
            subDomainAvailable: false,
            subDomainReason: 'Subdomain slug is required.',
          },
        });
        return;
      }

      const seq = ++requestSeqRef.current;
      dispatch({
        type: 'SET_STEP5_AVAILABILITY',
        payload: { checking: true, error: '' },
      });

      try {
        const result = await api.checkProjectAvailability({
          name: nameToCheck || undefined,
          subDomain: subDomainToCheck || undefined,
        });
        if (seq !== requestSeqRef.current) return;

        const nameStatus = result?.name;
        const subStatus = result?.subDomain;

        dispatch({
          type: 'SET_STEP5_AVAILABILITY',
          payload: {
            checking: false,
            checkedKey: targetKey,
            nameAvailable: nameToCheck ? Boolean(nameStatus?.available) : false,
            nameReason: nameToCheck ? nameStatus?.reason || '' : 'Project name is required.',
            subDomainAvailable: subDomainToCheck ? Boolean(subStatus?.available) : false,
            subDomainReason: subDomainToCheck
              ? subStatus?.reason || ''
              : 'Subdomain slug is required.',
            normalizedHint: subStatus?.normalizedHint || '',
            suggestions: Array.isArray(subStatus?.suggestions) ? subStatus.suggestions : [],
            error: '',
          },
        });
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        dispatch({
          type: 'SET_STEP5_AVAILABILITY',
          payload: {
            checking: false,
            checkedKey: '',
            error: err.message || 'Availability check failed.',
          },
        });
      }
    },
    [api, dispatch]
  );

  useEffect(() => {
    if (!repo) return undefined;
    if (availability.checkedKey === currentCheckKey) return undefined;

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      runAvailabilityCheck({
        nameToCheck: trimmedName,
        subDomainToCheck: trimmedSubDomain,
      });
    }, 350);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [
    repo,
    trimmedName,
    trimmedSubDomain,
    currentCheckKey,
    availability.checkedKey,
    runAvailabilityCheck,
  ]);

  if (!repo) {
    return (
      <div className="rounded-lg border border-zinc-800 bg-[#101014] p-8 text-center text-xs text-zinc-400">
        Please select a repository first.
      </div>
    );
  }

  const nameIsInvalid = isUpToDate && availability.nameAvailable === false;
  const nameIsOk = isUpToDate && availability.nameAvailable === true;
  const subIsInvalid = isUpToDate && availability.subDomainAvailable === false;
  const subIsOk = isUpToDate && availability.subDomainAvailable === true;

  const liveUrlPreview = SUBDOMAIN_REGEX.test(trimmedSubDomain) ? getAppUrl(trimmedSubDomain) : '';
  const showCleanSlugFix =
    subIsInvalid &&
    availability.normalizedHint &&
    availability.normalizedHint !== trimmedSubDomain &&
    SUBDOMAIN_REGEX.test(availability.normalizedHint);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* Identity Card */}
      <div className="rounded-xl border border-zinc-800 bg-[#0d0d10] p-5 space-y-4">
        {/* Project Name */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="wizard-project-name" className="text-xs font-medium text-zinc-200">
              Project Name
            </label>
            {defaultProjectName && state.projectName !== defaultProjectName && (
              <button
                type="button"
                onClick={() =>
                  dispatch({ type: 'RESET_PROJECT_RULES', payload: { field: 'projectName' } })
                }
                className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white transition-colors"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            )}
          </div>

          <div className="relative">
            <input
              id="wizard-project-name"
              type="text"
              maxLength={PROJECT_NAME_MAX_LENGTH}
              value={state.projectName}
              onChange={(e) =>
                dispatch({
                  type: 'UPDATE_PROJECT_RULES',
                  payload: { field: 'projectName', value: e.target.value },
                })
              }
              placeholder={defaultProjectName || 'my-project'}
              className={`w-full rounded-lg border bg-[#101014] pl-3 pr-9 py-2 text-xs text-white placeholder:text-zinc-600 focus:outline-none transition-colors ${
                nameIsInvalid
                  ? 'border-rose-500/80 focus:border-rose-400'
                  : 'border-zinc-800 focus:border-zinc-500'
              }`}
            />
            <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center">
              <FieldStatusIcon
                checking={availability.checking}
                available={nameIsOk}
                showError={nameIsInvalid}
              />
            </span>
          </div>

          {nameIsInvalid && (
            <p className="text-[11px] text-rose-400">
              {availability.nameReason || 'Project name unavailable'}
            </p>
          )}
        </div>

        {/* Subdomain Slug */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="wizard-subdomain-slug" className="text-xs font-medium text-zinc-200">
              Subdomain
            </label>
            {defaultSubDomain && trimmedSubDomain !== defaultSubDomain && (
              <button
                type="button"
                onClick={() =>
                  dispatch({ type: 'RESET_PROJECT_RULES', payload: { field: 'subDomain' } })
                }
                className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white transition-colors"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            )}
          </div>

          <div
            className={`flex items-center rounded-lg border bg-[#101014] overflow-hidden transition-colors ${
              subIsInvalid
                ? 'border-rose-500/80 focus-within:border-rose-400'
                : 'border-zinc-800 focus-within:border-zinc-500'
            }`}
          >
            <div className="relative flex-1">
              <input
                id="wizard-subdomain-slug"
                type="text"
                maxLength={63}
                value={state.subDomain}
                onChange={(e) =>
                  dispatch({
                    type: 'UPDATE_PROJECT_RULES',
                    payload: { field: 'subDomain', value: e.target.value },
                  })
                }
                placeholder={defaultSubDomain || 'my-app'}
                className="w-full bg-transparent pl-3 pr-8 py-2 font-mono text-xs text-white placeholder:text-zinc-600 focus:outline-none"
              />
              <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center">
                <FieldStatusIcon
                  checking={availability.checking}
                  available={subIsOk}
                  showError={subIsInvalid}
                />
              </span>
            </div>
            <span className="border-l border-zinc-800 bg-zinc-900/70 px-3 py-2 font-mono text-[11px] text-zinc-400 whitespace-nowrap select-none">
              .{CONFIG.PROXY_BASE_DOMAIN}
            </span>
          </div>

          {liveUrlPreview && !subIsInvalid && (
            <div className="flex items-center gap-1.5 font-mono text-[11px] text-zinc-400">
              <Globe className="h-3 w-3 text-zinc-500 shrink-0" />
              <span className="truncate">{liveUrlPreview}</span>
            </div>
          )}

          {availability.error && (
            <div className="flex items-center gap-2 text-[11px] text-amber-400">
              <span>{availability.error}</span>
              <button
                type="button"
                onClick={() =>
                  runAvailabilityCheck({
                    nameToCheck: trimmedName,
                    subDomainToCheck: trimmedSubDomain,
                  })
                }
                className="underline hover:text-amber-300"
              >
                Retry
              </button>
            </div>
          )}

          {subIsInvalid && (
            <div className="space-y-1.5">
              <p className="text-[11px] text-rose-400">
                {availability.subDomainReason || 'Subdomain unavailable'}
              </p>

              {(showCleanSlugFix || availability.suggestions?.length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {showCleanSlugFix && (
                    <button
                      type="button"
                      onClick={() =>
                        dispatch({
                          type: 'UPDATE_PROJECT_RULES',
                          payload: { field: 'subDomain', value: availability.normalizedHint },
                        })
                      }
                      className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-mono text-zinc-200 hover:bg-zinc-800"
                    >
                      Use {availability.normalizedHint}
                    </button>
                  )}
                  {availability.suggestions?.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() =>
                        dispatch({
                          type: 'UPDATE_PROJECT_RULES',
                          payload: { field: 'subDomain', value: suggestion },
                        })
                      }
                      className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-mono text-zinc-200 hover:bg-zinc-800"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Rules Card */}
      <div className="rounded-xl border border-zinc-800 bg-[#0d0d10] p-5 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <label htmlFor="wizard-auto-deploy" className="text-xs font-medium text-zinc-200 cursor-pointer">
              Auto-Deploy on Push
            </label>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Deploy updates pushed to <span className="font-mono text-zinc-300">{activeProdBranch}</span>
            </p>
          </div>

          <button
            id="wizard-auto-deploy"
            type="button"
            role="switch"
            aria-checked={Boolean(state.autoDeploy)}
            onClick={() =>
              dispatch({
                type: 'UPDATE_PROJECT_RULES',
                payload: { field: 'autoDeploy', value: !state.autoDeploy },
              })
            }
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors ${
              state.autoDeploy
                ? 'border-emerald-500/60 bg-emerald-500/25'
                : 'border-zinc-700 bg-zinc-900'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-4 w-4 translate-y-[3px] rounded-full transition-transform ${
                state.autoDeploy ? 'translate-x-5 bg-emerald-400' : 'translate-x-1 bg-zinc-400'
              }`}
            />
          </button>
        </div>

        <div className="space-y-1.5 pt-1 border-t border-zinc-800/70">
          <div className="flex items-center justify-between gap-2 pt-2">
            <label
              htmlFor="wizard-production-branch"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200"
            >
              <GitBranch className="h-3.5 w-3.5 text-zinc-400" />
              Production Branch
            </label>
            {defaultProdBranch && activeProdBranch !== defaultProdBranch && (
              <button
                type="button"
                onClick={() =>
                  dispatch({
                    type: 'RESET_PROJECT_RULES',
                    payload: { field: 'productionBranch' },
                  })
                }
                className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white transition-colors"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            )}
          </div>

          {state.repoBranches?.length > 0 ? (
            <select
              id="wizard-production-branch"
              value={activeProdBranch}
              onChange={(e) =>
                dispatch({
                  type: 'UPDATE_PROJECT_RULES',
                  payload: { field: 'productionBranch', value: e.target.value },
                })
              }
              className="w-full rounded-lg border border-zinc-800 bg-[#101014] px-3 py-2 font-mono text-xs text-white focus:border-zinc-500 focus:outline-none"
            >
              {state.repoBranches.map((branch) => (
                <option key={branch.name} value={branch.name}>
                  {branch.name}
                </option>
              ))}
            </select>
          ) : (
            <input
              id="wizard-production-branch"
              type="text"
              value={activeProdBranch}
              onChange={(e) =>
                dispatch({
                  type: 'UPDATE_PROJECT_RULES',
                  payload: { field: 'productionBranch', value: e.target.value },
                })
              }
              placeholder="main"
              className="w-full rounded-lg border border-zinc-800 bg-[#101014] px-3 py-2 font-mono text-xs text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
            />
          )}
        </div>
      </div>
    </div>
  );
}
