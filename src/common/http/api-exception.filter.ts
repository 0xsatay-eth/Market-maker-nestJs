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
    const status = getHttpStatus(exception);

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
    const payload =
      typeof body === 'object' && body !== null
        ? (body as { code?: unknown; message?: unknown; details?: unknown })
        : {};

    // Express and Nest parser errors can include snippets of the request.
    const hasPublicCode = typeof payload.code === 'string';
    let message = 'Request failed.';
    if (status === Number(HttpStatus.PAYLOAD_TOO_LARGE)) {
      message = 'Request body is too large.';
    } else if (status === Number(HttpStatus.BAD_REQUEST) && !hasPublicCode) {
      message = 'Invalid request syntax.';
    } else if (typeof payload.message === 'string') {
      message = payload.message;
    } else if (typeof body === 'string') {
      message = body;
    }

    response.status(status).json({
      code: hasPublicCode ? payload.code : fallbackCode,
      message,
      ...(Array.isArray(payload.details) ? { details: payload.details } : {}),
    });
  }
}

function getHttpStatus(exception: unknown): number {
  if (exception instanceof HttpException) return exception.getStatus();

  // Express body-parser reports 4xx errors with the http-errors shape.
  if (
    exception instanceof Error &&
    'expose' in exception &&
    exception.expose === true &&
    'statusCode' in exception &&
    typeof exception.statusCode === 'number' &&
    Number.isInteger(exception.statusCode) &&
    exception.statusCode >= 400 &&
    exception.statusCode < 500
  ) {
    return exception.statusCode;
  }

  return HttpStatus.INTERNAL_SERVER_ERROR;
}
