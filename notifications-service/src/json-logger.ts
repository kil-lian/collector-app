import { LoggerService } from '@nestjs/common';

type LogLevel = 'INFO' | 'WARN' | 'ERROR' | 'DEBUG' | 'VERBOSE' | 'FATAL';

/**
 * Logger JSON structuré pour NestJS.
 * Chaque ligne de log est un objet JSON sur une seule ligne → compatible Loki/Promtail.
 * Format : { timestamp, level, service, context, message, [trace] }
 */
export class JsonLogger implements LoggerService {
  constructor(private readonly serviceName: string) {}

  private write(level: LogLevel, message: unknown, context?: unknown) {
    const ctx = typeof context === 'string' ? context : this.serviceName;
    const entry: Record<string, unknown> = {
      timestamp: new Date().toISOString(),
      level,
      service: this.serviceName,
      context: ctx,
    };

    if (typeof message === 'string') {
      entry.message = message;
    } else if (message instanceof Error) {
      entry.message = message.message;
      entry.stack = message.stack;
    } else {
      entry.message = JSON.stringify(message);
    }

    process.stdout.write(JSON.stringify(entry) + '\n');
  }

  log(message: unknown, context?: unknown) {
    this.write('INFO', message, context as string);
  }

  error(message: unknown, trace?: unknown, context?: unknown) {
    const ctx = typeof context === 'string' ? context : (typeof trace === 'string' && trace.includes('\n') ? undefined : trace as string);
    const entry: Record<string, unknown> = {
      timestamp: new Date().toISOString(),
      level: 'ERROR',
      service: this.serviceName,
      context: ctx ?? this.serviceName,
    };
    if (message instanceof Error) {
      entry.message = message.message;
      entry.stack = message.stack;
    } else {
      entry.message = typeof message === 'string' ? message : JSON.stringify(message);
    }
    if (typeof trace === 'string' && trace.includes('\n')) {
      entry.trace = trace;
    }
    process.stdout.write(JSON.stringify(entry) + '\n');
  }

  warn(message: unknown, context?: unknown) {
    this.write('WARN', message, context as string);
  }

  debug(message: unknown, context?: unknown) {
    this.write('DEBUG', message, context as string);
  }

  verbose(message: unknown, context?: unknown) {
    this.write('VERBOSE', message, context as string);
  }

  fatal(message: unknown, context?: unknown) {
    this.write('FATAL', message, context as string);
  }
}
