import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Notification } from './entities/notification.entity';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(Notification) private notifRepo: Repository<Notification>,
  ) {}

  // ─── Event handlers (appelés par le controller RMQ) ───────

  async onItemCreated(data: { itemId: string; title: string; price: number; sellerId: string }) {
    this.logger.log(`[RMQ] item.created → ${data.title} (${data.itemId})`);
    const notif = this.notifRepo.create({
      type: 'ITEM_CREATED',
      message: `Nouvel article publié : "${data.title}" à ${data.price} €`,
      payload: data,
    });
    await this.notifRepo.save(notif);
  }

  async onPriceChanged(data: { itemId: string; title: string; oldPrice: number; newPrice: number }) {
    this.logger.log(`[RMQ] item.price_changed → ${data.title} : ${data.oldPrice} → ${data.newPrice}`);
    const notif = this.notifRepo.create({
      type: 'PRICE_CHANGED',
      message: `Prix modifié : "${data.title}" ${data.oldPrice} € → ${data.newPrice} €`,
      payload: data,
    });
    await this.notifRepo.save(notif);
  }

  async onStatusChanged(data: { itemId: string; status: string }) {
    this.logger.log(`[RMQ] item.status_changed → ${data.itemId} → ${data.status}`);
    const notif = this.notifRepo.create({
      type: 'STATUS_CHANGED',
      message: `Statut article ${data.itemId} changé en ${data.status}`,
      payload: data,
    });
    await this.notifRepo.save(notif);
  }

  // ─── REST ─────────────────────────────────────────────────

  async findAll(): Promise<Notification[]> {
    return this.notifRepo.find({ order: { createdAt: 'DESC' }, take: 50 });
  }
}
