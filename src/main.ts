import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { config as loadDotenv } from 'dotenv';
import { AppModule } from './app.module';
import { configureHttp } from './common/http/configure-http';
import { configureOpenApi } from './common/http/configure-openapi';
import { loadApplicationConfig } from './config/application.config';

async function bootstrap(): Promise<void> {
  const { error } = loadDotenv({ quiet: true });
  if (error && (error as NodeJS.ErrnoException).code !== 'ENOENT') {
    throw new Error('Unable to read .env', { cause: error });
  }

  const config = loadApplicationConfig(process.env);
  const app = await NestFactory.create(AppModule.register(config), {
    abortOnError: false,
  });
  try {
    configureHttp(app);
    configureOpenApi(app);
    await app.listen(config.port);
  } catch (error) {
    await app.close();
    throw error;
  }
}

bootstrap().catch((error: unknown) => {
  new Logger('Bootstrap').error(
    error instanceof Error ? error.message : 'Unexpected startup failure',
  );
  process.exitCode = 1;
});
