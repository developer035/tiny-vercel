import React, { useState, useEffect, useRef } from 'react';
import { useParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Globe,
  Rocket,
  Share2,
  Copy,
  Check,
  Clock,
  ChevronRight,
  ExternalLink,
  AlertCircle,
  Lock,
  ListPlus,
} from 'lucide-react';
import GithubIcon from '../components/GithubIcon';
import ServerError from '../components/errors/ServerError';
import StatusBadge from '../components/StatusBadge';
import PreviewFrame from '../components/PreviewFrame';
import EnvVarsEditor from '../components/EnvVarsEditor';
import {
  isDeploymentActive,
  canTransitionStatus,
} from '../api';
import { useApi } from '../hooks/useApi';
import { useUnsavedChangesWarning } from '../hooks/useUnsavedChangesWarning';
import { subscribeToDeploymentStatus } from '../socket';
import { getAppHost, getAppUrl } from '../config';
import { getProjectRepoLabel, getProjectRepoUrl } from '../utils/formatters';
import { validateEnvVarsList } from '../features/deployment-wizard/wizardState';

function serializeEnvList(list = []) {
  return JSON.stringify(
    list.map((item) => ({
      key: String(item.key || ''),
      kind: item.kind === 'SECURE' ? 'SECURE' : 'CONFIG',
      value: item.kind === 'SECURE' && item.keepExisting ? null : String(item.value ?? ''),
      keepExisting: Boolean(item.keepExisting),
    }))
  );
}

// A row added from .env.example that has no value yet: it is not saved and is not an unsaved change
function isEmptySuggestion(item) {
  return Boolean(item.suggested) && !String(item.value ?? '').length;
}

function withoutEmptySuggestions(list = []) {
  return list.filter((item) => !isEmptySuggestion(item));
}

function describeChecklist({ exampleFile, missing = [], optional = [] }) {
  if (!exampleFile) {
    return 'No .env.example, .env.sample or .env.template was found in this repository.';
  }
  const optionalNote = optional.length
    ? ` Optional, not added: ${optional.map((item) => item.name).join(', ')}.`
    : '';
  if (!missing.length) {
    return `Every variable required by ${exampleFile} is already saved.${optionalNote}`;
  }
  return `${missing.length} from ${exampleFile} still need a value. Type them under Production and apply; rows left empty are not saved.${optionalNote}`;
}

