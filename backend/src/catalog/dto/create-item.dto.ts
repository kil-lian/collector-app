import { ApiProperty } from '@nestjs/swagger';

export class CreateItemDto {
    @ApiProperty({ example: 'Vintage Batman Comic', description: 'The title of the item' })
    title: string;

    @ApiProperty({ example: 'First edition from 1980 in mint condition', description: 'Description of the item' })
    description: string;

    @ApiProperty({ example: 150.50, description: 'Price of the item in EUR' })
    price: number;

    @ApiProperty({ example: ['http://example.com/photo1.jpg'], description: 'List of photo URLs' })
    photos: string[];

    @ApiProperty({ example: '00000000-0000-0000-0000-000000000000', description: 'ID of the seller' })
    sellerId: string;
}
