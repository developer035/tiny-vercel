import { mergeEntriesByPath, normalizeDirectoryPath } from './treeUtils.js';

export const WIZARD_STEPS = [
  { id: 1, key: 'repository', title: 'Repository', description: 'Select a repository', implemented: true },
  { id: 2, key: 'branch-root', title: 'Branch & Root', description: 'Branch and root directory', implemented: true },
  { id: 3, key: 'framework-build', title: 'Build Settings', description: 'Confirm framework and build commands', implemented: true },
  { id: 4, key: 'env-vars', title: 'Environment', description: 'Add CONFIG or SECURE environment variables', implemented: true },
  { id: 5, key: 'name-subdomain', title: 'Name & Subdomain', description: 'Project name, live subdomain slug, and deploy rules', implemented: true },
  { id: 6, key: 'review', title: 'Review & Create', description: 'Confirm and deploy', implemented: true },
];

export const SUBDOMAIN_REGEX = /^[a-z0-9]([a-z0-9-]{1,61}[a-z0-9])?$/;
export const PROJECT_NAME_MAX_LENGTH = 100;

export function normalizeSubDomainInput(raw) {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63)
    .replace(/-+$/g, '');
}

export function getLeafSubfolderName(rootDir) {
  const normalized = normalizeDirectoryPath(rootDir);
  if (normalized === '/') return '';
  const segments = normalized.slice(1).split('/').filter(Boolean);
  return segments[segments.length - 1] || '';
}

export function deriveDefaultProjectName(repoName, rootDir = '/') {
  const baseName = String(repoName || '').trim();
  if (!baseName) return '';
  const leaf = getLeafSubfolderName(rootDir);
  const combined = leaf ? `${baseName}-${leaf}` : baseName;
  return combined.slice(0, PROJECT_NAME_MAX_LENGTH);
}

export function deriveDefaultSubDomain(repoName, rootDir = '/') {
  const baseName = String(repoName || '').trim();
  if (!baseName) return '';
  const leaf = getLeafSubfolderName(rootDir);
  return normalizeSubDomainInput(leaf ? `${baseName}-${leaf}` : baseName);
}

export function buildStep5AvailabilityKey(name, subDomain) {
  return `${String(name || '').trim()}::${String(subDomain || '').trim().toLowerCase()}`;
}

export function canProceedFromStep5(state) {
  const trimmedName = String(state?.projectName || '').trim();
  const trimmedSubDomain = String(state?.subDomain || '').trim().toLowerCase();
  const expectedKey = buildStep5AvailabilityKey(trimmedName, trimmedSubDomain);
  const avail = state?.step5Availability || {};
  return (
    Boolean(trimmedName) &&
    SUBDOMAIN_REGEX.test(trimmedSubDomain) &&
    !avail.checking &&
    avail.checkedKey === expectedKey &&
    avail.nameAvailable === true &&
    avail.subDomainAvailable === true
  );
}

export const ENV_SCOPES = ['PRODUCTION', 'PREVIEW', 'DEPLOYMENT'];
const ENV_KEY_REGEX = /^[A-Z_][A-Z0-9_]*$/;

export function validateEnvVarsList(items = []) {
  const seen = new Set();
  for (const item of items) {
    const key = String(item?.key || '').trim();
    const hasVal = item?.value !== undefined && item?.value !== null && String(item.value).length > 0;
    if (!key) {
      return 'Every environment variable row must have a key name (or remove blank rows).';
    }
    if (!ENV_KEY_REGEX.test(key)) {
      return `Invalid key '${key}'. Use uppercase letters, numbers, and underscores.`;
    }
    if (seen.has(key)) {
      return `Duplicate variable key '${key}'.`;
    }
    seen.add(key);
    if (item.kind === 'SECURE' && !item.keepExisting && !hasVal) {
      return `SECURE variable '${key}' requires a secret value.`;
    }
  }
  return '';
}

export function validateWizardEnvScopes(envVarsByScope = {}) {
  for (const scope of ENV_SCOPES) {
    const list = Array.isArray(envVarsByScope[scope]) ? envVarsByScope[scope] : [];
    const err = validateEnvVarsList(list);
    if (err) return `${scope}: ${err}`;
  }
  return '';
}

