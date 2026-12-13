import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export function configureOpenApi(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('Portfolio Orders API')
    .setVersion('1.0')
    .setDescription(
      'Generate and retrieve portfolio order instructions. Financial values are decimal strings. The weekday scheduling model uses configured local market hours and returns UTC timestamps.',
    )
    .build();
  SwaggerModule.setup('docs', app, () =>
    SwaggerModule.createDocument(app, config),
  );
}
