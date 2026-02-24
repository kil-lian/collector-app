import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

export enum OrderStatus { PENDING = 'PENDING', ESCROWED = 'ESCROWED', COMPLETED = 'COMPLETED', CANCELLED = 'CANCELLED' }

@Entity('orders')
export class Order {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column()
    buyerId: string; // Lien asynchrone avec User

    @Column()
    itemId: string;  // Lien asynchrone avec Item

    @Column('decimal', { precision: 10, scale: 2 })
    itemPrice: number;

    @Column('decimal', { precision: 10, scale: 2 })
    commissionFee: number; // Toujours isoler et historiser le calcul des 5% (audit)

    @Column('decimal', { precision: 10, scale: 2 })
    totalPrice: number;

    @Column({ type: 'enum', enum: OrderStatus, default: OrderStatus.PENDING })
    status: OrderStatus;

    @CreateDateColumn()
    createdAt: Date;
}
