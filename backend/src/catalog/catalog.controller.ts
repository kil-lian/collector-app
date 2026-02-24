import { Controller, Get, Post, Patch, Param, Body } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBody } from '@nestjs/swagger';
import { ItemStatus } from './entities/item.entity';
import { CatalogService } from './catalog.service';
import { CreateItemDto } from './dto/create-item.dto';

@ApiTags('Catalog')
@Controller('api/catalog/items')
export class CatalogController {
    constructor(private readonly catalogService: CatalogService) { }

    @Post()
    @ApiOperation({ summary: 'Create a new item (Pending Moderation)' })
    @ApiBody({ type: CreateItemDto })
    createItem(@Body() createItemDto: CreateItemDto) {
        return this.catalogService.create(createItemDto);
    }

    @Get()
    @ApiOperation({ summary: 'List all active items' })
    getItems() {
        return this.catalogService.findAll();
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get a specific item by ID' })
    getItem(@Param('id') id: string) {
        return this.catalogService.findOne(id);
    }

    @Patch(':id/status')
    @ApiOperation({ summary: 'Update item status' })
    updateStatus(@Param('id') id: string, @Body('status') newStatus: ItemStatus) {
        return this.catalogService.updateStatus(id, newStatus);
    }
}
