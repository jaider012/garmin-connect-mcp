import { EMPTY_TOKENS, type GarminTokens, type TokenStore } from './garmin-tokens';

export const KV_TOKENS_KEY = 'garmin-tokens';

export type KeyValueStore = {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
};

export class KvTokenStore implements TokenStore {
  private kv: KeyValueStore;

  constructor(kv: KeyValueStore) {
    this.kv = kv;
  }

  async load(): Promise<GarminTokens> {
    const raw = await this.kv.get(KV_TOKENS_KEY);
    if (!raw) return { ...EMPTY_TOKENS };
    const parsed = JSON.parse(raw) as Partial<GarminTokens>;
    return {
      oauth1: parsed.oauth1 ?? null,
      oauth2: parsed.oauth2 ?? null,
      profile: parsed.profile ?? null,
    };
  }

  async save(tokens: GarminTokens): Promise<void> {
    await this.kv.put(KV_TOKENS_KEY, JSON.stringify(tokens));
  }
}
