import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { createSwaggerDocsGuard } from './common/swagger-basic-auth';

async function bootstrap() {
  // Canvas/template documents may contain hundreds of Fabric objects. Replace Nest's
  // small default JSON parser limit with an explicit bounded cap that matches the
  // template API (6 MiB request envelope / 5 MiB document), without leaving bodies unbounded.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { cors: false, bodyParser: false });
  // Derrière le proxy Next (rewrite /api/v1, passerelle /api/admin/cms), toutes
  // les requêtes reproxyées arrivent de 127.0.0.1 : sans trust proxy, le
  // throttler d'Express est clé sur cette IP unique et tout le monde partage
  // le même seau (429 en rafale sur l'admin). Le middleware Next pose `x-forwarded-for` avec
  // l'IP réelle du visiteur —1 saut de proxy de confiance suffit.
  app.set('trust proxy', 1);
  app.useBodyParser('json', { limit: '6mb' });
  app.useBodyParser('urlencoded', { limit: '6mb', extended: true });
  const config = app.get(ConfigService);

  const prefix = config.get<string>('API_PREFIX') || 'api/v1';
  app.setGlobalPrefix(prefix);

  const origins = String(config.get('CORS_ORIGINS') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.enableCors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (origins.includes(origin)) return cb(null, true);
      if ((config.get('NODE_ENV') || 'development') !== 'production') return cb(null, true);
      return cb(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Accept-Language', 'x-lang', 'x-locale', 'x-api-key'],
  });

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    }),
  );

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  const swagger = new DocumentBuilder()
    .setTitle('SARI CMS API')
    .setDescription(
      'Backend NestJS du CMS SARI Système. Multi-driver (MySQL / PostgreSQL / MongoDB / JSON), ' +
        'RBAC, 2FA TOTP optionnelle, soft-delete + corbeille, journal d’audit.',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .addTag('auth', 'Authentification JWT + 2FA')
    .addTag('users', 'Utilisateurs')
    .addTag('roles', 'Rôles')
    .addTag('permissions', 'Permissions')
    .addTag('pages', 'Pages légales / à propos / génériques')
    .addTag('faqs', 'FAQ')
    .addTag('testimonials', 'Témoignages')
    .addTag('menus', 'Menus de navigation')
    .addTag('contact', 'Coordonnées et messages')
    .addTag('translations', 'Traductions de contenu')
    .addTag('audit', 'Journal d’activité')
    .addTag('news', 'Actualités')
    .addTag('events', 'Événements')
    .addTag('products', 'Catalogue produits')
    .addTag('services', 'Prestations')
    .addTag('partners', 'Partenaires')
    .addTag('careers', 'Offres d’emploi')
    .addTag('solutions', 'Catégories de solutions')
    .addTag('hero', 'Slides hero')
    .addTag('home', 'Blocs de la page d’accueil')
    .addTag('newsletter', 'Abonné·es à la newsletter')
    .addTag('public', 'Endpoints publics vitrine')
    .addTag('health', 'Santé')
    .build();

  app.use(
    createSwaggerDocsGuard({
      username: config.get<string>('API_DOCS_USERNAME'),
      password: config.get<string>('API_DOCS_PASSWORD'),
      isProduction: (config.get<string>('NODE_ENV') || 'development') === 'production',
      prefix,
    }),
  );

  const document = SwaggerModule.createDocument(app, swagger);
  SwaggerModule.setup(`${prefix}/docs`, app, document, {
    swaggerOptions: { persistAuthorization: true },
  });

  const port = Number(config.get('PORT') || process.env.PORT || 3001);
  const host = config.get<string>('HOST') || '0.0.0.0';
  await app.listen(port, host);
  // eslint-disable-next-line no-console
  console.log(`SARI CMS API listening on http://${host}:${port}/${prefix}`);
  // eslint-disable-next-line no-console
  console.log(`Swagger UI → http://${host}:${port}/${prefix}/docs`);
}

bootstrap();
