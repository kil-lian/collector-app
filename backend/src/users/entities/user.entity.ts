import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn } from 'typeorm';

export enum UserRole { BUYER = 'BUYER', SELLER = 'SELLER', ADMIN = 'ADMIN' }

@Entity('users')
export class User {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ unique: true })
    keycloakId: string; // Lien avec le serveur OIDC Keycloak

    @Column()
    email: string;

    @Column({ type: 'enum', enum: UserRole, default: UserRole.BUYER })
    role: UserRole;

    @Column({ type: 'jsonb', default: { priceDrops: true, newMessages: true } })
    notificationPreferences: Record<string, boolean>;

    @CreateDateColumn()
    createdAt: Date;
}