export const DEFAULT_FRAMEWORK_PRESETS = [
  { id: 'vite', label: 'Vite', buildCommand: 'npm run build', outputDirectory: 'dist' },
  { id: 'nextjs-static', label: 'Next.js (Static Export)', buildCommand: 'npm run build', outputDirectory: 'out' },
  { id: 'cra', label: 'Create React App', buildCommand: 'npm run build', outputDirectory: 'build' },
  { id: 'vue', label: 'Vue CLI', buildCommand: 'npm run build', outputDirectory: 'dist' },
  { id: 'svelte', label: 'SvelteKit', buildCommand: 'npm run build', outputDirectory: 'build' },
  { id: 'astro', label: 'Astro', buildCommand: 'npm run build', outputDirectory: 'dist' },
  { id: 'static', label: 'Static HTML (No Build)', buildCommand: '', outputDirectory: '.' },
  { id: 'custom', label: 'Other / Custom', buildCommand: 'npm run build', outputDirectory: 'dist' },
];

export const PROJECT_LIFECYCLE_STATUSES = ['DRAFT', 'CREATED', 'DEPLOYED'];
export const DEPLOYMENT_STATUSES = ['QUEUED', 'BUILDING', 'READY', 'FAILED', 'CANCELLED'];

const EMPTY_TREE_STATE = {
  branch: '',
  commitSha: '',
  treeSha: '',
  empty: false,
  truncated: false,
  mode: 'full',
  entries: [],
  loadedPaths: [],
};

export const EMPTY_STEP5_AVAILABILITY = {
  checking: false,
  checkedKey: '',
  nameAvailable: null,
  nameReason: '',
  subDomainAvailable: null,
  subDomainReason: '',
  normalizedHint: '',
  suggestions: [],
  error: '',
};

export const INITIAL_WIZARD_STATE = {
  currentStep: 1,
  // Step 1: Repository Selection
  selectedRepo: null,
  // Step 2: Branch & Root Directory
  selectedBranch: '',
  defaultBranch: 'main',
  repoIsPrivate: false,
  repoBranches: [],
  loadedBranchesForRepoId: '',
  selectedRootDirectory: '/',
  detectedPackages: [],
  recommendedRoot: null,
  partialPackageScan: false,
  loadedTreeForKey: '', // `${repoId}:${branch}`
  repoTree: EMPTY_TREE_STATE,
  // Step 3: Framework & Build Settings
  packageManager: 'npm',
  detectedFramework: '',
  framework: '',
  installCommand: '',
  buildCommand: '',
  outputDirectory: '',
  nodeVersion: 'auto',
  detectedNodeVersion: null,
  buildPresets: DEFAULT_FRAMEWORK_PRESETS,
  buildDefaults: null,
  loadedBuildForKey: '', // `${repoId}:${branch}:${rootDirectory}`
  hasCustomBuildEdits: false,
  // Step 4: Environment Variables
  envVars: {
    PRODUCTION: [],
    PREVIEW: [],
    DEPLOYMENT: [],
  },
  // Step 5: Name & Subdomain Settings
  projectName: '',
  hasCustomNameEdit: false,
  subDomain: '',
  hasCustomSubDomainEdit: false,
  productionBranch: '',
  hasCustomProductionBranchEdit: false,
  autoDeploy: true,
  step5Availability: EMPTY_STEP5_AVAILABILITY,
  // Step 6: Lifecycle Intent ('DRAFT' | 'CREATED' | 'DEPLOYED')
  targetLifecycleStatus: 'DEPLOYED',
};

function getPmBuildCommand(pm) {
  if (pm === 'pnpm') return 'pnpm run build';
  if (pm === 'yarn') return 'yarn build';
  return 'npm run build';
}

function getPmInstallCommand(pm) {
  if (pm === 'pnpm') return 'pnpm install';
  if (pm === 'yarn') return 'yarn install';
  return 'npm install';
}

