import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateOrderDto {
    @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000', description: 'ID of the item being purchased' })
    itemId: string;

    @ApiPropertyOptional({ example: 50.00, description: 'Price verified from Catalog Service' })
    itemPrice?: number; // Optional: validated securely by checking Catalog Service in real app
}
