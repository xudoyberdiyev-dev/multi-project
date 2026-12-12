import { INestApplication } from '@nestjs/common';
import { ProblemFilter } from './common/errors/problem.filter';
import { createValidationPipe } from './common/validation/validation';

export const API_PREFIX = 'api/v1';

/** main.ts va e2e testlar uchun umumiy sozlamalar. */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix(API_PREFIX);
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new ProblemFilter());
  app.enableShutdownHooks();
}
