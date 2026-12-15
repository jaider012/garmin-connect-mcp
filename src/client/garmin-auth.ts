import { exchangeOAuth1ForOAuth2, exchangeTicketForOAuth1, fetchProfile, GARMIN_CONNECT_API, USER_AGENT_MOBILE } from './garmin-oauth';
import { EMPTY_TOKENS, type GarminTokens, type TokenStore } from './garmin-tokens';

const MAX_REQUEST_RETRIES = 3;
const TOKEN_EXPIRY_BUFFER_SECONDS = 60;

export type RequestOptions = {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
};

export type GarminAuthOptions = {
  store: TokenStore;
  getLoginTicket?: () => Promise<string>;
};

export class GarminApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export class GarminAuth {
  private store: TokenStore;
  private getLoginTicket?: () => Promise<string>;
  private tokens: GarminTokens = { ...EMPTY_TOKENS };
  private hasLoadedTokens = false;

  constructor(options: GarminAuthOptions) {
    this.store = options.store;
    this.getLoginTicket = options.getLoginTicket;
  }

  get displayName(): string {
    return this.tokens.profile?.displayName ?? '';
  }

  get userProfilePk(): number {
    return this.tokens.profile?.profileId ?? 0;
  }

  async loadTokens(): Promise<void> {
    this.tokens = await this.store.load();
    this.hasLoadedTokens = true;
  }

  async request<T>(endpoint: string, options?: RequestOptions): Promise<T> {
    await this.ensureAuthenticated();

    const url = endpoint.startsWith('http') ? endpoint : `${GARMIN_CONNECT_API}${endpoint}`;
    const method = (options?.method ?? 'GET').toUpperCase();
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.tokens.oauth2!.access_token}`,
      'User-Agent': USER_AGENT_MOBILE,
      ...options?.headers,
    };

    if (options?.body !== undefined && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    const body =
      options?.body === undefined
        ? undefined
        : typeof options.body === 'string'
          ? options.body
          : JSON.stringify(options.body);

    for (let attempt = 0; attempt <= MAX_REQUEST_RETRIES; attempt++) {
      const response = await fetch(url, { method, headers, body });

      if (response.ok) return parseBody<T>(await response.text());

      const status = response.status;

      if (status === 401 && attempt === 0) {
        await this.refreshOrRelogin();
        headers.Authorization = `Bearer ${this.tokens.oauth2!.access_token}`;
        continue;
      }

      if ((status === 429 || status >= 500) && attempt < MAX_REQUEST_RETRIES) {
        await new Promise((resolve) => setTimeout(resolve, Math.pow(2, attempt) * 1000));
        continue;
      }

      const text = await response.text();
      throw new GarminApiError(status, `Garmin API ${method} ${endpoint} failed with status ${status}: ${text.slice(0, 200)}`);
    }

    throw new Error('Max retries exceeded');
  }

  async ensureAuthenticated(): Promise<void> {
    if (!this.hasLoadedTokens) await this.loadTokens();

    const { oauth1, oauth2, profile } = this.tokens;

    if (oauth2 && !this.isOAuth2Expired() && profile) return;

    if (oauth2 && !this.isOAuth2Expired()) {
      this.tokens.profile = await fetchProfile(oauth2);
      await this.store.save(this.tokens);
      return;
    }

    if (oauth1) {
      await this.refreshFromOAuth1();
      return;
    }

    await this.login();
  }

  private async refreshFromOAuth1(): Promise<void> {
    this.tokens.oauth2 = await exchangeOAuth1ForOAuth2(this.tokens.oauth1!);
    if (!this.tokens.profile) this.tokens.profile = await fetchProfile(this.tokens.oauth2);
    await this.store.save(this.tokens);
  }

  private async refreshOrRelogin(): Promise<void> {
    if (this.tokens.oauth1) {
      try {
        await this.refreshFromOAuth1();
        return;
      } catch (error) {
        console.error('OAuth2 refresh failed, will re-login:', error);
      }
    }

    await this.login();
  }

  private async login(): Promise<void> {
    if (!this.getLoginTicket) {
      throw new Error(
        'No valid Garmin tokens available and interactive login is not possible here. ' +
          'Run "npm run setup" locally, then "npm run tokens:upload" to refresh the stored tokens.',
      );
    }

    console.error('Authenticating with Garmin Connect...');

    const ticket = await this.getLoginTicket();
    const oauth1 = await exchangeTicketForOAuth1(ticket);
    const oauth2 = await exchangeOAuth1ForOAuth2(oauth1);
    const profile = await fetchProfile(oauth2);
    this.tokens = { oauth1, oauth2, profile };
    await this.store.save(this.tokens);

    console.error('Authentication successful');
  }

  private isOAuth2Expired(): boolean {
    const oauth2 = this.tokens.oauth2;
    if (!oauth2) return true;
    return oauth2.expires_at < Math.floor(Date.now() / 1000) + TOKEN_EXPIRY_BUFFER_SECONDS;
  }
}

function parseBody<T>(text: string): T {
  if (!text) return null as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return text as T;
  }
}
