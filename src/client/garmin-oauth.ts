import OAuth from 'oauth-1.0a';
import crypto from 'node:crypto';
import type { OAuth1Token, OAuth2Token, UserProfile } from './garmin-tokens';

const OAUTH_CONSUMER_URL = 'https://thegarth.s3.amazonaws.com/oauth_consumer.json';
export const GARMIN_CONNECT_API = 'https://connectapi.garmin.com';
const OAUTH_PREAUTHORIZED = `${GARMIN_CONNECT_API}/oauth-service/oauth/preauthorized`;
const OAUTH_EXCHANGE = `${GARMIN_CONNECT_API}/oauth-service/oauth/exchange/user/2.0`;
const PROFILE_URL = `${GARMIN_CONNECT_API}/userprofile-service/socialProfile`;
export const SSO_EMBED = 'https://sso.garmin.com/sso/embed';

export const USER_AGENT_MOBILE = 'com.garmin.android.apps.connectmobile';

type OAuthConsumer = {
  consumer_key: string;
  consumer_secret: string;
};

let cachedConsumer: OAuthConsumer | null = null;

async function readOk(response: Response, context: string): Promise<string> {
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${context} failed with status ${response.status}: ${text.slice(0, 200)}`);
  }
  return text;
}

async function getConsumer(): Promise<OAuthConsumer> {
  if (cachedConsumer) return cachedConsumer;
  const response = await fetch(OAUTH_CONSUMER_URL);
  cachedConsumer = JSON.parse(await readOk(response, 'OAuth consumer fetch')) as OAuthConsumer;
  return cachedConsumer;
}

async function createSigner(): Promise<OAuth> {
  const consumer = await getConsumer();
  return new OAuth({
    consumer: { key: consumer.consumer_key, secret: consumer.consumer_secret },
    signature_method: 'HMAC-SHA1',
    hash_function: (baseString, key) => crypto.createHmac('sha1', key).update(baseString).digest('base64'),
  });
}

export async function exchangeTicketForOAuth1(ticket: string): Promise<OAuth1Token> {
  const oauth = await createSigner();
  const url = `${OAUTH_PREAUTHORIZED}?${new URLSearchParams({
    ticket,
    'login-url': SSO_EMBED,
    'accepts-mfa-tokens': 'true',
  })}`;
  const authHeader = oauth.toHeader(oauth.authorize({ url, method: 'GET' }));

  const response = await fetch(url, {
    headers: { ...authHeader, 'User-Agent': USER_AGENT_MOBILE },
  });
  const params = new URLSearchParams(await readOk(response, 'OAuth1 ticket exchange'));
  const oauthToken = params.get('oauth_token');
  const oauthTokenSecret = params.get('oauth_token_secret');

  if (!oauthToken || !oauthTokenSecret) throw new Error('Failed to obtain OAuth1 token');

  return { oauth_token: oauthToken, oauth_token_secret: oauthTokenSecret };
}

export async function exchangeOAuth1ForOAuth2(oauth1Token: OAuth1Token): Promise<OAuth2Token> {
  const oauth = await createSigner();
  const token: OAuth.Token = { key: oauth1Token.oauth_token, secret: oauth1Token.oauth_token_secret };
  const authData = oauth.authorize({ url: OAUTH_EXCHANGE, method: 'POST' }, token);

  const queryParams = new URLSearchParams();
  for (const [key, value] of Object.entries(authData)) {
    queryParams.set(key, String(value));
  }

  const response = await fetch(`${OAUTH_EXCHANGE}?${queryParams}`, {
    method: 'POST',
    headers: {
      'User-Agent': USER_AGENT_MOBILE,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
  });
  const data = JSON.parse(await readOk(response, 'OAuth2 exchange')) as OAuth2Token;

  const now = Math.floor(Date.now() / 1000);
  return {
    ...data,
    expires_at: now + data.expires_in,
    refresh_token_expires_at: now + data.refresh_token_expires_in,
  };
}

export async function fetchProfile(oauth2Token: OAuth2Token): Promise<UserProfile> {
  const response = await fetch(PROFILE_URL, {
    headers: {
      Authorization: `Bearer ${oauth2Token.access_token}`,
      'User-Agent': USER_AGENT_MOBILE,
    },
  });
  const data = JSON.parse(await readOk(response, 'Profile fetch')) as Record<string, unknown>;

  const displayName = data.displayName as string;
  const profileId = (data.profileId as number) ?? (data.userProfileNumber as number);

  if (!displayName) throw new Error('Failed to get display name from profile');

  return { displayName, profileId };
}
