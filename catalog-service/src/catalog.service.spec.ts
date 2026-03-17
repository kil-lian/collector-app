import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException } from '@nestjs/common';
import { CatalogService } from './catalog.service';
import { Item, ItemStatus } from './entities/item.entity';
import { MetricsService } from './metrics.service';

const mockRepo = {
  create: jest.fn((dto) => dto),
  save: jest.fn((entity) => Promise.resolve({ id: 'uuid-1', createdAt: new Date(), ...entity })),
  find: jest.fn(() => Promise.resolve([])),
  findOne: jest.fn(),
};

const mockRmq = { emit: jest.fn() };
const mockMetrics = { increment: jest.fn() };

describe('CatalogService', () => {
  let service: CatalogService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CatalogService,
        { provide: getRepositoryToken(Item), useValue: mockRepo },
        { provide: 'COLLECTOR_EVENTS', useValue: mockRmq },
        { provide: MetricsService, useValue: mockMetrics },
      ],
    }).compile();

    service = module.get(CatalogService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('creates an item with PENDING status and emits item.created', async () => {
      const dto = { title: 'Figurine', description: 'Rare Star Wars', price: 120, photos: ['http://p.jpg'], sellerId: 's1' };
      const result = await service.create(dto);

      expect(mockRepo.create).toHaveBeenCalledWith({ ...dto, status: ItemStatus.PENDING_MODERATION });
      expect(mockRepo.save).toHaveBeenCalled();
      expect(mockRmq.emit).toHaveBeenCalledWith('item.created', expect.objectContaining({
        itemId: 'uuid-1',
        title: 'Figurine',
      }));
      expect(result.id).toBe('uuid-1');
    });
  });

  describe('findAll', () => {
    it('filters by status when provided', async () => {
      await service.findAll(ItemStatus.ACTIVE);
      expect(mockRepo.find).toHaveBeenCalledWith({ where: { status: ItemStatus.ACTIVE } });
    });

    it('returns all items when no status', async () => {
      await service.findAll();
      expect(mockRepo.find).toHaveBeenCalledWith();
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException when item does not exist', async () => {
      mockRepo.findOne.mockResolvedValue(null);
      await expect(service.findOne('not-found')).rejects.toThrow(NotFoundException);
    });
  });

  describe('updatePrice', () => {
    it('updates price and emits item.price_changed', async () => {
      const existing = { id: '1', title: 'Poster', price: 30, sellerId: 's1' };
      mockRepo.findOne.mockResolvedValue({ ...existing });
      mockRepo.save.mockImplementation((e) => Promise.resolve(e));

      const result = await service.updatePrice('1', 45);

      expect(result.price).toBe(45);
      expect(mockRmq.emit).toHaveBeenCalledWith('item.price_changed', expect.objectContaining({
        itemId: '1',
        oldPrice: 30,
        newPrice: 45,
      }));
    });
  });
});