export default function Project() {
  const { id } = useParams();
  const navigate = useNavigate();
  const api = useApi();
  const [searchParams] = useSearchParams();
  const wantsSetup = searchParams.get('setup') === '1';

  const [project, setProject] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [deploying, setDeploying] = useState(false);
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState(() =>
    searchParams.get('tab') === 'environments' ? 'environments' : 'overview'
  );
  const [envScope, setEnvScope] = useState('PRODUCTION');
  const [savedEnvsByScope, setSavedEnvsByScope] = useState({
    PRODUCTION: [],
    PREVIEW: [],
    DEPLOYMENT: [],
  });
  const [draftEnvsByScope, setDraftEnvsByScope] = useState({
    PRODUCTION: [],
    PREVIEW: [],
    DEPLOYMENT: [],
  });
  const [envSearch, setEnvSearch] = useState('');
  const [envsLoading, setEnvsLoading] = useState(false);
  const [envsLoaded, setEnvsLoaded] = useState(false);
  const [envsSaving, setEnvsSaving] = useState(false);
  const [envsError, setEnvsError] = useState('');
  const [envsSuccess, setEnvsSuccess] = useState('');
  const [suggesting, setSuggesting] = useState(false);
  const [suggestionNote, setSuggestionNote] = useState('');
  const setupDoneFor = useRef(null);

  const loadEnvironments = async () => {
    try {
      setEnvsLoading(true);
      setEnvsError('');
      const envsData = await api.fetchProjectEnvironments(id);
      const mapWithKeepExisting = (rows = []) =>
        rows.map((row) => ({
          ...row,
          keepExisting: row.kind === 'SECURE' && row.persisted,
        }));
      const normalized = {
        PRODUCTION: mapWithKeepExisting(envsData.PRODUCTION),
        PREVIEW: mapWithKeepExisting(envsData.PREVIEW),
        DEPLOYMENT: mapWithKeepExisting(envsData.DEPLOYMENT),
      };
      setSavedEnvsByScope(normalized);
      setDraftEnvsByScope(normalized);
      setEnvsLoaded(true);
    } catch (err) {
      setEnvsError(err.message || 'Failed to load environment variables');
    } finally {
      setEnvsLoading(false);
    }
  };

  const addFromExample = async () => {
    try {
      setSuggesting(true);
      setEnvsError('');
      setEnvsSuccess('');
      setSuggestionNote('');
      const checklist = await api.fetchEnvironmentChecklist(id);
      setDraftEnvsByScope((prev) => {
        const present = new Set([...prev.PRODUCTION, ...prev.DEPLOYMENT].map((item) => item.key));
        const rows = (checklist.missing || [])
          .filter(({ name }) => !present.has(name))
          .map(({ name, suggestedKind }) => ({
            key: name,
            kind: suggestedKind,
            value: '',
            keepExisting: false,
            persisted: false,
            suggested: true,
          }));
        return { ...prev, PRODUCTION: [...prev.PRODUCTION, ...rows] };
      });
      setEnvScope('PRODUCTION');
      setSuggestionNote(describeChecklist(checklist));
    } catch (err) {
      setEnvsError(err.message || 'Failed to read .env.example');
    } finally {
      setSuggesting(false);
    }
  };

  // The setup link handed out by the MCP tools fills in the missing names on arrival
  useEffect(() => {
    if (!wantsSetup || !envsLoaded || setupDoneFor.current === id) return;
    setupDoneFor.current = id;
    addFromExample();
  }, [id, wantsSetup, envsLoaded]);

  const loadData = async (silent = false) => {
    const isSilent = silent === true;
    try {
      if (!isSilent) setLoading(true);
      setError(null);
      const data = await api.fetchProject(id);
      setProject(data);
    } catch (err) {
      if (!isSilent) {
        setError({
          message: err?.message || 'Failed to load project',
          status: err?.status || (err?.name === 'TypeError' ? 503 : 500),
        });
      }
    } finally {
      if (!isSilent) setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    loadEnvironments();
  }, [id]);

  // Real-time status updates via Socket.io
  useEffect(() => {
    const unsubscribe = subscribeToDeploymentStatus(({ deploymentId, project: slug, projectId, status }) => {
      setProject((prev) => {
        if (!prev) return prev;
        const deps = prev.Deployment || [];
        const matchesProject =
          (projectId && prev.id === projectId) ||
          (slug && prev.subDomain === slug) ||
          deps.some((d) => d.id === deploymentId);
        if (!matchesProject) return prev;

        const hasDep = deps.some((d) => d.id === deploymentId);
        if (!hasDep) {
          api.fetchProject(id).then((fresh) => fresh && setProject(fresh)).catch(() => {});
          return prev;
        }

        return {
          ...prev,
          Deployment: deps.map((d) =>
            d.id === deploymentId && canTransitionStatus(d.status, status)
              ? { ...d, status }
              : d
          ),
        };
      });
    });

    return unsubscribe;
  }, [id]);

  // Conditional polling while any deployment for this project is still queued or building
  const hasActiveDeployment = (project?.Deployment || []).some((d) => isDeploymentActive(d.status));
  useEffect(() => {
    if (!hasActiveDeployment) return;
    const timer = setInterval(() => {
      loadData(true);
    }, 5000);
    return () => clearInterval(timer);
  }, [id, hasActiveDeployment]);

  const isAnyEnvDirty = ['PRODUCTION', 'PREVIEW', 'DEPLOYMENT'].some(
    (scope) =>
      serializeEnvList(withoutEmptySuggestions(draftEnvsByScope[scope])) !==
      serializeEnvList(savedEnvsByScope[scope])
  );

  const { allowNextNavigation } = useUnsavedChangesWarning(
    isAnyEnvDirty,
    'Changes made will not be saved. Leave without applying?'
  );

  const handleTabChange = (nextTab) => {
    if (nextTab === activeTab) return;
    if (activeTab === 'environments' && nextTab !== 'environments' && isAnyEnvDirty) {
      const confirmed = window.confirm(
        'Changes made will not be saved. Discard unapplied changes?'
      );
      if (!confirmed) return;
      setDraftEnvsByScope(savedEnvsByScope);
      setEnvsError('');
      setEnvsSuccess('');
    }
    setActiveTab(nextTab);
  };

  const handleDeploy = async () => {
    if (!project) return;
    if (isAnyEnvDirty) {
      const confirmed = window.confirm(
        'Unapplied environment changes will not be saved. Deploy anyway?'
      );
      if (!confirmed) return;
    }
    try {
      setDeploying(true);
      const res = await api.triggerDeploy(project.id);
      if (res?.deploymentId) {
        allowNextNavigation();
        navigate(`/deployment/${res.deploymentId}`);
      } else {
        await loadData();
      }
    } catch (err) {
      alert(`Deployment failed: ${err.message}`);
    } finally {
      setDeploying(false);
    }
  };

  const handleShare = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const currentSavedList = savedEnvsByScope[envScope] || [];
  const currentDraftList = draftEnvsByScope[envScope] || [];
  const isCurrentScopeDirty =
    serializeEnvList(withoutEmptySuggestions(currentDraftList)) !== serializeEnvList(currentSavedList);

  const countsByScope = {
    PRODUCTION: draftEnvsByScope.PRODUCTION?.length || 0,
    PREVIEW: draftEnvsByScope.PREVIEW?.length || 0,
    DEPLOYMENT: draftEnvsByScope.DEPLOYMENT?.length || 0,
  };
  const totalEnvCount =
    (savedEnvsByScope.PRODUCTION?.length || 0) +
    (savedEnvsByScope.PREVIEW?.length || 0) +
    (savedEnvsByScope.DEPLOYMENT?.length || 0);

  const handleApplyEnvironment = async () => {
    const filledList = withoutEmptySuggestions(currentDraftList);
    const validationErr = validateEnvVarsList(filledList);
    if (validationErr) {
      setEnvsError(validationErr);
      setEnvsSuccess('');
      return;
    }

    try {
      setEnvsSaving(true);
      setEnvsError('');
      setEnvsSuccess('');

      const payloadVariables = filledList.map((item) => ({
        key: String(item.key || '').trim(),
        kind: item.kind === 'SECURE' ? 'SECURE' : 'CONFIG',
        ...(item.kind === 'SECURE' && item.keepExisting
          ? { keepExisting: true }
          : { value: item.value ?? '', keepExisting: false }),
      }));

      const result = await api.saveProjectEnvironment(id, envScope, payloadVariables);
      const updatedRows = (result?.variables || []).map((row) => ({
        ...row,
        keepExisting: row.kind === 'SECURE' && row.persisted,
      }));

      setSavedEnvsByScope((prev) => ({ ...prev, [envScope]: updatedRows }));
      // Keep the suggestions still waiting for a value on screen
      const savedKeys = new Set(updatedRows.map((row) => row.key));
      const waiting = currentDraftList.filter((item) => isEmptySuggestion(item) && !savedKeys.has(item.key));
      setDraftEnvsByScope((prev) => ({ ...prev, [envScope]: [...updatedRows, ...waiting] }));
      setSuggestionNote('');
      setEnvsSuccess(`Applied ${envScope} environment variables cleanly.`);
    } catch (err) {
      setEnvsError(err.message || 'Failed to save environment variables');
    } finally {
      setEnvsSaving(false);
    }
  };

  if (loading && !project) {
    return (
      <div className="h-64 flex items-center justify-center text-zinc-500 font-mono text-xs">
        Loading project details...
      </div>
    );
  }

  if (error || !project) {
    return (
      <ServerError
        status={error?.status || 404}
        message={error?.message || 'Project not found'}
        onRetry={() => loadData()}
        fullScreen={false}
      />
    );
  }

  const deployments = project.Deployment || [];
  const latestDeployment = deployments[0];
  const appUrl = getAppUrl(project.subDomain);
  const appHost = getAppHost(project.subDomain);

  return (
    <div className="space-y-8">
      {/* Back Link & Navigation */}
      <div>
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> All Projects
        </Link>
      </div>

      {/* Project Banner & Actions */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-6 border-b border-zinc-800/80">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-white">{project.name}</h1>
            <StatusBadge status={latestDeployment?.status || 'NOT_STARTED'} />
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-400 mt-2 font-mono">
            {getProjectRepoUrl(project) ? (
              <a
                href={getProjectRepoUrl(project)}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1 hover:text-white transition-colors"
              >
                <GithubIcon className="h-3.5 w-3.5 text-zinc-500" />
                <span>{getProjectRepoLabel(project)}</span>
              </a>
            ) : (
              <span className="flex items-center gap-1">
                <GithubIcon className="h-3.5 w-3.5 text-zinc-500" />
                <span>{getProjectRepoLabel(project)}</span>
              </span>
            )}

            <span className="text-zinc-700">•</span>

            <a
              href={appUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 text-zinc-300 hover:text-white hover:underline transition-colors"
            >
              <Globe className="h-3.5 w-3.5 text-zinc-500" />
              <span>{appHost}</span>
            </a>
          </div>
        </div>

        {/* Quick Action Buttons */}
        <div className="flex items-center gap-2.5">
          <a
            href={appUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors"
          >
            <Globe className="h-3.5 w-3.5 text-emerald-400" />
            Visit Website
          </a>

          <button
            onClick={handleShare}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors"
            title="Share Project URL"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Share2 className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">Share</span>
          </button>

          <button
            onClick={handleDeploy}
            disabled={deploying}
            className="flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-50 transition-colors shadow-sm"
          >
            <Rocket className="h-3.5 w-3.5" />
            {deploying ? 'Triggering...' : 'Deploy Now'}
          </button>
        </div>
      </div>

      {/* Project Section Tabs */}
      <div className="flex items-center gap-6 border-b border-zinc-800/80 text-xs">
        <button
          type="button"
          onClick={() => handleTabChange('overview')}
          className={`pb-3 font-medium border-b-2 transition-colors ${
            activeTab === 'overview'
              ? 'border-white text-white'
              : 'border-transparent text-zinc-400 hover:text-zinc-200'
          }`}
        >
          Overview
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('environments')}
          className={`inline-flex items-center gap-2 pb-3 font-medium border-b-2 transition-colors ${
            activeTab === 'environments'
              ? 'border-white text-white'
              : 'border-transparent text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <span>Environment Variables</span>
          {totalEnvCount > 0 && (
            <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-mono text-zinc-300">
              {totalEnvCount}
            </span>
          )}
        </button>
      </div>

      {activeTab === 'environments' ? (
        <section className="space-y-4">
          <div className="rounded-lg border border-zinc-800 bg-[#101014] px-4 py-3 flex items-start gap-2.5 text-xs text-zinc-400 leading-relaxed">
            <Lock className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" />
            <span>
              Changes apply as a full document per environment scope. <strong className="text-zinc-200">CONFIG</strong> values can be shown anytime with the eye toggle, while saved <strong className="text-zinc-200">SECURE</strong> values stay permanently hidden and are encrypted at rest for builds.
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 text-xs">
            <button
              type="button"
              onClick={addFromExample}
              disabled={!envsLoaded || suggesting}
              className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white disabled:opacity-50 transition-colors"
            >
              <ListPlus className="h-3.5 w-3.5" />
              {suggesting ? 'Reading repository...' : 'Add from .env.example'}
            </button>
            {suggestionNote && (
              <span role="status" className="text-zinc-400 leading-relaxed">
                {suggestionNote}
              </span>
            )}
          </div>

          {envsError && (
            <div className="rounded-lg border border-rose-900/60 bg-rose-950/20 px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-300">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{envsError}</span>
              </div>
              {!envsLoaded && (
                <button
                  type="button"
                  onClick={loadEnvironments}
                  className="rounded border border-rose-800/70 px-2.5 py-1 text-[11px] hover:bg-rose-900/30"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {envsSuccess && (
            <div className="rounded-lg border border-emerald-900/60 bg-emerald-950/20 px-4 py-2.5 flex items-center gap-2 text-xs text-emerald-300">
              <Check className="h-4 w-4 shrink-0" />
              <span>{envsSuccess}</span>
            </div>
          )}

          {envsLoading && !envsLoaded ? (
            <div className="rounded-xl border border-zinc-800 bg-[#0d0d10] p-6 space-y-3 animate-pulse">
              {[1, 2, 3].map((row) => (
                <div key={row} className="h-10 rounded-lg bg-zinc-900" />
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-zinc-800 bg-[#0d0d10] p-4 sm:p-5">
              <EnvVarsEditor
                envs={currentDraftList}
                environmentType={envScope}
                onEnvironmentChange={(nextScope) => {
                  setEnvScope(nextScope);
                  setEnvsError('');
                  setEnvsSuccess('');
                }}
                countsByScope={countsByScope}
                searchQuery={envSearch}
                onSearchChange={setEnvSearch}
                badge={isCurrentScopeDirty ? 'Unsaved changes' : 'Synced'}
                isDirty={isCurrentScopeDirty}
                applying={envsSaving}
                onApply={handleApplyEnvironment}
                onChange={(updated) => {
                  setEnvsSuccess('');
                  setEnvsError('');
                  setDraftEnvsByScope((prev) => ({
                    ...prev,
                    [envScope]: updated,
                  }));
                }}
              />
            </div>
          )}
        </section>
      ) : (
        <>
          {/* Website Live Preview Frame */}
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-zinc-300 tracking-tight">Website Preview</h2>
            <PreviewFrame url={appUrl} subDomain={project.subDomain} />
          </section>

          {/* Deployments History List */}
          <section className="space-y-4">
            <h2 className="text-sm font-semibold text-zinc-300 tracking-tight">
              Deployments ({deployments.length})
            </h2>

            {deployments.length > 0 ? (
              <div className="rounded-xl border border-zinc-800 bg-[#101014] overflow-hidden divide-y divide-zinc-800/60 font-mono text-xs">
                {deployments.map((dep, index) => {
                  // Sequential deployment number: total - index
                  const deploymentNumber = deployments.length - index;

                  return (
                    <div
                      key={dep.id}
                      onClick={() => navigate(`/deployment/${dep.id}`)}
                      className="flex flex-col sm:flex-row sm:items-center justify-between p-4 hover:bg-zinc-900/60 transition-colors cursor-pointer gap-3 group"
                    >
                      <div className="flex items-center gap-4">
                        <span className="text-zinc-500 font-bold shrink-0 w-24">
                          Deploy #{deploymentNumber}
                        </span>

                        <StatusBadge status={dep.status} />
                      </div>

                      <div className="flex items-center gap-4 text-zinc-500 text-[11px] justify-between sm:justify-end">
                        <div className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          <span>{new Date(dep.createdAt).toLocaleString()}</span>
                        </div>

                        <div className="flex items-center gap-1 text-zinc-400 group-hover:text-white transition-colors">
                          <span>View Logs</span>
                          <ChevronRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-zinc-800 p-8 text-center text-zinc-500 text-xs font-mono">
                No deployments recorded yet. Click "Deploy Now" to launch your first build.
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
