import { Controller, Get } from '@nestjs/common';
import { EventPattern, Payload, Ctx, RmqContext } from '@nestjs/microservices';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@Controller()
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  // ─── REST endpoints ───────────────────────────────────────

  @Get('api/notifications')
  @ApiOperation({ summary: 'Lister les 50 dernières notifications' })
  findAll() {
    return this.service.findAll();
  }

  // ─── RabbitMQ event handlers ──────────────────────────────

  @EventPattern('item.created')
  handleItemCreated(@Payload() data: any, @Ctx() context: RmqContext) {
    const channel = context.getChannelRef();
    const msg = context.getMessage();
    this.service.onItemCreated(data);
    channel.ack(msg);
  }

  @EventPattern('item.price_changed')
  handlePriceChanged(@Payload() data: any, @Ctx() context: RmqContext) {
    const channel = context.getChannelRef();
    const msg = context.getMessage();
    this.service.onPriceChanged(data);
    channel.ack(msg);
  }

  @EventPattern('item.status_changed')
  handleStatusChanged(@Payload() data: any, @Ctx() context: RmqContext) {
    const channel = context.getChannelRef();
    const msg = context.getMessage();
    this.service.onStatusChanged(data);
    channel.ack(msg);
  }
}
