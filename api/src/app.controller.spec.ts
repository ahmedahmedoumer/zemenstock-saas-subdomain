import { Test, TestingModule } from '@nestjs/testing';
import { ServiceUnavailableException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

describe('AppController', () => {
  let appController: AppController;
  const dataSource = { query: async () => [{ '?column?': 1 }] };

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService, { provide: DataSource, useValue: dataSource }],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('identifies the API', () => {
      expect(appController.getHello()).toBe('Zemen Stock API');
    });
  });

  describe('health', () => {
    it('reports ok when the database answers', async () => {
      await expect(appController.health()).resolves.toEqual({ status: 'ok' });
    });

    it('reports unavailable when the database is down', async () => {
      dataSource.query = async () => {
        throw new Error('offline');
      };
      await expect(appController.health()).rejects.toBeInstanceOf(ServiceUnavailableException);
      dataSource.query = async () => [{ '?column?': 1 }];
    });
  });
});
