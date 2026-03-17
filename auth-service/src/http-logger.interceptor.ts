import { Injectable, NestInterceptor, ExecutionContext, CallHandler } from '@nestjs/common';
import { Observable, tap } from 'rxjs';

/**
 * Intercepteur HTTP qui log chaque requête en JSON structuré.
 * Format compatible Loki/Promtail → utilisé pour les métriques Grafana
 * (requêtes/min via rate(), latence via avg_over_time + unwrap duration_ms).
 *
 * Exemple de log émis :
 *   {"timestamp":"...","level":"INFO","service":"auth-service","context":"HTTP",
 *    "message":"POST /api/auth/login 201","method":"POST","path":"/api/auth/login",
 *    "status":201,"duration_ms":42}
 */
@Injectable()
export class HttpLoggerInterceptor implements NestInterceptor {
  constructor(private readonly serviceName: string) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req  = context.switchToHttp().getRequest<{ method: string; path: string }>();
    const start = Date.now();

    return next.handle().pipe(
      tap({
        next: () => {
          const res        = context.switchToHttp().getResponse<{ statusCode: number }>();
          const duration   = Date.now() - start;
          process.stdout.write(
            JSON.stringify({
              timestamp:   new Date().toISOString(),
              level:       'INFO',
              service:     this.serviceName,
              context:     'HTTP',
              message:     `${req.method} ${req.path} ${res.statusCode}`,
              method:      req.method,
              path:        req.path,
              status:      res.statusCode,
              duration_ms: duration,
            }) + '\n',
          );
        },
        error: (err: { status?: number }) => {
          const duration = Date.now() - start;
          const status   = err?.status ?? 500;
          process.stdout.write(
            JSON.stringify({
              timestamp:   new Date().toISOString(),
              level:       'WARN',
              service:     this.serviceName,
              context:     'HTTP',
              message:     `${req.method} ${req.path} ${status}`,
              method:      req.method,
              path:        req.path,
              status,
              duration_ms: duration,
            }) + '\n',
          );
        },
      }),
    );
  }
}
