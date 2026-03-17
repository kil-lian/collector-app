import { Injectable } from '@nestjs/common';

interface Counter {
  help: string;
  type: 'counter' | 'gauge';
  values: Map<string, number>;
}

/**
 * Service de métriques applicatives au format Prometheus text exposition.
 * Implémentation légère sans dépendance externe (prom-client).
 *
 * Métriques exposées :
 *  - catalog_items_created_total    : articles créés
 *  - catalog_price_changes_total    : changements de prix
 *  - catalog_status_changes_total   : changements de statut (label: status)
 *  - catalog_items_fetched_total    : lectures catalogue
 *  - process_uptime_seconds         : temps de démarrage
 */
@Injectable()
export class MetricsService {
  private readonly startTime = Date.now();
  private readonly metrics: Map<string, Counter> = new Map();

  constructor() {
    this.registerCounter('catalog_items_created_total', 'Total number of catalog items created');
    this.registerCounter('catalog_price_changes_total', 'Total number of item price changes');
    this.registerCounter('catalog_status_changes_total', 'Total number of item status changes');
    this.registerCounter('catalog_items_fetched_total', 'Total number of single item fetches');
    this.registerGauge('process_uptime_seconds', 'Process uptime in seconds');
  }

  private registerCounter(name: string, help: string) {
    this.metrics.set(name, { help, type: 'counter', values: new Map() });
  }

  private registerGauge(name: string, help: string) {
    this.metrics.set(name, { help, type: 'gauge', values: new Map() });
  }

  increment(name: string, labels: Record<string, string> = {}) {
    const metric = this.metrics.get(name);
    if (!metric) return;
    const key = this.labelsToString(labels);
    metric.values.set(key, (metric.values.get(key) ?? 0) + 1);
  }

  private labelsToString(labels: Record<string, string>): string {
    const entries = Object.entries(labels);
    if (entries.length === 0) return '';
    const parts = entries.map(([k, v]) => `${k}="${v}"`).join(',');
    return `{${parts}}`;
  }

  getPrometheusText(): string {
    const lines: string[] = [];
    const uptimeSeconds = Math.floor((Date.now() - this.startTime) / 1000);

    // Uptime
    const uptimeMetric = this.metrics.get('process_uptime_seconds')!;
    lines.push(`# HELP process_uptime_seconds ${uptimeMetric.help}`);
    lines.push(`# TYPE process_uptime_seconds gauge`);
    lines.push(`process_uptime_seconds ${uptimeSeconds}`);

    // Counters
    for (const [name, metric] of this.metrics.entries()) {
      if (name === 'process_uptime_seconds') continue;
      lines.push(`# HELP ${name} ${metric.help}`);
      lines.push(`# TYPE ${name} ${metric.type}`);
      if (metric.values.size === 0) {
        lines.push(`${name} 0`);
      } else {
        for (const [labelStr, value] of metric.values.entries()) {
          lines.push(`${name}${labelStr} ${value}`);
        }
      }
    }

    return lines.join('\n') + '\n';
  }
}
