import { Controller, Post, UseGuards, Request, Body, Get, Param } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { CreateOrderDto } from './dto/create-order.dto';
import { OrdersService } from './orders.service';

@ApiTags('Orders')
@Controller('api/orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post()
  @ApiOperation({ summary: 'Créer une commande (appel REST synchrone vers catalog-service pour le prix)' })
  async createOrder(@Request() req: { user: { id: string } }, @Body() orderDto: CreateOrderDto) {
    return this.ordersService.create(req.user.id, orderDto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Post(':id/escrow')
  @ApiOperation({ summary: 'Paiement séquestre (escrow) d\'une commande' })
  async escrowPayment(@Param('id') id: string) {
    return this.ordersService.escrowPayment(id);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @Get('me')
  @ApiOperation({ summary: 'Mes commandes' })
  async getMyOrders(@Request() req: { user: { id: string } }) {
    return this.ordersService.findByUser(req.user.id);
  }
}
