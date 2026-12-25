import 'dotenv/config';
import path from 'node:path';

const root = path.resolve(process.env.WORKSPACE_ROOT || './runtime/workspaces');

export const config = {
  port: Number(process.env.PORT || 4000),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/tscope',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  workspaceRoot: root,
  dockerImage: process.env.DOCKER_IMAGE || 'node:22-alpine',
  maxMutants: Math.min(Number(process.env.MAX_MUTANTS || 100), 500),
  mutantTimeoutMs: Math.min(Number(process.env.MUTANT_TIMEOUT_MS || 15000), 120000),
};
