import { MetricsService } from './metrics.service';

describe('MetricsService', () => {
  let service: MetricsService;

  beforeEach(() => {
    service = new MetricsService();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('increment', () => {
    it('increments a registered counter', () => {
      service.increment('catalog_items_created_total');
      const text = service.getPrometheusText();
      expect(text).toContain('catalog_items_created_total 1');
    });

    it('increments a counter with labels', () => {
      service.increment('catalog_status_changes_total', { status: 'ACTIVE' });
      const text = service.getPrometheusText();
      expect(text).toContain('catalog_status_changes_total{status="ACTIVE"} 1');
    });

    it('accumulates multiple increments', () => {
      service.increment('catalog_items_created_total');
      service.increment('catalog_items_created_total');
      service.increment('catalog_items_created_total');
      const text = service.getPrometheusText();
      expect(text).toContain('catalog_items_created_total 3');
    });

    it('ignores unknown metric names', () => {
      service.increment('nonexistent_metric');
      const text = service.getPrometheusText();
      expect(text).not.toContain('nonexistent_metric');
    });
  });

  describe('getPrometheusText', () => {
    it('shows 0 for counters with no increments', () => {
      const text = service.getPrometheusText();
      expect(text).toContain('catalog_items_created_total 0');
      expect(text).toContain('catalog_price_changes_total 0');
      expect(text).toContain('catalog_items_fetched_total 0');
    });

    it('includes HELP and TYPE annotations', () => {
      const text = service.getPrometheusText();
      expect(text).toContain('# HELP catalog_items_created_total');
      expect(text).toContain('# TYPE catalog_items_created_total counter');
    });

    it('includes uptime gauge', () => {
      const text = service.getPrometheusText();
      expect(text).toContain('# TYPE process_uptime_seconds gauge');
      expect(text).toMatch(/process_uptime_seconds \d+/);
    });

    it('ends with newline', () => {
      const text = service.getPrometheusText();
      expect(text.endsWith('\n')).toBe(true);
    });
  });
});
