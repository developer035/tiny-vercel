/**
 * Normalizes a directory selection to canonical wizard form ('/' or '/apps/frontend').
 */
export function normalizeDirectoryPath(rawPath) {
  if (!rawPath || typeof rawPath !== 'string') return '/';
  const cleaned = rawPath.trim().replace(/^\/+|\/+$/g, '');
  return cleaned ? `/${cleaned}` : '/';
}

/**
 * Strips leading/trailing slashes for GitHub API relative path queries.
 */
export function toRelativeRepoPath(dirPath) {
  const normalized = normalizeDirectoryPath(dirPath);
  return normalized === '/' ? '' : normalized.slice(1);
}

/**
 * Returns the parent directory path ('/' returns null).
 */
export function getParentDirectory(dirPath) {
  const normalized = normalizeDirectoryPath(dirPath);
  if (normalized === '/') return null;
  const parts = normalized.slice(1).split('/');
  if (parts.length <= 1) return '/';
  return `/${parts.slice(0, -1).join('/')}`;
}

/**
 * Splits a normalized path into interactive breadcrumb items starting at '/'.
 */
export function getBreadcrumbs(dirPath) {
  const normalized = normalizeDirectoryPath(dirPath);
  const crumbs = [{ label: '/', path: '/' }];
  if (normalized === '/') return crumbs;

  const parts = normalized.slice(1).split('/');
  let acc = '';
  for (const part of parts) {
    acc += `/${part}`;
    crumbs.push({ label: part, path: acc });
  }
  return crumbs;
}

/**
 * Returns all ancestor directory keys ('/apps', '/apps/frontend') needed to reveal a directory in the tree.
 */
export function getAncestorDirectories(dirPath) {
  const normalized = normalizeDirectoryPath(dirPath);
  if (normalized === '/') return ['/'];
  const parts = normalized.slice(1).split('/');
  const ancestors = ['/'];
  let acc = '';
  for (const part of parts) {
    acc += `/${part}`;
    ancestors.push(acc);
  }
  return ancestors;
}

/**
 * Deduplicates flat Git Trees / Contents entries by canonical relative path.
 */
export function mergeEntriesByPath(existingEntries = [], incomingEntries = []) {
  const map = new Map();
  for (const entry of existingEntries) {
    if (entry?.path) map.set(entry.path, entry);
  }
  for (const entry of incomingEntries) {
    if (entry?.path) map.set(entry.path, entry);
  }
  return Array.from(map.values());
}

/**
 * Converts flat repository entries into a sorted nested hierarchy (folders before files, alphabetical).
 */
export function buildNestedTree(entries = []) {
  const root = {
    name: '/',
    path: '/',
    relPath: '',
    type: 'tree',
    sha: '',
    childrenMap: new Map(),
    children: [],
  };

  for (const entry of entries) {
    if (!entry?.path) continue;
    const segments = entry.path.split('/').filter(Boolean);
    if (segments.length === 0) continue;

    let current = root;
    let relAcc = '';

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      relAcc = relAcc ? `${relAcc}/${seg}` : seg;
      const fullDirPath = `/${relAcc}`;
      const isLeaf = i === segments.length - 1;
      const nodeType = isLeaf ? entry.type : 'tree';

      if (!current.childrenMap.has(seg)) {
        current.childrenMap.set(seg, {
          name: seg,
          path: fullDirPath,
          relPath: relAcc,
          type: nodeType,
          sha: isLeaf ? entry.sha || '' : '',
          size: isLeaf ? entry.size || 0 : 0,
          childrenMap: new Map(),
          children: [],
        });
      } else if (isLeaf) {
        const existingNode = current.childrenMap.get(seg);
        existingNode.sha = entry.sha || existingNode.sha;
        existingNode.size = entry.size || existingNode.size;
        existingNode.type = entry.type;
      }

      current = current.childrenMap.get(seg);
    }
  }

  function sortRecursive(node) {
    const sorted = Array.from(node.childrenMap.values()).sort((a, b) => {
      if (a.type !== b.type) {
        return a.type === 'tree' ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
    for (const child of sorted) {
      if (child.type === 'tree') {
        sortRecursive(child);
      }
    }
    node.children = sorted;
    delete node.childrenMap;
    return node;
  }

  return sortRecursive(root);
}

/**
 * Finds a node by normalized directory path inside a nested tree built via `buildNestedTree`.
 */
export function findTreeNode(rootNode, targetPath) {
  const normalized = normalizeDirectoryPath(targetPath);
  if (!rootNode || normalized === '/') return rootNode;

  const segments = normalized.slice(1).split('/');
  let current = rootNode;
  for (const seg of segments) {
    if (!current?.children) return null;
    current = current.children.find((child) => child.name === seg);
    if (!current) return null;
  }
  return current;
}

/**
 * Filters entries cleanly by substring query while keeping matching descendants selectable.
 */
export function filterTreeEntries(entries = [], query = '') {
  const q = query.trim().toLowerCase();
  if (!q) return entries;
  return entries.filter((entry) => entry.path.toLowerCase().includes(q));
}
