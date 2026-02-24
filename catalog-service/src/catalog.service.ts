import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ClientProxy } from '@nestjs/microservices';
import { Item, ItemStatus } from './entities/item.entity';

@Injectable()
export class CatalogService {
  constructor(
    @InjectRepository(Item) private itemRepo: Repository<Item>,
    @Inject('COLLECTOR_EVENTS') private rmqClient: ClientProxy,
  ) {}

  async create(data: Partial<Item>): Promise<Item> {
    const item = this.itemRepo.create({ ...data, status: ItemStatus.PENDING_MODERATION });
    const saved = await this.itemRepo.save(item);

    this.rmqClient.emit('item.created', {
      itemId: saved.id,
      title: saved.title,
      price: saved.price,
      sellerId: saved.sellerId,
    });
    return saved;
  }

  async findAll(status?: ItemStatus): Promise<Item[]> {
    return status
      ? this.itemRepo.find({ where: { status } })
      : this.itemRepo.find();
  }

  async findOne(id: string): Promise<Item> {
    const item = await this.itemRepo.findOne({ where: { id } });
    if (!item) throw new NotFoundException(`Item ${id} introuvable`);
    return item;
  }

  async updateStatus(id: string, status: ItemStatus): Promise<Item> {
    const item = await this.findOne(id);
    item.status = status;
    const saved = await this.itemRepo.save(item);

    this.rmqClient.emit('item.status_changed', { itemId: id, status });
    return saved;
  }

  async updatePrice(id: string, newPrice: number): Promise<Item> {
    const item = await this.findOne(id);
    const oldPrice = item.price;
    item.price = newPrice;
    const saved = await this.itemRepo.save(item);

    this.rmqClient.emit('item.price_changed', {
      itemId: id,
      title: item.title,
      oldPrice,
      newPrice,
      sellerId: item.sellerId,
    });
    return saved;
  }
}
