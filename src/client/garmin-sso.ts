import axios from 'axios';
import { wrapper } from 'axios-cookiejar-support';
import { CookieJar } from 'tough-cookie';
import { SSO_EMBED } from './garmin-oauth';

const SSO_SIGNIN = 'https://sso.garmin.com/sso/signin';
const SSO_ORIGIN = 'https://sso.garmin.com';
const SSO_VERIFY_MFA = 'https://sso.garmin.com/sso/verifyMFA/loginEnterMfaCode';

const SSO_CLIENT_ID = 'GarminConnect';
const SSO_LOCALE = 'en';
const SSO_WIDGET_ID = 'gauth-widget';

const USER_AGENT_BROWSER =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const CSRF_REGEX = /name="_csrf"\s+value="(.+?)"/;
const TICKET_REGEX = /ticket=([^"]+)"/;
const TITLE_REGEX = /<title>(.+?)<\/title>/;

export function createSsoTicketProvider(
  email: string,
  password: string,
  promptMfa?: () => Promise<string>,
): () => Promise<string> {
  return () => getLoginTicket(email, password, promptMfa);
}

async function getLoginTicket(email: string, password: string, promptMfa?: () => Promise<string>): Promise<string> {
  const jar = new CookieJar();
  const ssoClient = wrapper(axios.create({ jar, withCredentials: true }));

  await ssoClient.get(SSO_EMBED, {
    params: { clientId: SSO_CLIENT_ID, locale: SSO_LOCALE, service: SSO_EMBED },
    headers: { 'User-Agent': USER_AGENT_BROWSER },
  });

  const signinParams = {
    id: SSO_WIDGET_ID,
    embedWidget: true,
    locale: SSO_LOCALE,
    gauthHost: SSO_EMBED,
  };

  const signinResponse = await ssoClient.get(SSO_SIGNIN, {
    params: signinParams,
    headers: { 'User-Agent': USER_AGENT_BROWSER },
  });

  const csrfMatch = CSRF_REGEX.exec(signinResponse.data);
  if (!csrfMatch) throw new Error('Failed to extract CSRF token from SSO');

  const postParams = {
    ...signinParams,
    clientId: SSO_CLIENT_ID,
    service: SSO_EMBED,
    source: SSO_EMBED,
    redirectAfterAccountLoginUrl: SSO_EMBED,
    redirectAfterAccountCreationUrl: SSO_EMBED,
  };

  const postHeaders = {
    'Content-Type': 'application/x-www-form-urlencoded',
    'User-Agent': USER_AGENT_BROWSER,
    Origin: SSO_ORIGIN,
    Referer: SSO_SIGNIN,
    Dnt: '1',
  };

  const loginResponse = await ssoClient.post(
    SSO_SIGNIN,
    new URLSearchParams({
      username: email,
      password,
      embed: 'true',
      _csrf: csrfMatch[1]!,
    }).toString(),
    { params: postParams, headers: postHeaders },
  );

  let responseHtml: string = loginResponse.data;
  const title = TITLE_REGEX.exec(responseHtml)?.[1] ?? '';

  if (title.includes('MFA')) {
    if (!promptMfa) {
      throw new Error(
        'MFA is required but no MFA handler is available. Run "npm run setup" to authenticate interactively.',
      );
    }

    const mfaCsrfMatch = CSRF_REGEX.exec(responseHtml);
    if (!mfaCsrfMatch) throw new Error('Failed to extract CSRF token for MFA');

    const mfaCode = await promptMfa();

    const mfaResponse = await ssoClient.post(
      SSO_VERIFY_MFA,
      new URLSearchParams({
        'mfa-code': mfaCode,
        embed: 'true',
        _csrf: mfaCsrfMatch[1]!,
        fromPage: 'setupEnterMfaCode',
      }).toString(),
      { params: postParams, headers: postHeaders },
    );

    responseHtml = mfaResponse.data;
  }

  const ticketMatch = TICKET_REGEX.exec(responseHtml);
  if (!ticketMatch) throw new Error('Login failed: invalid credentials or MFA verification failed');

  return ticketMatch[1]!;
}
