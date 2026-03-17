import { MetricsController } from './metrics.controller';
import { MetricsService } from './metrics.service';

describe('MetricsController', () => {
  let controller: MetricsController;
  let metricsService: MetricsService;

  beforeEach(() => {
    metricsService = new MetricsService();
    controller = new MetricsController(metricsService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getMetrics', () => {
    it('returns prometheus text with correct content type', () => {
      const mockRes = { set: jest.fn(), send: jest.fn() } as any;

      controller.getMetrics(mockRes);

      expect(mockRes.set).toHaveBeenCalledWith('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
      expect(mockRes.send).toHaveBeenCalledWith(expect.stringContaining('process_uptime_seconds'));
      expect(mockRes.send).toHaveBeenCalledWith(expect.stringContaining('catalog_items_created_total'));
    });
  });
});
