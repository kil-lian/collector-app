import { Test, TestingModule } from '@nestjs/testing';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { OrderStatus } from './entities/order.entity';

const mockOrdersService = {
  create: jest.fn(),
  escrowPayment: jest.fn(),
  findByUser: jest.fn(),
};

describe('OrdersController', () => {
  let controller: OrdersController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [OrdersController],
      providers: [{ provide: OrdersService, useValue: mockOrdersService }],
    }).compile();

    controller = module.get(OrdersController);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('createOrder', () => {
    it('calls service.create with buyerId from JWT and order DTO', async () => {
      const req = { user: { id: 'buyer-1' } };
      const dto = { itemId: 'item-1' };
      const expected = { id: 'o1', buyerId: 'buyer-1', itemId: 'item-1', totalPrice: 105, status: OrderStatus.PENDING };
      mockOrdersService.create.mockResolvedValue(expected);

      const result = await controller.createOrder(req, dto as any);
      expect(mockOrdersService.create).toHaveBeenCalledWith('buyer-1', dto);
      expect(result).toEqual(expected);
    });
  });

  describe('escrowPayment', () => {
    it('delegates to service.escrowPayment', async () => {
      const expected = { id: 'o1', status: OrderStatus.ESCROWED };
      mockOrdersService.escrowPayment.mockResolvedValue(expected);

      const result = await controller.escrowPayment('o1');
      expect(mockOrdersService.escrowPayment).toHaveBeenCalledWith('o1');
      expect(result).toEqual(expected);
    });
  });

  describe('getMyOrders', () => {
    it('calls service.findByUser with user id from JWT', async () => {
      const req = { user: { id: 'buyer-1' } };
      mockOrdersService.findByUser.mockResolvedValue([]);

      const result = await controller.getMyOrders(req);
      expect(mockOrdersService.findByUser).toHaveBeenCalledWith('buyer-1');
      expect(result).toEqual([]);
    });
  });
});
