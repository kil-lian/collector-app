import { Injectable, NotFoundException, BadGatewayException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Order, OrderStatus } from './entities/order.entity';
import { CreateOrderDto } from './dto/create-order.dto';

@Injectable()
export class OrdersService {
  private catalogUrl: string;

  constructor(
    @InjectRepository(Order) private orderRepo: Repository<Order>,
    private cfg: ConfigService,
  ) {
    this.catalogUrl = this.cfg.get('CATALOG_SERVICE_URL', 'http://catalog-service:3001');
  }

  async create(buyerId: string, dto: CreateOrderDto): Promise<Order> {
    const res = await fetch(`${this.catalogUrl}/api/catalog/items/${dto.itemId}`);
    if (!res.ok) {
      throw new NotFoundException(`Article ${dto.itemId} introuvable dans le catalogue`);
    }
    const item: any = await res.json();

    const itemPrice = Number(item.price);
    const commissionFee = +(itemPrice * 0.05).toFixed(2);

    const order = this.orderRepo.create({
      buyerId,
      itemId: dto.itemId,
      itemPrice,
      commissionFee,
      totalPrice: +(itemPrice + commissionFee).toFixed(2),
      status: OrderStatus.PENDING,
    });
    return this.orderRepo.save(order);
  }

  async escrowPayment(id: string): Promise<Order> {
    const order = await this.orderRepo.findOne({ where: { id } });
    if (!order) throw new NotFoundException(`Commande ${id} introuvable`);
    order.status = OrderStatus.ESCROWED;
    return this.orderRepo.save(order);
  }

  async findByUser(buyerId: string): Promise<Order[]> {
    return this.orderRepo.find({ where: { buyerId } });
  }
}
