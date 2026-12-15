import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { GarminAuth, GarminClient } from './client';
import { FileTokenStore } from './client/file-token-store';
import { createSsoTicketProvider } from './client/garmin-sso';
import { createGarminServer } from './server';

const GARMIN_EMAIL = process.env.GARMIN_EMAIL;
const GARMIN_PASSWORD = process.env.GARMIN_PASSWORD;

if (!GARMIN_EMAIL || !GARMIN_PASSWORD) {
  console.error(
    'Error: GARMIN_EMAIL and GARMIN_PASSWORD environment variables are required.\n' +
      'Set them when adding this MCP server:\n' +
      '  claude mcp add garmin -e GARMIN_EMAIL=you@email.com -e GARMIN_PASSWORD=yourpass -- npx -y @nicolasvegam/garmin-connect-mcp',
  );
  process.exit(1);
}

async function main(): Promise<void> {
  const auth = new GarminAuth({
    store: new FileTokenStore(),
    getLoginTicket: createSsoTicketProvider(GARMIN_EMAIL!, GARMIN_PASSWORD!),
  });
  await auth.loadTokens();

  const server = createGarminServer(new GarminClient(auth));
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Garmin Connect MCP server running on stdio');
}

main().catch((error) => {
  console.error('Fatal error starting server:', error);
  process.exit(1);
});
