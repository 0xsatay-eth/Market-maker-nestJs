import {
  type ArgumentMetadata,
  BadRequestException,
  INestApplication,
  Logger,
  ValidationPipe,
} from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { ApiExceptionFilter } from './api-exception.filter';

class HttpValidationPipe extends ValidationPipe {
  override transform(
    value: unknown,
    metadata: ArgumentMetadata,
  ): Promise<unknown> {
    // Nest and class-transformer strip these fields before whitelist validation.
    const pending: unknown[] = [value];
    while (pending.length > 0) {
      const node = pending.pop();
      if (node === null || typeof node !== 'object') continue;

      for (const [key, child] of Object.entries(node) as [string, unknown][]) {
        if (key === 'prototype' || Object.hasOwn(Object.prototype, key)) {
          throw new BadRequestException({
            code: 'VALIDATION_ERROR',
            message: 'Request contains an unsupported property.',
          });
        }
        if (child !== null && typeof child === 'object') pending.push(child);
      }
    }
    return super.transform(value, metadata);
  }
}

export function configureHttp(app: INestApplication): void {
  const logger = new Logger('HTTP');
  app.use((request: Request, response: Response, next: NextFunction) => {
    const start = performance.now();
    const requestId = randomUUID();
    response.setHeader('X-Request-Id', requestId);
    response.once('finish', () => {
      logger.log({
        method: request.method,
        path: request.path,
        status: response.statusCode,
        durationMs: Number((performance.now() - start).toFixed(3)),
        requestId,
      });
    });
    next();
  });

  app.useGlobalFilters(new ApiExceptionFilter());
  app.useGlobalPipes(
    new HttpValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      forbidUnknownValues: true,
      validationError: { target: false, value: false },
      exceptionFactory: (errors) =>
        new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed.',
          details: errors,
        }),
    }),
  );
}
