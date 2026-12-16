import { existsSync } from 'node:fs';
import { join } from 'node:path';

// Test muhiti: faqat .env.test dagi lokal test bazasi ishlatiladi.
const envFile = join(__dirname, '..', '.env.test');
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}
process.env.NODE_ENV = 'test';
