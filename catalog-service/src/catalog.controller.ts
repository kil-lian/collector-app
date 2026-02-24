import { Controller, Get, Post, Patch, Param, Body, Query, BadRequestException, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBody, ApiQuery, ApiBearerAuth } from '@nestjs/swagger';
import { ItemStatus } from './entities/item.entity';
import { CatalogService } from './catalog.service';
import { CreateItemDto } from './dto/create-item.dto';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { RolesGuard } from './auth/roles.guard';
import { Roles } from './auth/roles.decorator';

@ApiTags('Catalog')
@Controller('api/catalog/items')
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post()
  @ApiOperation({ summary: 'Créer une annonce (authentification requise)' })
  @ApiBody({ type: CreateItemDto })
  createItem(@Body() dto: CreateItemDto, @Request() req: { user: { id: string } }) {
    return this.catalogService.create({ ...dto, sellerId: req.user.id });
  }

  @Get()
  @ApiOperation({ summary: 'Lister les annonces (défaut : ACTIVE)' })
  @ApiQuery({ name: 'status', required: false, enum: ['ACTIVE', 'PENDING', 'REFUSED', 'SOLD', 'ALL'] })
  getItems(@Query('status') status?: string) {
    if (!status) return this.catalogService.findAll(ItemStatus.ACTIVE);
    if (status === 'ALL') return this.catalogService.findAll();
    if (Object.values(ItemStatus).includes(status as ItemStatus)) {
      return this.catalogService.findAll(status as ItemStatus);
    }
    throw new BadRequestException(`Statut invalide "${status}"`);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Détail d\'une annonce par ID' })
  getItem(@Param('id') id: string) {
    return this.catalogService.findOne(id);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Patch(':id/status')
  @ApiOperation({ summary: 'Changer le statut (modération admin)' })
  updateStatus(@Param('id') id: string, @Body('status') newStatus: ItemStatus) {
    return this.catalogService.updateStatus(id, newStatus);
  }

  @Patch(':id/price')
  @ApiOperation({ summary: 'Modifier le prix (vendeur) → émet item.price_changed via RabbitMQ' })
  updatePrice(@Param('id') id: string, @Body('price') newPrice: number) {
    return this.catalogService.updatePrice(id, newPrice);
  }
}
