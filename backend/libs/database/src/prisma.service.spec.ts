import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from './prisma.service.js';
import databaseConfig from '@common/config/database.config.js';

describe('PrismaService', () => {
  let service: PrismaService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PrismaService,
        {
          provide: databaseConfig.KEY,
          useValue: { connUrl: 'postgresql://localhost/test' },
        },
      ],
    }).compile();

    service = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
