import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  GitBranch,
  FolderTree,
  Search,
  Check,
  Sparkles,
  Lock,
  Globe,
  AlertCircle,
  ChevronDown,
  FileJson,
  Info,
} from 'lucide-react';
import { useApi } from '../../../hooks/useApi';
import { useWizard } from '../WizardContext';
import DirectoryExplorer from './DirectoryExplorer';

export default function BranchAndRootStep() {
  const api = useApi();
  const { state, dispatch } = useWizard();

  const repo = state.selectedRepo;
  const repoId = repo?.repoId;

  const [branchesLoading, setBranchesLoading] = useState(false);
  const [branchesError, setBranchesError] = useState('');
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const [branchSearch, setBranchSearch] = useState('');
  const branchMenuRef = useRef(null);

  useEffect(() => {
    if (!branchMenuOpen) return;
    const handleClickOutside = (e) => {
      if (branchMenuRef.current && !branchMenuRef.current.contains(e.target)) {
        setBranchMenuOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setBranchMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [branchMenuOpen]);

  const [treeLoading, setTreeLoading] = useState(false);
  const [treeError, setTreeError] = useState('');

  // Load branches if not yet loaded for the selected repository
  const loadBranches = useCallback(async () => {
    if (!repoId) return;
    try {
      setBranchesLoading(true);
      setBranchesError('');
      const data = await api.fetchRepoBranches(repoId);
      dispatch({
        type: 'SET_BRANCHES_DATA',
        payload: {
          repoId,
          branches: data?.branches || [],
          defaultBranch: data?.defaultBranch || 'main',
          isPrivate: Boolean(data?.isPrivate),
        },
      });
    } catch (err) {
      setBranchesError(err.message || 'Failed to load repository branches');
    } finally {
      setBranchesLoading(false);
    }
  }, [api, dispatch, repoId]);

  useEffect(() => {
    if (!repoId) return;
    if (state.loadedBranchesForRepoId === String(repoId) && state.repoBranches.length > 0) {
      return;
    }
    loadBranches();
  }, [repoId, state.loadedBranchesForRepoId, state.repoBranches.length, loadBranches]);

  // Load directory tree + package.json locations whenever branch changes (skipping if already cached in state)
  const activeBranch = state.selectedBranch;
  const cacheKey = repoId && activeBranch ? `${repoId}:${activeBranch}` : '';

  const loadTreeAndPackages = useCallback(async () => {
    if (!repoId || !activeBranch) return;
    try {
      setTreeLoading(true);
      setTreeError('');
      const [treeData, packageData] = await Promise.all([
        api.fetchRepoTree(repoId, { branch: activeBranch }),
        api.detectRepoPackageJson(repoId, activeBranch),
      ]);
      dispatch({
        type: 'SET_TREE_AND_PACKAGES',
        payload: {
          cacheKey: `${repoId}:${activeBranch}`,
          treeData,
          packageData,
        },
      });
    } catch (err) {
      setTreeError(err.message || 'Failed to inspect repository directory structure');
    } finally {
      setTreeLoading(false);
    }
  }, [api, activeBranch, dispatch, repoId]);

  useEffect(() => {
    if (!cacheKey) return;
    if (state.loadedTreeForKey === cacheKey) return;
    loadTreeAndPackages();
  }, [cacheKey, state.loadedTreeForKey, loadTreeAndPackages]);

  const handleLoadLazyDirectory = async ({ path, treeSha }) => {
    if (!repoId || !activeBranch) return;
    const data = await api.fetchRepoTree(repoId, {
      branch: activeBranch,
      path,
      treeSha,
    });
    dispatch({
      type: 'MERGE_LAZY_TREE_ENTRIES',
      payload: {
        path,
        entries: data?.entries || [],
      },
    });
  };

  const filteredBranches = useMemo(() => {
    const q = branchSearch.trim().toLowerCase();
    if (!q) return state.repoBranches;
    return state.repoBranches.filter((b) => b.name.toLowerCase().includes(q));
  }, [state.repoBranches, branchSearch]);

  if (!repo) {
    return (
      <div className="rounded-lg border border-zinc-800 bg-[#101014] p-8 text-center text-xs text-zinc-400">
        Please select a repository in Step 1 first.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Repository & Branch Header Card */}
      <div className="rounded-lg border border-zinc-800 bg-[#101014] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800/80 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-white font-mono">{repo.fullName}</span>
              {state.loadedBranchesForRepoId === String(repoId) && (
                <span className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-mono text-zinc-300">
                  {state.repoIsPrivate ? (
                    <>
                      <Lock className="h-2.5 w-2.5 text-amber-400" />
                      Private
                    </>
                  ) : (
                    <>
                      <Globe className="h-2.5 w-2.5 text-zinc-400" />
                      Public
                    </>
                  )}
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-400">
              Select the Git branch and target root directory for this Tiny Vercel project.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs font-mono">
            <span className="text-zinc-500">Root:</span>
            <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-emerald-300 font-semibold">
              {state.selectedRootDirectory}
            </span>
          </div>
        </div>

        {/* Branch Selector */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          <div className="relative" ref={branchMenuRef}>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5">
                <GitBranch className="h-3.5 w-3.5 text-zinc-400" />
                Production Branch
              </span>
              {state.defaultBranch && (
                <span className="text-[11px] font-mono text-zinc-500">
                  Default: {state.defaultBranch}
                </span>
              )}
            </label>

            <button
              type="button"
              disabled={branchesLoading}
              onClick={() => setBranchMenuOpen((open) => !open)}
              className="w-full flex items-center justify-between gap-2 rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 hover:border-zinc-700 transition-colors"
            >
              <span className="flex items-center gap-2 font-mono truncate">
                <GitBranch className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
                <span>
                  {branchesLoading && !activeBranch
                    ? 'Loading branches...'
                    : activeBranch || state.defaultBranch || 'main'}
                </span>
                {activeBranch && activeBranch === state.defaultBranch && (
                  <span className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-300">
                    default
                  </span>
                )}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
            </button>

            {branchMenuOpen && (
              <div className="absolute left-0 right-0 z-20 mt-1.5 rounded-lg border border-zinc-700 bg-[#121216] shadow-2xl overflow-hidden">
                <div className="border-b border-zinc-800 p-2">
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="text"
                      value={branchSearch}
                      onChange={(e) => setBranchSearch(e.target.value)}
                      placeholder="Search branches..."
                      autoFocus
                      className="w-full rounded border border-zinc-800 bg-zinc-950 pl-8 pr-2.5 py-1.5 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-600"
                    />
                  </div>
                </div>

                <div className="max-h-56 overflow-y-auto divide-y divide-zinc-900">
                  {filteredBranches.length === 0 ? (
                    <div className="p-3 text-center text-xs text-zinc-500">
                      No branches match &ldquo;{branchSearch}&rdquo;.
                    </div>
                  ) : (
                    filteredBranches.map((branch) => {
                      const selected = branch.name === activeBranch;
                      return (
                        <button
                          key={branch.name}
                          type="button"
                          onClick={() => {
                            dispatch({ type: 'SELECT_BRANCH', payload: branch.name });
                            setBranchMenuOpen(false);
                            setBranchSearch('');
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                            selected ? 'bg-zinc-800 text-white' : 'text-zinc-300 hover:bg-zinc-900'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0 font-mono">
                            <Check
                              className={`h-3.5 w-3.5 shrink-0 ${
                                selected ? 'text-emerald-400 opacity-100' : 'opacity-0'
                              }`}
                            />
                            <span className="truncate">{branch.name}</span>
                          </div>
                          {branch.isDefault && (
                            <span className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-[10px] font-mono text-zinc-400 shrink-0">
                              default
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {branchesError && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded border border-rose-900/60 bg-rose-950/20 px-2.5 py-1.5 text-[11px] text-rose-300">
                <span className="flex items-center gap-1.5">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  {branchesError}
                </span>
                <button type="button" onClick={loadBranches} className="underline">
                  Retry
                </button>
              </div>
            )}
          </div>

          {/* Manual Root Path Preview */}
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5">
                <FolderTree className="h-3.5 w-3.5 text-zinc-400" />
                Selected Root Directory
              </span>
              <span className="text-[11px] font-mono text-zinc-500">Manual or detected</span>
            </label>
            <input
              type="text"
              value={state.selectedRootDirectory}
              onChange={(e) =>
                dispatch({ type: 'SELECT_ROOT_DIRECTORY', payload: e.target.value })
              }
              placeholder="/"
              className="w-full rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-mono text-zinc-100 focus:outline-none focus:border-zinc-600 transition-colors"
            />
          </div>
        </div>
      </div>

      {/* Automatic package.json Detection Panel */}
      <div className="rounded-lg border border-zinc-800 bg-[#101014] p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileJson className="h-4 w-4 text-emerald-400" />
            <h2 className="text-xs font-semibold text-white">
              Detected <code className="font-mono">package.json</code> Locations
            </h2>
          </div>

          <span className="text-[11px] text-zinc-500">
            Click a suggestion to select it, or browse folders manually below.
          </span>
        </div>

        {treeLoading ? (
          <div className="flex flex-wrap gap-2 animate-pulse">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 w-44 rounded-md bg-zinc-900" />
            ))}
          </div>
        ) : state.detectedPackages.length === 0 ? (
          <div className="rounded-md border border-zinc-800/80 bg-zinc-950/60 px-3.5 py-2.5 text-xs text-zinc-400">
            No <code className="font-mono text-zinc-300">package.json</code> files were detected automatically on{' '}
            <code className="font-mono text-zinc-300">{activeBranch || 'this branch'}</code>. You can still select{' '}
            <code className="font-mono text-zinc-300">/</code> or any folder manually below.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {state.detectedPackages.map((item) => {
              const isChosen = state.selectedRootDirectory === item.directory;
              return (
                <button
                  key={item.filePath}
                  type="button"
                  onClick={() => dispatch({ type: 'SELECT_ROOT_DIRECTORY', payload: item.directory })}
                  className={`text-left rounded-md border p-3 transition-colors space-y-1 ${
                    isChosen
                      ? 'border-emerald-500/60 bg-emerald-500/10'
                      : 'border-zinc-800 bg-zinc-950/70 hover:border-zinc-700 hover:bg-zinc-900/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-semibold text-white truncate">
                      {item.directory}
                    </span>
                    {item.recommended && (
                      <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300 shrink-0">
                        <Sparkles className="h-2.5 w-2.5" />
                        Recommended
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-400 truncate" title={item.reason}>
                    {item.filePath}
                  </p>
                </button>
              );
            })}
          </div>
        )}

        {(state.partialPackageScan || state.repoTree.truncated) && (
          <div className="flex items-center gap-2 rounded border border-zinc-800 bg-zinc-950 px-3 py-2 text-[11px] text-zinc-400">
            <Info className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
            <span>
              Large repository detected (GitHub truncated the full tree). Showing top-level and shallow monorepo{' '}
              <code className="font-mono">package.json</code> scans—expand folders below to explore deeper paths on demand.
            </span>
          </div>
        )}
      </div>

      {/* Interactive Repository Directory Browser */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-zinc-300">Repository File Explorer</span>
          {state.repoTree.commitSha && (
            <span className="font-mono text-[11px] text-zinc-500">
              commit {state.repoTree.commitSha.slice(0, 7)}
            </span>
          )}
        </div>

        <DirectoryExplorer
          entries={state.repoTree.entries}
          truncated={state.repoTree.truncated}
          loadedPaths={state.repoTree.loadedPaths}
          selectedRoot={state.selectedRootDirectory}
          onSelectRoot={(dirPath) => dispatch({ type: 'SELECT_ROOT_DIRECTORY', payload: dirPath })}
          onLoadDirectory={handleLoadLazyDirectory}
          loading={treeLoading}
          error={treeError}
          onRetry={loadTreeAndPackages}
          empty={state.repoTree.empty}
        />
      </div>
    </div>
  );
}
