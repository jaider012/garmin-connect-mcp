import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EMPTY_TOKENS, type GarminTokens, type TokenStore } from './garmin-tokens';

export const TOKEN_DIR = path.join(os.homedir(), '.garmin-mcp');
const OAUTH1_TOKEN_FILE = 'oauth1_token.json';
const OAUTH2_TOKEN_FILE = 'oauth2_token.json';
const PROFILE_FILE = 'profile.json';

function readJson<T>(file: string): T | null {
  const filePath = path.join(TOKEN_DIR, file);
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
}

function writeJson(file: string, value: unknown): void {
  fs.writeFileSync(path.join(TOKEN_DIR, file), JSON.stringify(value, null, 2), { mode: 0o600 });
}

export class FileTokenStore implements TokenStore {
  async load(): Promise<GarminTokens> {
    try {
      return {
        oauth1: readJson(OAUTH1_TOKEN_FILE),
        oauth2: readJson(OAUTH2_TOKEN_FILE),
        profile: readJson(PROFILE_FILE),
      };
    } catch {
      return { ...EMPTY_TOKENS };
    }
  }

  async save(tokens: GarminTokens): Promise<void> {
    if (!fs.existsSync(TOKEN_DIR)) {
      fs.mkdirSync(TOKEN_DIR, { recursive: true, mode: 0o700 });
    }
    if (tokens.oauth1) writeJson(OAUTH1_TOKEN_FILE, tokens.oauth1);
    if (tokens.oauth2) writeJson(OAUTH2_TOKEN_FILE, tokens.oauth2);
    if (tokens.profile) writeJson(PROFILE_FILE, tokens.profile);
  }
}
