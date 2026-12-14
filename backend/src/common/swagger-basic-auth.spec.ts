import type { NextFunction, Request, Response } from 'express';
import { createSwaggerDocsGuard } from './swagger-basic-auth';

function invoke(options: Parameters<typeof createSwaggerDocsGuard>[0], path: string, authorization?: string) {
  const next = jest.fn() as jest.MockedFunction<NextFunction>;
  const sendStatus = jest.fn();
  const setHeader = jest.fn();
  const req = { path, headers: { authorization } } as unknown as Request;
  const res = { sendStatus, setHeader } as unknown as Response;
  createSwaggerDocsGuard(options)(req, res, next);
  return { next, sendStatus, setHeader };
}

const basic = (username: string, password: string) => `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
const configured = { username: 'docs-user', password: 'a-long-private-password', isProduction: true, prefix: 'api/v1' };

describe('Swagger docs basic authentication', () => {
  it('challenges the UI and OpenAPI JSON when credentials are missing or wrong', () => {
    for (const path of ['/api/v1/docs', '/api/v1/docs/swagger-ui.css', '/api/v1/docs-json', '/api/v1/docs-yaml']) {
      const result = invoke(configured, path);
      expect(result.sendStatus).toHaveBeenCalledWith(401);
      expect(result.setHeader).toHaveBeenCalledWith('WWW-Authenticate', expect.stringContaining('Basic'));
      expect(result.next).not.toHaveBeenCalled();
    }
    expect(invoke(configured, '/api/v1/docs', basic('docs-user', 'wrong')).sendStatus).toHaveBeenCalledWith(401);
  });

  it('allows correct credentials and leaves unrelated API paths untouched', () => {
    expect(invoke(configured, '/api/v1/docs-json', basic(configured.username, configured.password)).next).toHaveBeenCalled();
    expect(invoke(configured, '/api/v1/public/products').next).toHaveBeenCalled();
  });

  it('hides Swagger in production when credentials are absent or incomplete', () => {
    for (const options of [
      { isProduction: true, prefix: 'api/v1' },
      { ...configured, password: '' },
    ]) {
      expect(invoke(options, '/api/v1/docs').sendStatus).toHaveBeenCalledWith(404);
    }
  });

  it('keeps docs open locally only when no credentials were configured', () => {
    expect(invoke({ isProduction: false, prefix: 'api/v1' }, '/api/v1/docs').next).toHaveBeenCalled();
  });
});
