import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tokenDir = path.join(os.homedir(), '.garmin-mcp');

function readToken(file) {
  const filePath = path.join(tokenDir, file);
  if (!fs.existsSync(filePath)) {
    console.error(`Missing ${filePath}. Run "npm run setup" first.`);
    process.exit(1);
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

const tokens = {
  oauth1: readToken('oauth1_token.json'),
  oauth2: readToken('oauth2_token.json'),
  profile: readToken('profile.json'),
};

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'garmin-mcp-'));
const tmpFile = path.join(tmpDir, 'tokens.json');
fs.writeFileSync(tmpFile, JSON.stringify(tokens), { mode: 0o600 });

try {
  const result = spawnSync(
    'npx',
    ['wrangler', 'kv', 'key', 'put', 'garmin-tokens', '--binding', 'GARMIN_TOKENS', '--path', tmpFile, '--remote'],
    { stdio: 'inherit' },
  );
  if (result.status !== 0) process.exit(result.status ?? 1);
  console.error(`Uploaded Garmin tokens for ${tokens.profile.displayName} to the GARMIN_TOKENS namespace.`);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
