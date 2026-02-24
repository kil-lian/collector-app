import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Item, ItemStatus } from './entities/item.entity';

@Injectable()
export class CatalogService {
    constructor(
        @InjectRepository(Item)
        private itemRepository: Repository<Item>,
    ) { }

    async create(createData: Partial<Item>): Promise<Item> {
        const item = this.itemRepository.create({
            ...createData,
            status: ItemStatus.PENDING_MODERATION,
        });
        return this.itemRepository.save(item);
    }

    async findAll(): Promise<Item[]> {
        return this.itemRepository.find({ where: { status: ItemStatus.ACTIVE } });
    }

    async findOne(id: string): Promise<Item | null> {
        return this.itemRepository.findOne({ where: { id } });
    }

    async updateStatus(id: string, status: ItemStatus): Promise<Item> {
        const item = await this.findOne(id);
        if (!item) throw new Error('Item not found');
        item.status = status;
        return this.itemRepository.save(item);
    }
}
