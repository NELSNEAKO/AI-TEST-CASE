const fs = require('fs-extra');
const path = require('path');
const { glob } = require('glob');

const DEFAULT_PATTERNS = ['**/*.js', '**/*.ts', '**/*.vue'];

const DEFAULT_IGNORES = ['**/node_modules/**', '**/.git/**', '**/dist/**', '**/build/**'];

async function scanCodeFiles(rootDir, patterns = DEFAULT_PATTERNS, ignores = DEFAULT_IGNORES) {
  const files = new Set();

  for (const pattern of patterns) {
    const matches = await glob(pattern, {
      cwd: rootDir,
      ignore: ignores,
      nodir: true,
      absolute: true,
    });

    matches.forEach((f) => files.add(path.normalize(f)));
  }

  return [...files];
}

async function readFileContent(filePath) {
  return fs.readFile(filePath, 'utf8');
}

module.exports = {
  scanCodeFiles,
  readFileContent,
  DEFAULT_PATTERNS,
  DEFAULT_IGNORES,
};
