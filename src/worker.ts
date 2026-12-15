import OAuthProvider, { AuthorizationError, CimdFetchError, type ConsentDescription, type OAuthHelpers } from '@cloudflare/workers-oauth-provider';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { GarminAuth, GarminClient, KvTokenStore } from './client';
import { createGarminServer } from './server';

type Env = {
  OAUTH_KV: KVNamespace;
  GARMIN_TOKENS: KVNamespace;
  ACCESS_PASSPHRASE: string;
  OAUTH_PROVIDER: OAuthHelpers;
};

const MCP_ROUTE = '/mcp';
const OWNER_USER_ID = 'owner';
const SCOPE = 'garmin';
const PASSPHRASE_MIN_LENGTH = 24;

const mcpHandler = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const auth = new GarminAuth({ store: new KvTokenStore(env.GARMIN_TOKENS) });
    try {
      await auth.ensureAuthenticated();
    } catch (error) {
      console.error('Garmin authentication failed:', error);
      const message = error instanceof Error ? error.message : 'Garmin authentication failed';
      return new Response(message, { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }

    const server = createGarminServer(new GarminClient(auth));
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    return transport.handleRequest(request);
  },
};

const defaultHandler = {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== '/authorize') return new Response('Not found', { status: 404 });

    try {
      if (request.method === 'GET') return await showConsent(request, env);
      if (request.method === 'POST') return await handleConsent(request, env);
      return new Response('Method not allowed', { status: 405 });
    } catch (error) {
      if (error instanceof AuthorizationError && error.redirectTo) {
        return Response.redirect(error.redirectTo, 302);
      }
      if (error instanceof AuthorizationError || error instanceof CimdFetchError) {
        const message = error instanceof AuthorizationError ? error.description : 'This app could not be verified.';
        return new Response(escapeHtml(message), { status: 400, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
      throw error;
    }
  },
};

async function showConsent(request: Request, env: Env): Promise<Response> {
  const oauth = env.OAUTH_PROVIDER;
  const authRequest = await oauth.parseAuthRequest(request);
  const details = await oauth.describeConsent(authRequest);
  const consent = await oauth.beginConsent(authRequest);
  consent.headers.set('Content-Type', 'text/html; charset=utf-8');
  return new Response(renderConsentPage(details, consent.handle), { headers: consent.headers });
}

async function handleConsent(request: Request, env: Env): Promise<Response> {
  const oauth = env.OAUTH_PROVIDER;
  const form = await request.formData();
  const handle = String(form.get('handle') ?? '');
  const passphrase = String(form.get('passphrase') ?? '');

  const isApproved = form.get('decision') === 'approve' && (await isValidPassphrase(passphrase, env.ACCESS_PASSPHRASE));

  if (!isApproved) {
    const denied = await oauth.denyConsent(request, handle);
    denied.headers.set('Location', denied.redirectTo);
    return new Response(null, { status: 302, headers: denied.headers });
  }

  const approved = await oauth.approveConsent(request, handle);
  const { redirectTo } = await oauth.completeAuthorization({
    request: approved.request,
    userId: OWNER_USER_ID,
    metadata: {},
    scope: approved.request.scope,
    props: { userId: OWNER_USER_ID },
  });
  approved.headers.set('Location', redirectTo);
  return new Response(null, { status: 302, headers: approved.headers });
}

async function isValidPassphrase(candidate: string, expected: string | undefined): Promise<boolean> {
  if (!expected || expected.length < PASSPHRASE_MIN_LENGTH) {
    console.error(`ACCESS_PASSPHRASE secret is missing or shorter than ${PASSPHRASE_MIN_LENGTH} characters`);
    return false;
  }
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(candidate)),
    crypto.subtle.digest('SHA-256', encoder.encode(expected)),
  ]);
  return crypto.subtle.timingSafeEqual(a, b);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

function renderConsentPage(details: ConsentDescription, handle: string): string {
  const name = escapeHtml(details.clientName);
  const origin = details.clientDomain
    ? `Published by <strong>${escapeHtml(details.clientDomain)}</strong>.`
    : 'This app registered itself; its name is not verified.';
  const loopbackWarning = details.redirectIsLoopback
    ? '<p><strong>This sends access to an app on your computer.</strong> Continue only if you just started connecting from it.</p>'
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Connect ${name} to Garmin MCP</title>
<style>
body{font-family:system-ui,sans-serif;max-width:420px;margin:48px auto;padding:0 16px;line-height:1.5}
input[type=password]{width:100%;padding:10px;font-size:16px;box-sizing:border-box}
button{padding:10px 16px;font-size:16px;margin-right:8px}
</style>
</head>
<body>
<h1>Allow ${name} to read your Garmin data?</h1>
<p>${origin} Access will be sent to <strong>${escapeHtml(details.redirectHost)}</strong>.</p>
${loopbackWarning}
<form method="post">
<input type="hidden" name="handle" value="${escapeHtml(handle)}">
<p><label>Access passphrase<br><input type="password" name="passphrase" autocomplete="current-password" required></label></p>
<p><button name="decision" value="approve">Allow</button><button name="decision" value="deny" formnovalidate>Deny</button></p>
</form>
</body>
</html>`;
}

const providers = new Map<string, OAuthProvider<Env>>();

function getProvider(origin: string): OAuthProvider<Env> {
  let provider = providers.get(origin);
  if (!provider) {
    provider = new OAuthProvider<Env>({
      apiRoute: MCP_ROUTE,
      apiHandler: mcpHandler,
      defaultHandler,
      authorizeEndpoint: '/authorize',
      tokenEndpoint: '/oauth/token',
      clientRegistrationEndpoint: '/oauth/register',
      clientIdMetadataDocumentEnabled: true,
      scopesSupported: [SCOPE, 'offline_access'],
      requiredScopes: [SCOPE],
      resourceMetadata: {
        resource: `${origin}${MCP_ROUTE}`,
        resource_name: 'Garmin Connect MCP',
      },
    });
    providers.set(origin, provider);
  }
  return provider;
}

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return getProvider(new URL(request.url).origin).fetch(request, env, ctx);
  },
};
