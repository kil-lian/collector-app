import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class CreateOrderDto {
  @ApiProperty({ example: '...uuid de l\'item...' })
  @IsUUID()
  itemId: string;
}
