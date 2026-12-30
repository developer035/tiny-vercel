import { CONFIG } from './config';

const BASE = CONFIG.API_BASE_URL;

async function parseJsonSafe(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function extractErrorMessage(data, fallback) {
  if (!data) return fallback;
  return data.error?.[0]?.message || data.message || data.error || fallback;
}

function buildApiError(res, data, fallback) {
  const err = new Error(extractErrorMessage(data, fallback));
  err.status = res.status;
  err.field = data?.field || null;
  err.existingProject = data?.data?.existingProject || null;
  return err;
}

/**
 * Creates an authenticated API client that attaches Clerk session Bearer JWTs.
 */
export function createApiClient(getToken) {
  async function authFetch(path, options = {}) {
    const token = typeof getToken === 'function' ? await getToken() : null;
    return fetch(`${BASE}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
  }

  async function requestJson(path, options, fallbackMessage) {
    const res = await authFetch(path, options);
    const data = await parseJsonSafe(res);
    if (!res.ok) {
      throw buildApiError(res, data, fallbackMessage(res.status));
    }
    return data;
  }

  return {
    async fetchProjects() {
      const data = await requestJson(
        '/projects',
        undefined,
        (status) => `Failed to fetch projects (${status})`
      );
      return data?.data?.projects || [];
    },

    async fetchProject(id) {
      const data = await requestJson(
        `/project/${id}`,
        undefined,
        (status) => `Failed to fetch project (${status})`
      );
      return data?.data?.project || null;
    },

    async createProject(payload) {
      const data = await requestJson(
        '/project',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        () => 'Failed to create project'
      );
      return data?.data;
    },

    async generateSubdomain() {
      const data = await requestJson(
        '/slug/generate',
        undefined,
        () => 'Failed to generate subdomain'
      );
      return data?.data?.subDomain || '';
    },

    async triggerDeploy(projectId) {
      const data = await requestJson(
        '/deploy',
        {
          method: 'POST',
          body: JSON.stringify({ projectId }),
        },
        () => 'Failed to trigger deployment'
      );
      return data?.data;
    },

    async fetchDeployment(id) {
      const data = await requestJson(
        `/deployment/${id}`,
        undefined,
        (status) => `Failed to fetch deployment (${status})`
      );
      return data?.data?.deployment || null;
    },

    async cancelDeployment(id) {
      const data = await requestJson(
        `/deployment/${encodeURIComponent(id)}/cancel`,
        { method: 'POST' },
        (status) => `Failed to cancel deployment (${status})`
      );
      return data?.data;
    },

    async fetchDeploymentLogs(deploymentId, limit = 1500) {
      const res = await authFetch(`/logs/${deploymentId}?limit=${limit}`);
      if (!res.ok) {
        // If ClickHouse endpoint is inactive or forbidden, fail gracefully with empty list
        return [];
      }
      const data = await parseJsonSafe(res);
      return data?.logs || [];
    },

    async fetchGithubInstallations(redirectUri) {
      const qs = redirectUri ? `?redirectUri=${encodeURIComponent(redirectUri)}` : '';
      const data = await requestJson(
        `/api/github/installations${qs}`,
        undefined,
        (status) => `Failed to load GitHub connection (${status})`
      );
      return data?.data;
    },

    async linkGithubInstallation({ installationId, code, redirectUri }) {
      const data = await requestJson(
        '/api/github/installations/callback',
        {
          method: 'POST',
          body: JSON.stringify({ installationId, code, redirectUri }),
        },
        (status) => `Failed to link GitHub installation (${status})`
      );
      return data?.data;
    },

    async fetchGithubRepositories(redirectUri) {
      const qs = redirectUri ? `?redirectUri=${encodeURIComponent(redirectUri)}` : '';
      const data = await requestJson(
        `/api/github/repositories${qs}`,
        undefined,
        (status) => `Failed to fetch repositories (${status})`
      );
      return data?.data;
    },

    async refreshGithubRepositories(redirectUri) {
      const data = await requestJson(
        '/api/github/repositories/refresh',
        {
          method: 'POST',
          body: JSON.stringify({ redirectUri }),
        },
        (status) => `Failed to refresh repositories (${status})`
      );
      return data?.data;
    },

    async fetchRepoBranches(repoId) {
      const data = await requestJson(
        `/api/github/repositories/${encodeURIComponent(repoId)}/branches`,
        undefined,
        (status) => `Failed to fetch repository branches (${status})`
      );
      return data?.data;
    },

    async fetchRepoTree(repoId, { branch, path, treeSha } = {}) {
      const params = new URLSearchParams();
      if (branch) params.set('branch', branch);
      if (path) params.set('path', path);
      if (treeSha) params.set('treeSha', treeSha);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const data = await requestJson(
        `/api/github/repositories/${encodeURIComponent(repoId)}/tree${qs}`,
        undefined,
        (status) => `Failed to load repository files (${status})`
      );
      return data?.data;
    },

    async detectRepoPackageJson(repoId, branch) {
      const qs = branch ? `?branch=${encodeURIComponent(branch)}` : '';
      const data = await requestJson(
        `/api/github/repositories/${encodeURIComponent(repoId)}/package-json${qs}`,
        undefined,
        (status) => `Failed to scan package.json files (${status})`
      );
      return data?.data;
    },

    async fetchBuildSettingsDetection(repoId, { branch, root } = {}) {
      const params = new URLSearchParams();
      if (branch) params.set('branch', branch);
      if (root) params.set('root', root);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const data = await requestJson(
        `/api/github/repositories/${encodeURIComponent(repoId)}/build-settings${qs}`,
        undefined,
        (status) => `Failed to detect build settings (${status})`
      );
      return data?.data;
    },

    async fetchProjectEnvironments(projectId) {
      const data = await requestJson(
        `/project/${encodeURIComponent(projectId)}/environments`,
        undefined,
        (status) => `Failed to load environment variables (${status})`
      );
      return data?.data?.environments || { PRODUCTION: [], PREVIEW: [], DEPLOYMENT: [] };
    },

    async fetchEnvironmentChecklist(projectId) {
      const data = await requestJson(
        `/project/${encodeURIComponent(projectId)}/environments/checklist`,
        undefined,
        (status) => `Failed to read .env.example (${status})`
      );
      return data?.data;
    },

    async saveProjectEnvironment(projectId, environmentType, variables) {
      const data = await requestJson(
        `/project/${encodeURIComponent(projectId)}/environments/${encodeURIComponent(environmentType)}`,
        {
          method: 'PUT',
          body: JSON.stringify({ variables }),
        },
        (status) => `Failed to save ${environmentType} environment (${status})`
      );
      return data?.data;
    },

    async checkProjectAvailability({ name, subDomain, excludeProjectId } = {}) {
      const params = new URLSearchParams();
      if (name !== undefined && name !== '') params.set('name', name);
      if (subDomain !== undefined && subDomain !== '') params.set('subDomain', subDomain);
      if (excludeProjectId) params.set('excludeProjectId', excludeProjectId);
      const data = await requestJson(
        `/projects/availability?${params.toString()}`,
        undefined,
        (status) => `Failed to check availability (${status})`
      );
      return data?.data;
    },
  };
}

const defaultClient = createApiClient();

export const fetchProjects = (getToken) =>
  (getToken ? createApiClient(getToken) : defaultClient).fetchProjects();

export const fetchProject = (id, getToken) =>
  (getToken ? createApiClient(getToken) : defaultClient).fetchProject(id);

export const createProject = (payload, getToken) =>
  (getToken ? createApiClient(getToken) : defaultClient).createProject(payload);

export const generateSubdomain = (getToken) =>
  (getToken ? createApiClient(getToken) : defaultClient).generateSubdomain();

export const triggerDeploy = (projectId, getToken) =>
  (getToken ? createApiClient(getToken) : defaultClient).triggerDeploy(projectId);

export const fetchDeployment = (id, getToken) =>
  (getToken ? createApiClient(getToken) : defaultClient).fetchDeployment(id);

export const fetchDeploymentLogs = (deploymentId, limit = 1500, getToken) =>
  (getToken ? createApiClient(getToken) : defaultClient).fetchDeploymentLogs(deploymentId, limit);

export const isDeploymentActive = (status) =>
  status === 'QUEUED' || status === 'IN_PROGRESS';

const STATUS_RANK = {
  NOT_STARTED: 0,
  QUEUED: 1,
  IN_PROGRESS: 2,
  READY: 3,
  FAIL: 3,
  CANCELLED: 3,
};

export const canTransitionStatus = (currentStatus, nextStatus) => {
  if (!nextStatus || !(nextStatus in STATUS_RANK)) return false;
  if (!currentStatus || !(currentStatus in STATUS_RANK)) return true;
  if (currentStatus === nextStatus) return false;
  return STATUS_RANK[nextStatus] > STATUS_RANK[currentStatus];
};
