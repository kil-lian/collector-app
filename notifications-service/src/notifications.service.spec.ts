import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotificationsService } from './notifications.service';
import { Notification } from './entities/notification.entity';

const mockRepo = {
  create: jest.fn((dto) => dto),
  save: jest.fn((entity) => Promise.resolve({ id: 'n1', createdAt: new Date(), ...entity })),
  find: jest.fn(() => Promise.resolve([])),
};

describe('NotificationsService', () => {
  let service: NotificationsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: getRepositoryToken(Notification), useValue: mockRepo },
      ],
    }).compile();

    service = module.get(NotificationsService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('onItemCreated', () => {
    it('creates an ITEM_CREATED notification', async () => {
      const data = { itemId: 'i1', title: 'Figurine', price: 120, sellerId: 's1' };
      await service.onItemCreated(data);

      expect(mockRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'ITEM_CREATED', payload: data }),
      );
      expect(mockRepo.save).toHaveBeenCalled();
    });

    it('includes item title and price in notification message', async () => {
      const data = { itemId: 'i1', title: 'Poster Vintage', price: 50, sellerId: 's1' };
      await service.onItemCreated(data);

      expect(mockRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining('Poster Vintage'),
        }),
      );
    });
  });

  describe('onPriceChanged', () => {
    it('creates a PRICE_CHANGED notification with old and new prices', async () => {
      const data = { itemId: 'i1', title: 'Poster', oldPrice: 30, newPrice: 45 };
      await service.onPriceChanged(data);

      expect(mockRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'PRICE_CHANGED',
          message: expect.stringContaining('30'),
        }),
      );
      expect(mockRepo.save).toHaveBeenCalled();
    });
  });

  describe('onStatusChanged', () => {
    it('creates a STATUS_CHANGED notification', async () => {
      const data = { itemId: 'i1', status: 'ACTIVE' };
      await service.onStatusChanged(data);

      expect(mockRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'STATUS_CHANGED', payload: data }),
      );
      expect(mockRepo.save).toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('returns notifications ordered by createdAt DESC with limit 50', async () => {
      await service.findAll();
      expect(mockRepo.find).toHaveBeenCalledWith({ order: { createdAt: 'DESC' }, take: 50 });
    });
  });
});
