import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AllExceptionsFilter } from './common/filters/http-exception.filter';
import { validateEnv, type AppEnv } from './config/env.schema';

export function configureApp(app: INestApplication): AppEnv {
  const env = validateEnv(process.env);

  if (env.TRUST_PROXY) {
    const httpAdapter = app.getHttpAdapter().getInstance() as {
      set?: (k: string, v: unknown) => void;
    };
    if (typeof httpAdapter.set === 'function') {
      httpAdapter.set('trust proxy', 1);
    }
  }

  app.setGlobalPrefix('api/v1');
  app.use(helmet());
  app.use(cookieParser());

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin || env.CORS_ORIGINS_LIST.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'x-request-id',
      'x-bootstrap-token',
      'idempotency-key',
    ],
    exposedHeaders: ['x-request-id', 'Content-Disposition'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
    }),
  );

  app.useGlobalFilters(new AllExceptionsFilter());

  if (env.SWAGGER_ENABLED) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Jute Manufacturing Business Management API')
      .setDescription('Modular monolith REST API (/api/v1)')
      .setVersion('1.0.0')
      .addCookieAuth(env.SESSION_COOKIE_NAME)
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/v1/docs', app, document);
  }

  return env;
}
