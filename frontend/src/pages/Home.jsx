import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Plus, FolderGit2, Search, RefreshCw, AlertCircle } from 'lucide-react';
import ProjectCard from '../components/ProjectCard';
import ServerError from '../components/errors/ServerError';
import {
  isDeploymentActive,
  canTransitionStatus,
} from '../api';
import { useApi } from '../hooks/useApi';
import { subscribeToDeploymentStatus } from '../socket';
import { getProjectRepoLabel } from '../utils/formatters';

export default function Home() {
  const api = useApi();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');

  const loadProjects = async (silent = false) => {
    const isSilent = silent === true;
    try {
      if (!isSilent) setLoading(true);
      setError(null);
      const data = await api.fetchProjects();
      setProjects(data);
    } catch (err) {
      if (!isSilent) {
        setError({
          message: err?.message || 'Failed to load projects',
          status: err?.status || (err?.name === 'TypeError' ? 503 : 500),
        });
      }
    } finally {
      if (!isSilent) setLoading(false);
    }
  };

  useEffect(() => {
    loadProjects();
  }, []);

  // Real-time deployment status updates across all project cards
  useEffect(() => {
    const unsubscribe = subscribeToDeploymentStatus(({ deploymentId, project: slug, projectId, status }) => {
      setProjects((prev) =>
        prev.map((proj) => {
          const deps = proj.Deployment || [];
          const matches =
            (projectId && proj.id === projectId) ||
            (slug && proj.subDomain === slug) ||
            deps.some((d) => d.id === deploymentId);
          if (!matches) return proj;

          const exists = deps.some((d) => d.id === deploymentId);
          if (exists) {
            return {
              ...proj,
              Deployment: deps.map((d) =>
                d.id === deploymentId && canTransitionStatus(d.status, status)
                  ? { ...d, status }
                  : d
              ),
            };
          }

          return {
            ...proj,
            Deployment: [{ id: deploymentId, status, createdAt: new Date().toISOString() }, ...deps],
          };
        })
      );
    });

    return unsubscribe;
  }, []);

  // Conditional polling while any project's latest deployment is still queued or building
  const hasActiveDeployments = projects.some((p) => isDeploymentActive(p.Deployment?.[0]?.status));
  useEffect(() => {
    if (!hasActiveDeployments) return;
    const timer = setInterval(() => {
      loadProjects(true);
    }, 5000);
    if (error && projects.length === 0) {
    return (
      <ServerError
        status={error.status}
        message={error.message}
        onRetry={() => loadProjects()}
        fullScreen={false}
      />
    );
  }

  return () => clearInterval(timer);
  }, [hasActiveDeployments]);

  const filteredProjects = projects.filter((p) => {
    const q = search.toLowerCase();
    if (error && projects.length === 0) {
    return (
      <ServerError
        status={error.status}
        message={error.message}
        onRetry={() => loadProjects()}
        fullScreen={false}
      />
    );
  }

  return (
      p.name.toLowerCase().includes(q) ||
      getProjectRepoLabel(p).toLowerCase().includes(q) ||
      p.subDomain.toLowerCase().includes(q)
    );
  });

  if (error && projects.length === 0) {
    return (
      <ServerError
        status={error.status}
        message={error.message}
        onRetry={() => loadProjects()}
        fullScreen={false}
      />
    );
  }

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Projects</h1>
          <p className="text-sm text-zinc-400 mt-1">
            Manage your Git repositories, view deployments, and monitor builds.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={loadProjects}
            className="p-2 rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
            title="Refresh projects"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <Link
            to="/new"
            className="flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200 transition-colors shadow-sm"
          >
            <Plus className="h-4 w-4" />
            New Project
          </Link>
        </div>
      </div>

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
        <input
          type="text"
          placeholder="Search projects by name, repo, or slug..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-lg border border-zinc-800 bg-[#121215] pl-9 pr-4 py-2 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-700 transition-colors"
        />
      </div>

      {/* Projects Grid */}
      {error && (
        <div className="rounded-lg border border-rose-950/50 bg-rose-950/20 p-4 flex items-center gap-3 text-rose-400 text-xs">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error.message || error}</span>
        </div>
      )}

      {loading && projects.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-40 rounded-xl border border-zinc-800/60 bg-zinc-900/40 animate-pulse"
            />
          ))}
        </div>
      ) : filteredProjects.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredProjects.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-zinc-800 p-12 text-center flex flex-col items-center justify-center">
          <FolderGit2 className="h-10 w-10 text-zinc-600 mb-3" />
          <h3 className="text-sm font-semibold text-zinc-300">No projects found</h3>
          <p className="text-xs text-zinc-500 mt-1 max-w-sm">
            {search
              ? 'No projects match your search query.'
              : 'Create your first project by connecting a GitHub repository via your GitHub App.'}
          </p>
          {!search && (
            <Link
              to="/new"
              className="mt-4 flex items-center gap-1.5 rounded-md bg-zinc-800 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              New Project
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
