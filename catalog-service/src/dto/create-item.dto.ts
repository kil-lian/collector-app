import { ApiProperty } from '@nestjs/swagger';
import { ArrayMinSize, IsArray, IsNumber, IsString, IsUUID, IsUrl, Min, MinLength } from 'class-validator';

export class CreateItemDto {
  @ApiProperty({ example: 'Figurine Star Wars édition limitée' })
  @IsString()
  @MinLength(3)
  title: string;

  @ApiProperty({ example: 'État neuf, boîte d\'origine, édition 1983' })
  @IsString()
  @MinLength(10)
  description: string;

  @ApiProperty({ example: 150.5 })
  @IsNumber()
  @Min(0.5)
  price: number;

  @ApiProperty({ example: ['https://example.com/photo1.jpg'] })
  @IsArray()
  @ArrayMinSize(1)
  @IsUrl({}, { each: true })
  photos: string[];

  @ApiProperty({ example: '00000000-0000-0000-0000-000000000000' })
  @IsUUID()
  sellerId: string;
}