export function wizardReducer(state, action) {
  switch (action.type) {
    case 'SELECT_REPO': {
      const nextRepo = action.payload;
      if (!nextRepo) {
        return {
          ...INITIAL_WIZARD_STATE,
          currentStep: state.currentStep,
        };
      }

      // Preserve Step 2 & 3 configuration when clicking back & continuing with the same repo
      if (state.selectedRepo?.repoId === nextRepo.repoId) {
        return {
          ...state,
          selectedRepo: nextRepo,
        };
      }

      return {
        ...state,
        selectedRepo: nextRepo,
        selectedBranch: '',
        defaultBranch: nextRepo.defaultBranchFallback || 'main',
        repoIsPrivate: false,
        repoBranches: [],
        loadedBranchesForRepoId: '',
        selectedRootDirectory: '/',
        detectedPackages: [],
        recommendedRoot: null,
        partialPackageScan: false,
        loadedTreeForKey: '',
        repoTree: EMPTY_TREE_STATE,
        packageManager: 'npm',
        detectedFramework: '',
        framework: '',
        installCommand: '',
        buildCommand: '',
        outputDirectory: '',
        nodeVersion: 'auto',
        detectedNodeVersion: null,
        buildDefaults: null,
        loadedBuildForKey: '',
        hasCustomBuildEdits: false,
        envVars: INITIAL_WIZARD_STATE.envVars,
        projectName: deriveDefaultProjectName(nextRepo.name, '/'),
        hasCustomNameEdit: false,
        subDomain: deriveDefaultSubDomain(nextRepo.name, '/'),
        hasCustomSubDomainEdit: false,
        productionBranch: '',
        hasCustomProductionBranchEdit: false,
        autoDeploy: true,
        step5Availability: EMPTY_STEP5_AVAILABILITY,
      };
    }

    case 'SET_BRANCHES_DATA': {
      const { repoId, branches = [], defaultBranch = 'main', isPrivate = false } = action.payload || {};
      const currentIsValid =
        state.selectedBranch && branches.some((b) => b.name === state.selectedBranch);
      const nextBranch = currentIsValid
        ? state.selectedBranch
        : branches.find((b) => b.isDefault)?.name || defaultBranch || branches[0]?.name || 'main';

      const branchChanged = state.selectedBranch && state.selectedBranch !== nextBranch;

      return {
        ...state,
        loadedBranchesForRepoId: String(repoId || state.selectedRepo?.repoId || ''),
        repoBranches: branches,
        defaultBranch: defaultBranch || 'main',
        repoIsPrivate: Boolean(isPrivate),
        selectedBranch: nextBranch,
        ...(!state.hasCustomProductionBranchEdit ? { productionBranch: nextBranch } : {}),
        ...(branchChanged
          ? {
              loadedTreeForKey: '',
              repoTree: EMPTY_TREE_STATE,
              detectedPackages: [],
              recommendedRoot: null,
              partialPackageScan: false,
              loadedBuildForKey: '',
            }
          : {}),
      };
    }

    case 'SELECT_BRANCH': {
      const nextBranch = action.payload;
      if (!nextBranch || nextBranch === state.selectedBranch) return state;
      return {
        ...state,
        selectedBranch: nextBranch,
        ...(!state.hasCustomProductionBranchEdit ? { productionBranch: nextBranch } : {}),
        loadedTreeForKey: '',
        repoTree: EMPTY_TREE_STATE,
        detectedPackages: [],
        recommendedRoot: null,
        partialPackageScan: false,
        loadedBuildForKey: '',
      };
    }

    case 'SET_TREE_AND_PACKAGES': {
      const { cacheKey, treeData, packageData } = action.payload;
      return {
        ...state,
        loadedTreeForKey: cacheKey,
        repoTree: {
          branch: treeData?.branch || state.selectedBranch,
          commitSha: treeData?.commitSha || '',
          treeSha: treeData?.treeSha || '',
          empty: Boolean(treeData?.empty),
          truncated: Boolean(treeData?.truncated),
          mode: treeData?.mode || 'full',
          entries: Array.isArray(treeData?.entries) ? treeData.entries : [],
          loadedPaths: ['/'],
        },
        detectedPackages: Array.isArray(packageData?.locations) ? packageData.locations : [],
        recommendedRoot: packageData?.recommendedRoot || null,
        partialPackageScan: Boolean(packageData?.partialScan),
      };
    }

    case 'MERGE_LAZY_TREE_ENTRIES': {
      const { path, entries } = action.payload;
      const normalizedPath = normalizeDirectoryPath(path);
      const alreadyLoaded = state.repoTree.loadedPaths.includes(normalizedPath);
      return {
        ...state,
        repoTree: {
          ...state.repoTree,
          entries: mergeEntriesByPath(state.repoTree.entries, entries || []),
          loadedPaths: alreadyLoaded
            ? state.repoTree.loadedPaths
            : [...state.repoTree.loadedPaths, normalizedPath],
        },
      };
    }

    case 'SELECT_ROOT_DIRECTORY': {
      const nextRoot = normalizeDirectoryPath(action.payload);
      if (nextRoot === state.selectedRootDirectory) return state;
      const repoName = state.selectedRepo?.name || '';
      const nextProjectName = state.hasCustomNameEdit
        ? state.projectName
        : deriveDefaultProjectName(repoName, nextRoot);
      const nextSubDomain = state.hasCustomSubDomainEdit
        ? state.subDomain
        : deriveDefaultSubDomain(repoName, nextRoot);
      const identityChanged =
        nextProjectName !== state.projectName || nextSubDomain !== state.subDomain;

      return {
        ...state,
        selectedRootDirectory: nextRoot,
        // Clear detection cache key so Step 3 checks the new dir, while preserving custom edits
        loadedBuildForKey: '',
        projectName: nextProjectName,
        subDomain: nextSubDomain,
        ...(identityChanged ? { step5Availability: EMPTY_STEP5_AVAILABILITY } : {}),
      };
    }

    case 'SET_DETECTED_BUILD_SETTINGS': {
      const { cacheKey, data } = action.payload || {};
      if (!data) return state;

      const presets =
        Array.isArray(data.presets) && data.presets.length > 0
          ? data.presets
          : DEFAULT_FRAMEWORK_PRESETS;

      const defaults = {
        framework: data.detectedFramework || 'custom',
        frameworkLabel: data.frameworkLabel || 'Custom',
        packageManager: data.packageManager || 'npm',
        installCommand: data.installCommand ?? 'npm install',
        buildCommand: data.buildCommand ?? 'npm run build',
        outputDirectory: data.outputDirectory || 'dist',
        nodeVersion: data.nodeVersion || 'auto',
        detectedNodeVersion: data.detectedNodeVersion || null,
        hasPackageJson: Boolean(data.hasPackageJson),
      };

      // Preserve user edits if they already customized Step 3 fields
      if (state.hasCustomBuildEdits) {
        return {
          ...state,
          loadedBuildForKey: cacheKey,
          buildPresets: presets,
          buildDefaults: defaults,
          detectedFramework: defaults.framework,
          packageManager: defaults.packageManager,
          detectedNodeVersion: defaults.detectedNodeVersion,
        };
      }

      return {
        ...state,
        loadedBuildForKey: cacheKey,
        buildPresets: presets,
        buildDefaults: defaults,
        detectedFramework: defaults.framework,
        packageManager: defaults.packageManager,
        detectedNodeVersion: defaults.detectedNodeVersion,
        framework: defaults.framework,
        installCommand: defaults.installCommand,
        buildCommand: defaults.buildCommand,
        outputDirectory: defaults.outputDirectory,
        nodeVersion: defaults.nodeVersion,
      };
    }

    case 'SELECT_FRAMEWORK_PRESET': {
      const presetId = action.payload;
      const preset =
        state.buildPresets.find((p) => p.id === presetId) ||
        DEFAULT_FRAMEWORK_PRESETS.find((p) => p.id === presetId);
      if (!preset) return state;

      const pm = state.packageManager || 'npm';
      const nextInstall =
        presetId === 'static' && !state.buildDefaults?.hasPackageJson
          ? ''
          : state.installCommand || getPmInstallCommand(pm);
      const nextBuild = presetId === 'static' ? '' : getPmBuildCommand(pm);

      return {
        ...state,
        framework: preset.id,
        installCommand: nextInstall,
        buildCommand: nextBuild,
        outputDirectory: preset.outputDirectory,
        hasCustomBuildEdits: true,
      };
    }

    case 'UPDATE_BUILD_SETTINGS': {
      const { field, value } = action.payload || {};
      if (!field) return state;
      return {
        ...state,
        [field]: value,
        hasCustomBuildEdits: true,
      };
    }

    case 'RESET_BUILD_SETTINGS': {
      if (!state.buildDefaults) return state;
      return {
        ...state,
        framework: state.buildDefaults.framework,
        installCommand: state.buildDefaults.installCommand,
        buildCommand: state.buildDefaults.buildCommand,
        outputDirectory: state.buildDefaults.outputDirectory,
        nodeVersion: state.buildDefaults.nodeVersion,
        hasCustomBuildEdits: false,
      };
    }

    case 'UPDATE_ENV_VARS': {
      const { environmentType, variables } = action.payload || {};
      if (!ENV_SCOPES.includes(environmentType) || !Array.isArray(variables)) return state;
      return {
        ...state,
        envVars: {
          ...state.envVars,
          [environmentType]: variables,
        },
      };
    }

    case 'UPDATE_PROJECT_RULES': {
      const { field, value } = action.payload || {};
      if (!field) return state;
      const nextState = { ...state, [field]: value };

      if (field === 'projectName') {
        nextState.hasCustomNameEdit = true;
        nextState.step5Availability = {
          ...state.step5Availability,
          checkedKey: '',
          nameAvailable: null,
          nameReason: '',
          error: '',
        };
      } else if (field === 'subDomain') {
        nextState.hasCustomSubDomainEdit = true;
        nextState.step5Availability = {
          ...state.step5Availability,
          checkedKey: '',
          subDomainAvailable: null,
          subDomainReason: '',
          normalizedHint: '',
          suggestions: [],
          error: '',
        };
      } else if (field === 'productionBranch') {
        nextState.hasCustomProductionBranchEdit = true;
      }

      return nextState;
    }

    case 'RESET_PROJECT_RULES': {
      const target = action.payload?.field || 'all';
      const repoName = state.selectedRepo?.name || '';
      const rootDir = state.selectedRootDirectory || '/';
      const fallbackBranch = state.selectedBranch || state.defaultBranch || 'main';
      const nextState = { ...state };

      if (target === 'projectName' || target === 'all') {
        nextState.projectName = deriveDefaultProjectName(repoName, rootDir);
        nextState.hasCustomNameEdit = false;
      }
      if (target === 'subDomain' || target === 'all') {
        nextState.subDomain = deriveDefaultSubDomain(repoName, rootDir);
        nextState.hasCustomSubDomainEdit = false;
      }
      if (target === 'productionBranch' || target === 'all') {
        nextState.productionBranch = fallbackBranch;
        nextState.hasCustomProductionBranchEdit = false;
      }
      if (target === 'all') {
        nextState.autoDeploy = true;
      }
      nextState.step5Availability = EMPTY_STEP5_AVAILABILITY;
      return nextState;
    }

    case 'SET_STEP5_AVAILABILITY': {
      return {
        ...state,
        step5Availability: {
          ...state.step5Availability,
          ...(action.payload || {}),
        },
      };
    }

    case 'GO_TO_STEP': {
      const step = Number(action.payload);
      if (Number.isNaN(step)) return state;
      const maxImplementedStep = WIZARD_STEPS.filter((s) => s.implemented).length;
      const clamped = Math.max(1, Math.min(step, maxImplementedStep));
      if (clamped > 1 && !state.selectedRepo) return state;
      return { ...state, currentStep: clamped };
    }

    case 'NEXT_STEP': {
      const maxImplementedStep = WIZARD_STEPS.filter((s) => s.implemented).length;
      if (state.currentStep === 1 && !state.selectedRepo) return state;
      return {
        ...state,
        currentStep: Math.min(state.currentStep + 1, maxImplementedStep),
      };
    }

    case 'PREV_STEP': {
      return {
        ...state,
        currentStep: Math.max(1, state.currentStep - 1),
      };
    }

    case 'RESET_WIZARD': {
      return INITIAL_WIZARD_STATE;
    }

    default:
      return state;
  }
}
