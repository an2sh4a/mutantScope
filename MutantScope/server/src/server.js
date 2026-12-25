import app from './app.js';
import { connectDatabase } from './db.js';
import { config } from './config.js';
import fs from 'node:fs/promises';

await fs.mkdir(config.workspaceRoot, { recursive: true });
await connectDatabase();
app.listen(config.port, () => console.log(`tScope API listening on http://localhost:${config.port}`));
