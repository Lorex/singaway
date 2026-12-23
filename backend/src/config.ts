import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(currentDir, '../../.env');
const localEnvPath = path.resolve(currentDir, '../.env');

dotenv.config({ path: rootEnvPath });
dotenv.config({ path: localEnvPath });

const parsedPort = Number(process.env.PORT ?? 3001);
const parsedTtl = Number(process.env.CACHE_TTL_SECONDS ?? 600);

export const config = {
  port: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3001,
  cacheTtlSeconds: Number.isFinite(parsedTtl) && parsedTtl > 0 ? parsedTtl : 600,
  serpApiKey: process.env.SERPAPI_KEY?.trim() ?? '',
  aviationStackKey: process.env.AVIATIONSTACK_KEY?.trim() ?? '',
};
