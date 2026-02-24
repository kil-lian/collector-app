import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { OrdersService } from './orders.service';
import { Order, OrderStatus } from './entities/order.entity';

const mockRepo = {
  create: jest.fn((dto) => dto),
  save: jest.fn((entity) => Promise.resolve({ id: 'order-1', createdAt: new Date(), ...entity })),
  find: jest.fn(() => Promise.resolve([])),
  findOne: jest.fn(),
};

const mockConfig = { get: jest.fn(() => 'http://catalog:3001') };

// Mock global fetch (Node 22+)
const mockFetch = jest.fn();
(global as any).fetch = mockFetch;

describe('OrdersService', () => {
  let service: OrdersService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: getRepositoryToken(Order), useValue: mockRepo },
        { provide: ConfigService, useValue: mockConfig },
      ],
    }).compile();

    service = module.get(OrdersService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('fetches item price from catalog-service and computes 5% commission', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ id: 'item-1', price: '100.00', title: 'Test' }),
      });

      const result = await service.create('buyer-1', { itemId: 'item-1' } as any);

      expect(mockFetch).toHaveBeenCalledWith(expect.stringContaining('/api/catalog/items/item-1'));
      expect(mockRepo.create).toHaveBeenCalledWith(expect.objectContaining({
        buyerId: 'buyer-1',
        itemId: 'item-1',
        itemPrice: 100,
        commissionFee: 5,
        totalPrice: 105,
        status: OrderStatus.PENDING,
      }));
      expect(result.id).toBe('order-1');
    });

    it('throws NotFoundException when catalog item does not exist', async () => {
      mockFetch.mockResolvedValue({ ok: false, status: 404 });
      await expect(service.create('buyer-1', { itemId: 'bad' } as any)).rejects.toThrow(NotFoundException);
    });
  });

  describe('escrowPayment', () => {
    it('sets order status to ESCROWED', async () => {
      const order = { id: 'o1', status: OrderStatus.PENDING };
      mockRepo.findOne.mockResolvedValue({ ...order });
      mockRepo.save.mockImplementation((e) => Promise.resolve(e));

      const result = await service.escrowPayment('o1');
      expect(result.status).toBe(OrderStatus.ESCROWED);
    });

    it('throws NotFoundException for unknown order', async () => {
      mockRepo.findOne.mockResolvedValue(null);
      await expect(service.escrowPayment('nope')).rejects.toThrow(NotFoundException);
    });
  });

  describe('findByUser', () => {
    it('filters orders by buyerId', async () => {
      await service.findByUser('buyer-1');
      expect(mockRepo.find).toHaveBeenCalledWith({ where: { buyerId: 'buyer-1' } });
    });
  });
});
