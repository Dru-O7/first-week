// Vite already compiles the game's TypeScript, so the simulator needs no extra tool.
import { createServer } from 'vite';

const server = await createServer({ configFile: false, logLevel: 'error', server: { middlewareMode: true, ws: false }, appType: 'custom' });
try {
  await server.ssrLoadModule('/tools/sim.ts');
} finally {
  await server.close();
}
