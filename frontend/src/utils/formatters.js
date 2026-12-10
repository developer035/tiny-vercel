/**
 * Formats an ISO or Date timestamp into a concise relative string (e.g. "5m ago").
 */
export function timeAgo(dateStr) {
  if (!dateStr) return 'Recently';
  const diffSeconds = Math.max(0, Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000));
  if (diffSeconds < 60) return `${diffSeconds}s ago`;
  const minutes = Math.floor(diffSeconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Extracts clean repository owner/name string from a project record.
 */
export function getProjectRepoLabel(project) {
  if (!project) return '—';
  if (project.repository?.fullName) return project.repository.fullName;
  if (project.gitURL) return project.gitURL.replace(/^https?:\/\/github\.com\//i, '');
  return '—';
}

/**
 * Extracts clean GitHub web URL from a project record.
 */
export function getProjectRepoUrl(project) {
  if (!project) return null;
  if (project.repository?.fullName) return `https://github.com/${project.repository.fullName}`;
  return project.gitURL || null;
}
