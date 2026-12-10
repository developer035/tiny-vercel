/**
 * ANSI terminal color codes and structured log line formatter.
 */
const ANSI = {
    reset: '\x1b[0m',
    bold: '\x1b[1m',
    dim: '\x1b[2m',
    gray: '\x1b[90m',
    cyan: '\x1b[36m',
    green: '\x1b[32m',
    yellow: '\x1b[33m',
    blue: '\x1b[34m',
    magenta: '\x1b[35m',
    red: '\x1b[31m',
};

const STAGE_BADGES = {
    provisioning: `${ANSI.magenta}[PROVISION]${ANSI.reset}`,
    container: `${ANSI.blue}[CONTAINER]${ANSI.reset}`,
    source: `${ANSI.cyan}[SOURCE]   ${ANSI.reset}`,
    environment: `${ANSI.yellow}[ENV]      ${ANSI.reset}`,
    install: `${ANSI.blue}[INSTALL]  ${ANSI.reset}`,
    build: `${ANSI.magenta}[BUILD]    ${ANSI.reset}`,
    upload: `${ANSI.yellow}[UPLOAD]   ${ANSI.reset}`,
    ready: `${ANSI.green}[READY]    ${ANSI.reset}`,
    error: `${ANSI.red}[ERROR]    ${ANSI.reset}`,
};

const LEVEL_STYLES = {
    ready: { badge: `${ANSI.green}✔ READY ${ANSI.reset}`, color: `${ANSI.bold}${ANSI.green}` },
    success: { badge: `${ANSI.green}✔ READY ${ANSI.reset}`, color: `${ANSI.bold}${ANSI.green}` },
    upload: { badge: `${ANSI.yellow}☁ UPLOAD${ANSI.reset}`, color: ANSI.yellow },
    step: { badge: `${ANSI.blue}ℹ STEP  ${ANSI.reset}`, color: `${ANSI.bold}${ANSI.cyan}` },
    warn: { badge: `${ANSI.yellow}⚠ WARN  ${ANSI.reset}`, color: ANSI.yellow },
    error: { badge: `${ANSI.red}✖ ERROR ${ANSI.reset}`, color: `${ANSI.bold}${ANSI.red}` },
    cmd: { badge: `${ANSI.magenta}⚡ CMD   ${ANSI.reset}`, color: ANSI.magenta },
    stdout: { badge: `${ANSI.gray}• OUT   ${ANSI.reset}`, color: ANSI.reset },
    stderr: { badge: `${ANSI.yellow}• ERR   ${ANSI.reset}`, color: ANSI.yellow },
};

/**
 * Formats a structured deployment log payload into a colorized terminal line.
 */
function formatTerminalLog(payload) {
    const timeStr = payload.timestamp
        ? new Date(payload.timestamp).toLocaleTimeString('en-GB')
        : new Date().toLocaleTimeString('en-GB');

    const project = (payload.project || 'unknown').slice(0, 18).padEnd(16);
    const stage = (payload.stage || 'build').toLowerCase();
    const level = (payload.level || 'info').toLowerCase();

    const stageBadge =
        STAGE_BADGES[stage] ||
        `${ANSI.gray}[${stage.toUpperCase().slice(0, 9).padEnd(9)}]${ANSI.reset}`;

    const levelStyle = LEVEL_STYLES[level] || {
        badge: `${ANSI.gray}• INFO  ${ANSI.reset}`,
        color: ANSI.reset,
    };

    const timeCol = `${ANSI.gray}${timeStr}${ANSI.reset}`;
    const projectCol = `${ANSI.cyan}${ANSI.bold}${project}${ANSI.reset}`;
    const sep = `${ANSI.gray}│${ANSI.reset}`;

    return `${timeCol} ${sep} ${projectCol} ${sep} ${stageBadge} ${sep} ${levelStyle.badge} ${sep} ${levelStyle.color}${payload.log}${ANSI.reset}`;
}

module.exports = {
    ANSI,
    formatTerminalLog,
};
