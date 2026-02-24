import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

export enum ItemStatus { PENDING_MODERATION = 'PENDING', ACTIVE = 'ACTIVE', SOLD = 'SOLD' }

@Entity('items')
export class Item {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column()
    title: string;

    @Column('text')
    description: string;

    @Column('decimal', { precision: 10, scale: 2 })
    price: number;

    @Column("simple-array")
    photos: string[];

    @Column({ type: 'enum', enum: ItemStatus, default: ItemStatus.PENDING_MODERATION })
    status: ItemStatus;

    @Column()
    sellerId: string; // Lien asynchrone / foreign key logique avec User

    @CreateDateColumn()
    createdAt: Date;
}
