#!/usr/bin/env node
'use strict';

const {execSync} = require('child_process');
const fs = require('fs');
const path = require('path');
const {
  bumpSemver,
  determineBump,
  parseSemver,
  readManifestVersion,
  updateManifestVersion,
} = require('./releaseUtils');

const ROOT = path.resolve(__dirname, '..');
const MANIFEST_PATH = path.join(ROOT, 'manifest.toml');
const PKG_PATH = path.join(ROOT, 'package.json');

function runGit(cmd) {
  return execSync(cmd, {cwd: ROOT, encoding: 'utf8'}).trim();
}

function getLatestVersionTag() {
  const tagsRaw = runGit('git tag --list "v*" --sort=-v:refname');
  if (!tagsRaw) {
    return null;
  }
  const tags = tagsRaw.split(/\r?\n/).filter(Boolean);
  for (const tag of tags) {
    try {
      parseSemver(tag);
      return tag;
    } catch {
      // Skip non-semver tags.
    }
  }
  return null;
}

function getCommitsSince(tag) {
  const range = tag ? `${tag}..HEAD` : 'HEAD';
  const raw = runGit(`git log ${range} --format=%B%x1e`);
  if (!raw) {
    return [];
  }
  return raw
    .split('\x1e')
    .map((m) => m.trim())
    .filter(Boolean);
}

function main() {
  const args = new Set(process.argv.slice(2));
  const apply = args.has('--apply');
  const writeGithubOutput = args.has('--github-output');

  const manifestText = fs.readFileSync(MANIFEST_PATH, 'utf8');
  const manifestInfo = readManifestVersion(manifestText);
  const latestTag = getLatestVersionTag();
  const baseVersion = latestTag
    ? latestTag.replace(/^v/i, '')
    : manifestInfo.version;

  const commits = getCommitsSince(latestTag);
  const bump = determineBump(commits);
  const nextVersion = bumpSemver(baseVersion, bump);
  const tag = `v${nextVersion}`;

  const runNum = Number(process.env.GITHUB_RUN_NUMBER || 0);
  const nextBuildNumber = Math.max(
    manifestInfo.buildNumber + 1,
    manifestInfo.buildNumber + (Number.isFinite(runNum) ? runNum : 0),
  );

  if (apply) {
    const nextManifest = updateManifestVersion(
      manifestText,
      nextVersion,
      nextBuildNumber,
    );
    fs.writeFileSync(MANIFEST_PATH, nextManifest, 'utf8');

    const pkg = JSON.parse(fs.readFileSync(PKG_PATH, 'utf8'));
    pkg.version = nextVersion;
    fs.writeFileSync(PKG_PATH, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
  }

  if (writeGithubOutput && process.env.GITHUB_OUTPUT) {
    const lines = [
      `base_version=${baseVersion}`,
      `version=${nextVersion}`,
      `tag=${tag}`,
      `bump=${bump}`,
      `build_number=${nextBuildNumber}`,
      `commit_count=${commits.length}`,
    ];
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join('\n')}\n`);
  }

  console.log(
    JSON.stringify({
      latestTag,
      baseVersion,
      bump,
      nextVersion,
      tag,
      nextBuildNumber,
      commitCount: commits.length,
      applied: apply,
    }),
  );
}

main();
