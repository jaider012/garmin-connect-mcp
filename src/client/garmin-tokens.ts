export type OAuth1Token = {
  oauth_token: string;
  oauth_token_secret: string;
};

export type OAuth2Token = {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  expires_at: number;
  refresh_token_expires_in: number;
  refresh_token_expires_at: number;
};

export type UserProfile = {
  displayName: string;
  profileId: number;
};

export type GarminTokens = {
  oauth1: OAuth1Token | null;
  oauth2: OAuth2Token | null;
  profile: UserProfile | null;
};

export interface TokenStore {
  load(): Promise<GarminTokens>;
  save(tokens: GarminTokens): Promise<void>;
}

export const EMPTY_TOKENS: GarminTokens = { oauth1: null, oauth2: null, profile: null };
