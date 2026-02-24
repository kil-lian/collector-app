import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Order, OrderStatus } from './entities/order.entity';
import { CreateOrderDto } from './dto/create-order.dto';

@Injectable()
export class OrdersService {
    constructor(
        @InjectRepository(Order)
        private orderRepository: Repository<Order>,
    ) { }

    async create(buyerId: string, orderDto: CreateOrderDto): Promise<Order> {
        const itemPrice = orderDto.itemPrice || 50; // Stub: usually fetched from CatalogService via HTTP or DI
        const commissionFee = itemPrice * 0.05;

        const order = this.orderRepository.create({
            buyerId,
            itemId: orderDto.itemId,
            itemPrice: itemPrice,
            commissionFee: commissionFee,
            totalPrice: itemPrice + commissionFee,
            status: OrderStatus.PENDING,
        });
        return this.orderRepository.save(order);
    }

    async escrowPayment(id: string): Promise<Order> {
        const order = await this.orderRepository.findOne({ where: { id } });
        if (!order) throw new Error('Order not found');
        order.status = OrderStatus.ESCROWED;
        return this.orderRepository.save(order);
    }

    async findByUser(buyerId: string): Promise<Order[]> {
        return this.orderRepository.find({ where: { buyerId } });
    }
}
