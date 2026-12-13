import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    if (status >= 500) {
      this.logger.error({
        message: 'Unhandled HTTP error',
        requestId: response.getHeader('X-Request-Id'),
      });
      response.status(status).json({
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred.',
      });
      return;
    }

    const body =
      exception instanceof HttpException ? exception.getResponse() : null;
    const fallbackCode = HttpStatus[status] ?? 'HTTP_ERROR';
    const fallbackMessage = typeof body === 'string' ? body : 'Request failed.';
    const payload =
      typeof body === 'object' && body !== null
        ? (body as { code?: unknown; message?: unknown; details?: unknown })
        : {};

    response.status(status).json({
      code: typeof payload.code === 'string' ? payload.code : fallbackCode,
      message:
        typeof payload.message === 'string' ? payload.message : fallbackMessage,
      ...(Array.isArray(payload.details) ? { details: payload.details } : {}),
    });
  }
}
