import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { loadConfig } from './config/app-config';

async function bootstrap(): Promise<void> {
  if (existsSync('.env')) process.loadEnvFile('.env');
  // Konfiguratsiya xato bo'lsa (masalan, production'da qisqa JWT siri) — ishga tushmaydi.
  const config = loadConfig();

  const app = await NestFactory.create(AppModule);
  configureApp(app);
  await app.listen(config.port);
  new Logger('Bootstrap').log(`API listening on :${config.port}/api/v1 (${config.nodeEnv})`);
}

bootstrap().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
