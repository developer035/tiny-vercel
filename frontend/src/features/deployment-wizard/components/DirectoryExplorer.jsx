import React, { useMemo, useState, useEffect } from 'react';
import {
  Folder,
  FolderOpen,
  FileCode2,
  FileJson,
  FileText,
  ChevronRight,
  ChevronDown,
  ArrowUp,
  Search,
  Check,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import {
  buildNestedTree,
  findTreeNode,
  getAncestorDirectories,
  getBreadcrumbs,
  getParentDirectory,
  normalizeDirectoryPath,
} from '../treeUtils';

function renderFileIcon(fileName) {
  const lower = fileName.toLowerCase();
  if (lower === 'package.json') {
    return <FileJson className="h-3.5 w-3.5 text-emerald-400 shrink-0" />;
  }
  if (/\.(js|jsx|ts|tsx|mjs|cjs|vue|svelte)$/.test(lower)) {
    return <FileCode2 className="h-3.5 w-3.5 text-zinc-400 shrink-0" />;
  }
  return <FileText className="h-3.5 w-3.5 text-zinc-500 shrink-0" />;
}

export default function DirectoryExplorer({
  entries = [],
  truncated = false,
  loadedPaths = ['/'],
  selectedRoot = '/',
  onSelectRoot,
  onLoadDirectory,
  loading = false,
  error = '',
  onRetry,
  empty = false,
}) {
  const [currentBrowseDir, setCurrentBrowseDir] = useState('/');
  const [expandedDirs, setExpandedDirs] = useState(() => new Set(['/']));
  const [loadingPaths, setLoadingPaths] = useState(() => new Set());
  const [searchQuery, setSearchQuery] = useState('');

  // Auto-expand ancestor folders whenever root directory changes (e.g. clicking a package.json chip)
  useEffect(() => {
    const normalized = normalizeDirectoryPath(selectedRoot);
    setExpandedDirs((prev) => {
      const next = new Set(prev);
      for (const ancestor of getAncestorDirectories(normalized)) {
        next.add(ancestor);
      }
      return next;
    });
  }, [selectedRoot]);

  const nestedRoot = useMemo(() => buildNestedTree(entries), [entries]);
  const breadcrumbs = useMemo(() => getBreadcrumbs(currentBrowseDir), [currentBrowseDir]);
  const parentDir = useMemo(() => getParentDirectory(currentBrowseDir), [currentBrowseDir]);

  useEffect(() => {
    if (currentBrowseDir !== '/' && !findTreeNode(nestedRoot, currentBrowseDir)) {
      setCurrentBrowseDir('/');
    }
  }, [nestedRoot, currentBrowseDir]);

  const activeBrowseNode = useMemo(() => {
    const found = findTreeNode(nestedRoot, currentBrowseDir);
    return found || nestedRoot;
  }, [nestedRoot, currentBrowseDir]);

  const ensureDirectoryLoaded = async (dirNode) => {
    if (!truncated || !dirNode || dirNode.path === '/') return;
    if (loadedPaths.includes(dirNode.path)) return;
    if (typeof onLoadDirectory !== 'function') return;

    try {
      setLoadingPaths((prev) => new Set(prev).add(dirNode.path));
      await onLoadDirectory({ path: dirNode.path, treeSha: dirNode.sha || undefined });
    } finally {
      setLoadingPaths((prev) => {
        const next = new Set(prev);
        next.delete(dirNode.path);
        return next;
      });
    }
  };

  const handleToggleExpand = async (node) => {
    const willExpand = !expandedDirs.has(node.path);
    setExpandedDirs((prev) => {
      const next = new Set(prev);
      if (willExpand) {
        next.add(node.path);
      } else {
        next.delete(node.path);
      }
      return next;
    });

    if (willExpand) {
      await ensureDirectoryLoaded(node);
    }
  };

  const handleBrowseInto = async (node) => {
    setCurrentBrowseDir(node.path);
    setExpandedDirs((prev) => new Set(prev).add(node.path));
    await ensureDirectoryLoaded(node);
  };

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    return entries
      .filter((entry) => entry.path.toLowerCase().includes(q))
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'tree' ? -1 : 1;
        return a.path.localeCompare(b.path);
      });
  }, [entries, searchQuery]);

  const renderTreeNodes = (nodes, depth = 0) => {
    return nodes.map((node) => {
      if (node.type === 'tree') {
        const isExpanded = expandedDirs.has(node.path);
        const isSelected = normalizeDirectoryPath(selectedRoot) === node.path;
        const isLoadingChildren = loadingPaths.has(node.path);

        return (
          <div key={node.path}>
            <div
              className={`group flex items-center justify-between gap-2 px-3 py-1.5 text-xs transition-colors border-l-2 ${
                isSelected
                  ? 'border-emerald-400 bg-emerald-500/10 text-white'
                  : 'border-transparent hover:bg-zinc-900/70 text-zinc-200'
              }`}
              style={{ paddingLeft: `${12 + depth * 18}px` }}
            >
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => handleToggleExpand(node)}
                  className="p-0.5 rounded text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
                  aria-label={isExpanded ? `Collapse ${node.name}` : `Expand ${node.name}`}
                >
                  {isLoadingChildren ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-400" />
                  ) : isExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleBrowseInto(node)}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left"
                  title={`Open folder ${node.path}`}
                >
                  {isExpanded ? (
                    <FolderOpen className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                  ) : (
                    <Folder className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                  )}
                  <span className="font-mono truncate">{node.name}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => onSelectRoot(node.path)}
                className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors shrink-0 ${
                  isSelected
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'opacity-80 sm:opacity-0 sm:group-hover:opacity-100 border border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white hover:border-zinc-500'
                }`}
              >
                {isSelected ? (
                  <span className="inline-flex items-center gap-1">
                    <Check className="h-3 w-3" /> Selected
                  </span>
                ) : (
                  'Select Root'
                )}
              </button>
            </div>

            {isExpanded && node.children?.length > 0 && (
              <div>{renderTreeNodes(node.children, depth + 1)}</div>
            )}

            {isExpanded && node.children?.length === 0 && !isLoadingChildren && (
              <div
                className="py-1 text-[11px] font-mono text-zinc-600 italic"
                style={{ paddingLeft: `${34 + depth * 18}px` }}
              >
                {truncated && !loadedPaths.includes(node.path) ? 'Click chevron to load...' : '(empty folder)'}
              </div>
            )}
          </div>
        );
      }

      return (
        <div
          key={node.path}
          className="flex items-center justify-between gap-2 px-3 py-1 text-xs text-zinc-400"
          style={{ paddingLeft: `${32 + depth * 18}px` }}
        >
          <div className="flex items-center gap-2 min-w-0">
            {renderFileIcon(node.name)}
            <span
              className={`font-mono truncate ${
                node.name.toLowerCase() === 'package.json' ? 'text-emerald-300 font-medium' : ''
              }`}
            >
              {node.name}
            </span>
          </div>
          {node.name.toLowerCase() === 'package.json' && (
            <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-mono text-emerald-300 shrink-0">
              package.json
            </span>
          )}
        </div>
      );
    });
  };

  const displayedNodes = activeBrowseNode?.children || [];

  return (
    <div className="rounded-lg border border-zinc-800 bg-[#0d0d10] overflow-hidden">
      {/* Explorer Toolbar: Breadcrumbs & Parent Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-zinc-800 bg-[#111115] px-3.5 py-2.5">
        <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
          <button
            type="button"
            disabled={!parentDir}
            onClick={() => parentDir && setCurrentBrowseDir(parentDir)}
            className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] font-mono text-zinc-300 hover:bg-zinc-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            title="Navigate up one directory"
          >
            <ArrowUp className="h-3 w-3" />
            <span>Up</span>
          </button>

          <nav aria-label="Directory breadcrumbs" className="flex items-center gap-1 text-xs font-mono flex-wrap">
            {breadcrumbs.map((crumb, idx) => (
              <React.Fragment key={crumb.path}>
                {idx > 0 && <span className="text-zinc-600">/</span>}
                <button
                  type="button"
                  onClick={() => setCurrentBrowseDir(crumb.path)}
                  className={`rounded px-1.5 py-0.5 transition-colors ${
                    crumb.path === currentBrowseDir
                      ? 'bg-zinc-800 text-white font-semibold'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                  }`}
                >
                  {crumb.label === '/' ? 'root (/)' : crumb.label}
                </button>
              </React.Fragment>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="relative">
            <Search className="h-3 w-3 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter files or folders..."
              className="w-44 sm:w-52 rounded border border-zinc-800 bg-zinc-950 pl-7 pr-2.5 py-1 text-[11px] text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-600"
            />
          </div>

          <button
            type="button"
            onClick={() => onSelectRoot(currentBrowseDir)}
            className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800 transition-colors"
          >
            Use {currentBrowseDir === '/' ? '/' : currentBrowseDir}
          </button>
        </div>
      </div>

      {/* Explorer Body */}
      {loading ? (
        <div className="p-4 space-y-2.5 animate-pulse">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-6 rounded bg-zinc-900/90" />
          ))}
        </div>
      ) : error ? (
        <div className="p-6 text-xs text-rose-300 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="rounded border border-rose-800 px-2.5 py-1 text-[11px] hover:bg-rose-900/30"
            >
              Retry
            </button>
          )}
        </div>
      ) : empty ? (
        <div className="p-8 text-center text-xs text-zinc-500">
          This repository or branch currently has no files or commits.
        </div>
      ) : (
        <div className="max-h-[400px] overflow-y-auto py-1.5 divide-y divide-zinc-900/60">
          {/* Explicit Repository Root Selection Row */}
          {!searchMatches && (
            <div
              className={`flex items-center justify-between gap-2 px-3 py-2 text-xs border-l-2 ${
                normalizeDirectoryPath(selectedRoot) === '/'
                  ? 'border-emerald-400 bg-emerald-500/10 text-white'
                  : 'border-transparent hover:bg-zinc-900/60 text-zinc-200'
              }`}
            >
              <button
                type="button"
                onClick={() => setCurrentBrowseDir('/')}
                className="flex items-center gap-2 font-mono text-left min-w-0"
              >
                <FolderOpen className="h-3.5 w-3.5 text-zinc-300 shrink-0" />
                <span>/ (Repository Root)</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectRoot('/')}
                className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  normalizeDirectoryPath(selectedRoot) === '/'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'border border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white'
                }`}
              >
                {normalizeDirectoryPath(selectedRoot) === '/' ? 'Selected' : 'Select Root'}
              </button>
            </div>
          )}

          {/* Filtered Search Mode vs Nested Tree Mode */}
          {searchMatches ? (
            searchMatches.length === 0 ? (
              <div className="p-6 text-center text-xs text-zinc-500">
                No loaded entries match &ldquo;{searchQuery.trim()}&rdquo;.
              </div>
            ) : (
              <div>
                {searchMatches.map((entry) => {
                  const dirTarget = entry.type === 'tree' ? `/${entry.path}` : entry.directory;
                  const isSelected = normalizeDirectoryPath(selectedRoot) === dirTarget;
                  return (
                    <div
                      key={entry.path}
                      className="flex items-center justify-between gap-2 px-3.5 py-1.5 text-xs hover:bg-zinc-900/60"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {entry.type === 'tree' ? (
                          <Folder className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                        ) : (
                          renderFileIcon(entry.name)
                        )}
                        <span className="font-mono text-zinc-200 truncate">/{entry.path}</span>
                      </div>
                      {entry.type === 'tree' && (
                        <button
                          type="button"
                          onClick={() => onSelectRoot(`/${entry.path}`)}
                          className={`rounded px-2 py-0.5 text-[11px] shrink-0 ${
                            isSelected
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : 'border border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white'
                          }`}
                        >
                          {isSelected ? 'Selected' : 'Select Root'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : displayedNodes.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500">
              No files inside this folder.
            </div>
          ) : (
            <div>{renderTreeNodes(displayedNodes, 0)}</div>
          )}
        </div>
      )}
    </div>
  );
}
