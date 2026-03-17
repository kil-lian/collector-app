import { of, throwError } from 'rxjs';
import { ExecutionContext, CallHandler } from '@nestjs/common';
import { HttpLoggerInterceptor } from './http-logger.interceptor';

describe('HttpLoggerInterceptor', () => {
  let interceptor: HttpLoggerInterceptor;
  let writeSpy: jest.SpyInstance;

  beforeEach(() => {
    interceptor = new HttpLoggerInterceptor('catalog-service');
    writeSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    writeSpy.mockRestore();
  });

  const mockContext = () =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ method: 'GET', path: '/api/catalog/items' }),
        getResponse: () => ({ statusCode: 200 }),
      }),
    }) as unknown as ExecutionContext;

  it('logs successful requests', (done) => {
    const next: CallHandler = { handle: () => of({ data: 'ok' }) };
    interceptor.intercept(mockContext(), next).subscribe({
      complete: () => {
        const out = JSON.parse((writeSpy.mock.calls[0][0] as string).trim());
        expect(out.level).toBe('INFO');
        expect(out.method).toBe('GET');
        expect(out.status).toBe(200);
        done();
      },
    });
  });

  it('logs error requests', (done) => {
    const next: CallHandler = { handle: () => throwError(() => ({ status: 404 })) };
    interceptor.intercept(mockContext(), next).subscribe({
      error: () => {
        const out = JSON.parse((writeSpy.mock.calls[0][0] as string).trim());
        expect(out.level).toBe('WARN');
        expect(out.status).toBe(404);
        done();
      },
    });
  });

  it('defaults to 500 when error has no status', (done) => {
    const next: CallHandler = { handle: () => throwError(() => ({})) };
    interceptor.intercept(mockContext(), next).subscribe({
      error: () => {
        const out = JSON.parse((writeSpy.mock.calls[0][0] as string).trim());
        expect(out.status).toBe(500);
        done();
      },
    });
  });
});
