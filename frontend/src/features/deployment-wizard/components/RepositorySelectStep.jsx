import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Search,
  RefreshCw,
  ExternalLink,
  Check,
  AlertCircle,
  GitBranch,
  Layers,
  Clock,
  ShieldCheck,
  KeyRound,
  FolderGit2,
} from 'lucide-react';
import GithubIcon from '../../../components/GithubIcon';
import { useApi } from '../../../hooks/useApi';
import { timeAgo } from '../../../utils/formatters';
import { useWizard } from '../WizardContext';

const CALLBACK_MESSAGE_TYPE = 'TINY_VERCEL_GITHUB_CALLBACK';

export default function RepositorySelectStep() {
  const api = useApi();
  const location = useLocation();
  const navigate = useNavigate();
  const { state, dispatch } = useWizard();

  const [repos, setRepos] = useState([]);
  const [meta, setMeta] = useState({
    authMode: 'github_oauth',
    githubUsername: null,
    githubConfigured: true,
    installUrl: '',
    oauthAuthorizeUrl: '',
    installations: [],
  });

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [linkingCallback, setLinkingCallback] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const wizardRedirectUri = useMemo(
    () => `${window.location.origin}/new`,
    []
  );

  const applyRepositoryPayload = useCallback((data) => {
    if (!data) return;
    setRepos(Array.isArray(data.repositories) ? data.repositories : []);
    setMeta({
      authMode: data.authMode || 'github_oauth',
      githubUsername: data.githubUsername || null,
      githubConfigured: data.githubConfigured !== false,
      installUrl: data.installUrl || '',
      oauthAuthorizeUrl: data.oauthAuthorizeUrl || '',
      installations: Array.isArray(data.installations) ? data.installations : [],
    });
  }, []);

  const loadRepositoriesFromDb = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const data = await api.fetchGithubRepositories(wizardRedirectUri);
      applyRepositoryPayload(data);
    } catch (err) {
      setError(err.message || 'Failed to load repositories from database');
    } finally {
      setLoading(false);
    }
  }, [api, applyRepositoryPayload, wizardRedirectUri]);

  const handleLinkCallback = useCallback(
    async ({ installationId, code }) => {
      try {
        setLinkingCallback(true);
        setError('');
        const data = await api.linkGithubInstallation({
          installationId,
          code,
          redirectUri: wizardRedirectUri,
        });
        applyRepositoryPayload(data);
      } catch (err) {
        setError(err.message || 'Failed to authorize GitHub App installation');
      } finally {
        setLinkingCallback(false);
        setLoading(false);
      }
    },
    [api, applyRepositoryPayload, wizardRedirectUri]
  );

  // Initial load & callback param processing (supports popup postMessage OR full redirect)
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const installationId = params.get('installation_id');
    const code = params.get('code');
    const setupAction = params.get('setup_action');

    if (installationId || code) {
      if (window.opener && window.opener !== window) {
        window.opener.postMessage(
          {
            type: CALLBACK_MESSAGE_TYPE,
            installationId,
            code,
            setupAction,
          },
          window.location.origin
        );
        window.close();
        return;
      }

      navigate('/new', { replace: true });
      handleLinkCallback({ installationId, code });
      return;
    }

    if (setupAction === 'request') {
      if (window.opener && window.opener !== window) {
        window.opener.postMessage({ type: CALLBACK_MESSAGE_TYPE, setupAction }, window.location.origin);
        window.close();
        return;
      }
      navigate('/new', { replace: true });
      setError('Installation request sent to your GitHub organization admin. Once approved, click Refresh Repositories.');
    }

    loadRepositoriesFromDb();
  }, [location.search, navigate, handleLinkCallback, loadRepositoriesFromDb]);

  // Listen for authorization callbacks arriving from popup windows
  useEffect(() => {
    const onMessage = (event) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type !== CALLBACK_MESSAGE_TYPE) return;

      const { installationId, code, setupAction } = event.data;
      if (installationId || code) {
        handleLinkCallback({ installationId, code });
      } else if (setupAction === 'request') {
        setError('Installation request sent to your GitHub organization admin. Once approved, click Refresh Repositories.');
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [handleLinkCallback]);

  const handleRefresh = async () => {
    try {
      setRefreshing(true);
      setError('');
      const data = await api.refreshGithubRepositories(wizardRedirectUri);
      applyRepositoryPayload(data);
    } catch (err) {
      setError(err.message || 'Failed to refresh repositories from GitHub');
    } finally {
      setRefreshing(false);
    }
  };

  const openAuthorizeWindow = (targetUrl) => {
    if (!targetUrl) return;
    const width = 980;
    const height = 740;
    const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
    const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
    const popup = window.open(
      targetUrl,
      'tiny-vercel-github-authorize',
      `width=${width},height=${height},left=${left},top=${top},noopener=false`
    );

    if (!popup) {
      // Fallback to same-tab redirect when popup blockers prevent opening a new window
      window.location.href = targetUrl;
    }
  };

  const filteredRepos = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return repos;
    return repos.filter(
      (repo) =>
        repo.fullName.toLowerCase().includes(query) ||
        repo.name.toLowerCase().includes(query) ||
        repo.owner.toLowerCase().includes(query) ||
        repo.importedProjects?.some((p) => p.name.toLowerCase().includes(query))
    );
  }, [repos, search]);

  const primaryConfigureUrl =
    meta.installations.length === 1
      ? meta.installations[0].configureUrl
      : meta.installUrl;

  const isBusy = loading || refreshing || linkingCallback;

  return (
    <div className="space-y-5">
      {/* GitHub Connection & Authorization Banner */}
      <div className="rounded-lg border border-zinc-800 bg-[#101014] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-200">
            <GithubIcon className="h-4 w-4" />
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-white">GitHub App Integration</span>
              {meta.authMode === 'clerk_github' ? (
                <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                  <ShieldCheck className="h-3 w-3" />
                  Auto-authorized ({meta.githubUsername ? `@${meta.githubUsername}` : 'GitHub account'})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                  <KeyRound className="h-3 w-3" />
                  OAuth authorization required
                </span>
              )}
            </div>

            <p className="text-xs text-zinc-400">
              {meta.authMode === 'clerk_github'
                ? 'Your GitHub login is verified automatically. Open GitHub to authorize or adjust repository access.'
                : 'Signed in via Google or Email. Authorize with GitHub in the popup window to connect your installations and private repositories.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {meta.authMode === 'github_oauth' && meta.oauthAuthorizeUrl && (
            <button
              type="button"
              onClick={() => openAuthorizeWindow(meta.oauthAuthorizeUrl)}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>Authorize GitHub</span>
              <ExternalLink className="h-3 w-3 text-zinc-500" />
            </button>
          )}

          {primaryConfigureUrl ? (
            <button
              type="button"
              onClick={() => openAuthorizeWindow(primaryConfigureUrl)}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors"
            >
              <GithubIcon className="h-3.5 w-3.5" />
              <span>
                {meta.installations.length > 0 ? 'Configure Repositories' : 'Install & Authorize App'}
              </span>
              <ExternalLink className="h-3 w-3 text-zinc-500" />
            </button>
          ) : null}

          {meta.installations.length > 1 && meta.installUrl && (
            <button
              type="button"
              onClick={() => openAuthorizeWindow(meta.installUrl)}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-900 transition-colors"
            >
              <span>Add Account / Org</span>
              <ExternalLink className="h-3 w-3 text-zinc-500" />
            </button>
          )}
        </div>
      </div>

      {!meta.githubConfigured && (
        <div className="rounded-lg border border-amber-900/60 bg-amber-950/20 px-4 py-3 text-xs text-amber-300 flex items-center gap-2.5">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>
            GitHub App environment credentials (<code className="font-mono">GITHUB_APP_ID</code>,{' '}
            <code className="font-mono">GITHUB_APP_PRIVATE_KEY</code>) are not configured on{' '}
            <code className="font-mono">api-server</code> yet. Database repository listing still works below.
          </span>
        </div>
      )}

      {/* Search & Explicit Refresh Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search synced repositories by owner/name or linked project..."
            className="w-full rounded-md border border-zinc-800 bg-[#101013] pl-9 pr-3.5 py-2 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-600 transition-colors"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isBusy}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50 transition-colors shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing || linkingCallback ? 'animate-spin' : ''}`} />
            <span>{linkingCallback ? 'Syncing Install...' : refreshing ? 'Refreshing...' : 'Refresh Repositories'}</span>
          </button>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="rounded-lg border border-rose-900/60 bg-rose-950/20 p-3.5 flex items-center justify-between gap-3 text-xs text-rose-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadRepositoriesFromDb}
            className="rounded border border-rose-800/70 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-rose-900/40 transition-colors shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Repository List Container */}
      <div className="rounded-lg border border-zinc-800 bg-[#0d0d10] overflow-hidden">
        <div className="flex items-center justify-between border-b border-zinc-800/80 bg-[#111115] px-4 py-2.5 text-[11px] font-mono text-zinc-500">
          <span>SYNCED GITHUB APP REPOSITORIES ({filteredRepos.length})</span>
          <span>SOURCE: DATABASE</span>
        </div>

        {loading || linkingCallback ? (
          <div className="divide-y divide-zinc-800/70">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="flex items-center justify-between px-4 py-3.5 animate-pulse">
                <div className="flex items-center gap-3">
                  <div className="h-4 w-4 rounded-full bg-zinc-800" />
                  <div className="space-y-1.5">
                    <div className="h-3.5 w-44 rounded bg-zinc-800" />
                    <div className="h-2.5 w-28 rounded bg-zinc-900" />
                  </div>
                </div>
                <div className="h-6 w-20 rounded bg-zinc-800/80" />
              </div>
            ))}
          </div>
        ) : filteredRepos.length === 0 ? (
          <div className="p-10 text-center flex flex-col items-center justify-center">
            <FolderGit2 className="h-9 w-9 text-zinc-600 mb-3" />
            <h3 className="text-sm font-medium text-zinc-200">
              {search.trim()
                ? 'No matching repositories found'
                : 'No GitHub App repositories synced yet'}
            </h3>
            <p className="text-xs text-zinc-500 mt-1 max-w-md">
              {search.trim()
                ? `No repositories matched "${search.trim()}". Clear the search query or click Refresh Repositories.`
                : meta.installations.length > 0
                  ? 'Your GitHub App is linked. Grant repository access on GitHub and click Refresh Repositories.'
                  : 'Install and authorize the Tiny Vercel GitHub App to select public or private repositories to import.'}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {search.trim() ? (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 transition-colors"
                >
                  Clear Search
                </button>
              ) : (
                <>
                  {primaryConfigureUrl && (
                    <button
                      type="button"
                      onClick={() => openAuthorizeWindow(primaryConfigureUrl)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-white px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-zinc-200 transition-colors"
                    >
                      <GithubIcon className="h-3.5 w-3.5" />
                      <span>Authorize & Select Repositories</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleRefresh}
                    className="inline-flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 transition-colors"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Refresh from GitHub</span>
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/70">
            {filteredRepos.map((repo) => {
              const isSelected = state.selectedRepo?.repoId === repo.repoId;
              const importedCount = repo.importedCount || 0;

              return (
                <button
                  key={repo.repoId}
                  type="button"
                  onClick={() =>
                    dispatch({ type: 'SELECT_REPO', payload: isSelected ? null : repo })
                  }
                  title={isSelected ? 'Click to deselect repository' : 'Click to select repository'}
                  className={`group w-full text-left px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                    isSelected
                      ? 'bg-zinc-800/60 hover:bg-zinc-800/80'
                      : 'hover:bg-zinc-900/70'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        isSelected
                          ? 'border-white bg-white text-black'
                          : 'border-zinc-700 bg-zinc-950'
                      }`}
                    >
                      {isSelected && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                    </span>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-mono text-zinc-400">{repo.owner}/</span>
                        <span className="text-xs font-semibold text-white truncate">
                          {repo.name}
                        </span>

                        {importedCount > 0 && (
                          <span
                            className="inline-flex items-center gap-1 rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-mono text-cyan-300"
                            title="Already imported into Tiny Vercel — selectable again for monorepo subdirectories"
                          >
                            <Layers className="h-2.5 w-2.5" />
                            Already imported ({importedCount})
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-500 font-mono">
                        <span className="inline-flex items-center gap-1">
                          <GitBranch className="h-3 w-3" />
                          {repo.defaultBranchFallback || 'main'}
                        </span>
                        {repo.latestCommitSha && (
                          <span>HEAD {repo.latestCommitSha.slice(0, 7)}</span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {timeAgo(repo.pushedAt || repo.updatedAt)}
                        </span>
                        {importedCount > 0 && (
                          <span className="text-zinc-400 truncate max-w-[260px]">
                            Projects: {repo.importedProjects.map((p) => p.name).join(', ')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                    <span
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        isSelected
                          ? 'border-white bg-white text-black group-hover:border-zinc-500 group-hover:bg-zinc-900 group-hover:text-zinc-200'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300'
                      }`}
                    >
                      {isSelected ? (
                        <>
                          <span className="group-hover:hidden">Selected</span>
                          <span className="hidden group-hover:inline">Deselect</span>
                        </>
                      ) : importedCount > 0 ? (
                        'Import Another'
                      ) : (
                        'Select'
                      )}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
