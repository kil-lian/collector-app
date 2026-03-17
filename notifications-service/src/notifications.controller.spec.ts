import { Test, TestingModule } from '@nestjs/testing';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

const mockService = {
  findAll: jest.fn(),
  onItemCreated: jest.fn(),
  onPriceChanged: jest.fn(),
  onStatusChanged: jest.fn(),
};

const mockRmqContext = () => {
  const mockChannel = { ack: jest.fn() };
  const mockMsg = {};
  return {
    ctx: { getChannelRef: () => mockChannel, getMessage: () => mockMsg } as any,
    channel: mockChannel,
    msg: mockMsg,
  };
};

describe('NotificationsController', () => {
  let controller: NotificationsController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [NotificationsController],
      providers: [{ provide: NotificationsService, useValue: mockService }],
    }).compile();

    controller = module.get(NotificationsController);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('findAll', () => {
    it('delegates to service.findAll', async () => {
      const notifications = [{ id: 'n1', type: 'ITEM_CREATED', message: 'test' }];
      mockService.findAll.mockResolvedValue(notifications);

      const result = await controller.findAll();
      expect(mockService.findAll).toHaveBeenCalled();
      expect(result).toEqual(notifications);
    });
  });

  describe('handleItemCreated', () => {
    it('calls service.onItemCreated and acks message', () => {
      const data = { itemId: 'i1', title: 'Test', price: 100, sellerId: 's1' };
      const { ctx, channel, msg } = mockRmqContext();

      controller.handleItemCreated(data, ctx);
      expect(mockService.onItemCreated).toHaveBeenCalledWith(data);
      expect(channel.ack).toHaveBeenCalledWith(msg);
    });
  });

  describe('handlePriceChanged', () => {
    it('calls service.onPriceChanged and acks message', () => {
      const data = { itemId: 'i1', title: 'Poster', oldPrice: 10, newPrice: 20 };
      const { ctx, channel, msg } = mockRmqContext();

      controller.handlePriceChanged(data, ctx);
      expect(mockService.onPriceChanged).toHaveBeenCalledWith(data);
      expect(channel.ack).toHaveBeenCalledWith(msg);
    });
  });

  describe('handleStatusChanged', () => {
    it('calls service.onStatusChanged and acks message', () => {
      const data = { itemId: 'i1', status: 'ACTIVE' };
      const { ctx, channel, msg } = mockRmqContext();

      controller.handleStatusChanged(data, ctx);
      expect(mockService.onStatusChanged).toHaveBeenCalledWith(data);
      expect(channel.ack).toHaveBeenCalledWith(msg);
    });
  });
});
