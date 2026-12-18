#!/usr/bin/env node
'use strict';

const fs = require('fs');
const {CONVENTIONAL_TYPES, validateCommitMessage} = require('./releaseUtils');

function main() {
  const args = process.argv.slice(2);
  let rawMessage = '';

  if (args[0] === '--text') {
    rawMessage = args.slice(1).join(' ');
  } else if (args[0]) {
    rawMessage = fs.readFileSync(args[0], 'utf8');
  } else {
    console.error(
      'Usage: node scripts/validate-commit-msg.js <file> | --text "<message>"',
    );
    process.exit(1);
  }

  // Strip git comment lines starting with '#' when reading COMMIT_EDITMSG
  const cleanedLines = rawMessage
    .split(/\r?\n/)
    .filter((line) => !line.startsWith('#'));
  const cleaned = cleanedLines.join('\n').trim();

  const result = validateCommitMessage(cleaned);
  if (!result.valid) {
    console.error('\n✖ Commit message does not follow Conventional Commits.');
    console.error(`  ${result.reason}`);
    console.error(
      `\n  Allowed types: ${CONVENTIONAL_TYPES.join(', ')}`,
    );
    console.error('  Examples:');
    console.error('    feat(player): add subtitle sync controls');
    console.error('    fix(detail): prevent duplicate stream requests');
    console.error('    docs: update installation instructions');
    console.error('    feat!: drop legacy session format\n');
    process.exit(1);
  }
}

main();
