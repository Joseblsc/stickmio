const {
  bumpSemver,
  determineBump,
  readManifestVersion,
  updateManifestVersion,
  validateCommitMessage,
} = require('../scripts/releaseUtils') as {
  bumpSemver: (current: string, bump: 'major' | 'minor' | 'patch') => string;
  determineBump: (messages: string[]) => 'major' | 'minor' | 'patch';
  readManifestVersion: (toml: string) => {
    version: string;
    buildNumber: number;
  };
  updateManifestVersion: (
    toml: string,
    nextVersion: string,
    nextBuildNumber: number,
  ) => string;
  validateCommitMessage: (msg: string) => {
    valid: boolean;
    type?: string;
    scope?: string;
    breaking?: boolean;
    reason?: string;
  };
};

describe('Conventional Commits & SemVer release utilities', () => {
  it('validates conventional commit headers and breaking flags', () => {
    expect(validateCommitMessage('feat: add subtitle sync')).toEqual({
      valid: true,
      type: 'feat',
      scope: undefined,
      breaking: false,
    });
    expect(validateCommitMessage('fix(player): retry on 302 redirect')).toEqual({
      valid: true,
      type: 'fix',
      scope: 'player',
      breaking: false,
    });
    expect(validateCommitMessage('feat(api)!: change stream schema')).toEqual({
      valid: true,
      type: 'feat',
      scope: 'api',
      breaking: true,
    });
    expect(
      validateCommitMessage('refactor: update config\n\nBREAKING CHANGE: new format'),
    ).toEqual({
      valid: true,
      type: 'refactor',
      scope: undefined,
      breaking: true,
    });
    expect(validateCommitMessage('Merge pull request #12 from user/feat')).toEqual({
      valid: true,
      type: 'merge',
      breaking: false,
    });

    expect(validateCommitMessage('updated readme').valid).toBe(false);
    expect(validateCommitMessage('unknown: something').valid).toBe(false);
    expect(validateCommitMessage('').valid).toBe(false);
  });

  it('computes +0.1.0 for feat, +0.0.1 for anything else, and +1.0.0 for breaking', () => {
    expect(determineBump(['fix: handle null poster', 'docs: update readme'])).toBe(
      'patch',
    );
    expect(determineBump(['chore: tidy deps'])).toBe('patch');
    expect(determineBump(['fix: bug', 'feat: new home spotlight'])).toBe('minor');
    expect(determineBump(['feat: x', 'fix!: breaking change'])).toBe('major');

    expect(bumpSemver('1.0.2', 'patch')).toBe('1.0.3');
    expect(bumpSemver('1.0.2', 'minor')).toBe('1.1.0');
    expect(bumpSemver('1.0.2', 'major')).toBe('2.0.0');
    expect(bumpSemver('v1.2.9', 'minor')).toBe('1.3.0');
  });

  it('reads and updates version and build-number in manifest.toml', () => {
    const sample =
      'schema-version = 1\n\n[package]\ntitle = "VegaStremio"\nversion = "1.0.2"\nbuild-number = 3\n';
    expect(readManifestVersion(sample)).toEqual({
      version: '1.0.2',
      buildNumber: 3,
    });
    const updated = updateManifestVersion(sample, '1.1.0', 4);
    expect(readManifestVersion(updated)).toEqual({
      version: '1.1.0',
      buildNumber: 4,
    });
  });
});
