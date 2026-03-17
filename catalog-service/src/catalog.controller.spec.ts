import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { ItemStatus } from './entities/item.entity';

const mockCatalogService = {
  create: jest.fn(),
  findAll: jest.fn(),
  findOne: jest.fn(),
  updateStatus: jest.fn(),
  updatePrice: jest.fn(),
};

describe('CatalogController', () => {
  let controller: CatalogController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CatalogController],
      providers: [{ provide: CatalogService, useValue: mockCatalogService }],
    }).compile();

    controller = module.get(CatalogController);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('createItem', () => {
    it('creates item with sellerId from JWT request', async () => {
      const dto = { title: 'Figurine', description: 'Rare Star Wars edition 1983', price: 100, photos: ['http://p.jpg'] };
      const req = { user: { id: 'seller-1' } };
      mockCatalogService.create.mockResolvedValue({ id: '1', ...dto, sellerId: 'seller-1' });

      await controller.createItem(dto, req);
      expect(mockCatalogService.create).toHaveBeenCalledWith({ ...dto, sellerId: 'seller-1' });
    });
  });

  describe('getItems', () => {
    it('defaults to ACTIVE status when no query param', async () => {
      mockCatalogService.findAll.mockResolvedValue([]);
      await controller.getItems();
      expect(mockCatalogService.findAll).toHaveBeenCalledWith(ItemStatus.ACTIVE);
    });

    it('returns all items with status=ALL', async () => {
      await controller.getItems('ALL');
      expect(mockCatalogService.findAll).toHaveBeenCalledWith();
    });

    it('filters by valid ItemStatus', async () => {
      await controller.getItems('PENDING');
      expect(mockCatalogService.findAll).toHaveBeenCalledWith('PENDING');
    });

    it('filters by ACTIVE status', async () => {
      await controller.getItems('ACTIVE');
      expect(mockCatalogService.findAll).toHaveBeenCalledWith('ACTIVE');
    });

    it('throws BadRequestException for invalid status', () => {
      expect(() => controller.getItems('INVALID')).toThrow(BadRequestException);
    });
  });

  describe('getItem', () => {
    it('delegates to CatalogService.findOne', async () => {
      const item = { id: 'uuid-1', title: 'Test' };
      mockCatalogService.findOne.mockResolvedValue(item);

      const result = await controller.getItem('uuid-1');
      expect(mockCatalogService.findOne).toHaveBeenCalledWith('uuid-1');
      expect(result).toEqual(item);
    });
  });

  describe('updateStatus', () => {
    it('delegates to CatalogService.updateStatus', async () => {
      await controller.updateStatus('uuid-1', ItemStatus.ACTIVE);
      expect(mockCatalogService.updateStatus).toHaveBeenCalledWith('uuid-1', ItemStatus.ACTIVE);
    });
  });

  describe('updatePrice', () => {
    it('delegates to CatalogService.updatePrice', async () => {
      await controller.updatePrice('uuid-1', 99.99);
      expect(mockCatalogService.updatePrice).toHaveBeenCalledWith('uuid-1', 99.99);
    });
  });
});
