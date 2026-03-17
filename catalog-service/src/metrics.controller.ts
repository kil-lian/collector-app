import { Controller, Get, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { MetricsService } from './metrics.service';

@ApiTags('Observabilité')
@Controller()
export class MetricsController {
  constructor(private readonly metricsService: MetricsService) {}

  /**
   * Endpoint Prometheus : scraped par Prometheus via l'annotation
   * prometheus.io/scrape: "true" sur le pod Kubernetes.
   */
  @Get('metrics')
  @ApiOperation({ summary: 'Métriques Prometheus du catalog-service' })
  getMetrics(@Res() res: Response) {
    res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.send(this.metricsService.getPrometheusText());
  }
}
