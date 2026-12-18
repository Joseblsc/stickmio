'use strict';

const CONVENTIONAL_TYPES = [
  'feat',
  'fix',
  'docs',
  'style',
  'refactor',
  'perf',
  'test',
  'build',
  'ci',
  'chore',
  'revert',
];

const HEADER_RE = new RegExp(
  `^(${CONVENTIONAL_TYPES.join('|')})(?:\\(([a-z0-9._/-]+)\\))?(!)?:\\s+(.+)$`,
);
const BREAKING_BODY_RE = /^BREAKING[ -]CHANGE:\s*/m;

/**
 * Validates a commit message or PR title against Conventional Commits.
 * Allows git-generated Merge and Revert headers.
 */
function validateCommitMessage(rawMessage) {
  const message = String(rawMessage || '').trim();
  if (!message) {
    return {valid: false, reason: 'Commit message is empty.'};
  }

  const lines = message.split(/\r?\n/);
  const header = lines[0].trim();

  if (header.startsWith('Merge ') || header.startsWith('Revert "')) {
    return {valid: true, type: 'merge', breaking: false};
  }

  const match = HEADER_RE.exec(header);
  if (!match) {
    return {
      valid: false,
      reason: `Invalid header "${header}". Expected "<type>(optional-scope): <description>" where type is one of: ${CONVENTIONAL_TYPES.join(', ')}.`,
    };
  }

  const type = match[1];
  const scope = match[2] || undefined;
  const bang = Boolean(match[3]);
  const body = lines.slice(1).join('\n');
  const breaking = bang || BREAKING_BODY_RE.test(body);

  return {valid: true, type, scope, breaking};
}

function parseSemver(versionStr) {
  const cleaned = String(versionStr || '')
    .trim()
    .replace(/^v/i, '');
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(cleaned);
  if (!match) {
    throw new Error(`Invalid SemVer string: "${versionStr}"`);
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

function bumpSemver(currentVersion, bump) {
  const {major, minor, patch} = parseSemver(currentVersion);
  if (bump === 'major') {
    return `${major + 1}.0.0`;
  }
  if (bump === 'minor') {
    return `${major}.${minor + 1}.0`;
  }
  return `${major}.${minor}.${patch + 1}`;
}

/**
 * Determines the SemVer bump across a list of commit messages:
 * - Any breaking change (! or BREAKING CHANGE:) -> 'major' (+1.0.0)
 * - Else any 'feat' commit -> 'minor' (+0.1.0)
 * - Else anything else (fix, docs, chore, etc.) -> 'patch' (+0.0.1)
 */
function determineBump(messages) {
  let hasFeat = false;
  for (const msg of messages) {
    const res = validateCommitMessage(msg);
    if (res.breaking) {
      return 'major';
    }
    if (res.type === 'feat') {
      hasFeat = true;
    }
  }
  return hasFeat ? 'minor' : 'patch';
}

function readManifestVersion(tomlText) {
  const verMatch = /^version\s*=\s*"([^"]+)"/m.exec(tomlText);
  const buildMatch = /^build-number\s*=\s*(\d+)/m.exec(tomlText);
  return {
    version: verMatch ? verMatch[1] : '0.0.1',
    buildNumber: buildMatch ? Number(buildMatch[1]) : 1,
  };
}

function updateManifestVersion(tomlText, nextVersion, nextBuildNumber) {
  let updated = tomlText.replace(
    /^(version\s*=\s*)"[^"]+"/m,
    `$1"${nextVersion}"`,
  );
  updated = updated.replace(
    /^(build-number\s*=\s*)\d+/m,
    `$1${nextBuildNumber}`,
  );
  return updated;
}

module.exports = {
  CONVENTIONAL_TYPES,
  validateCommitMessage,
  parseSemver,
  bumpSemver,
  determineBump,
  readManifestVersion,
  updateManifestVersion,
};
