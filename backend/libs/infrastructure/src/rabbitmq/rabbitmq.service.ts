import {
  Injectable,
  Inject,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';

import type { ConfigType } from '@nestjs/config';
import * as amqp from 'amqplib';
import type { ConfirmChannel, ChannelModel, Channel } from 'amqplib';

import rabbitmqConfig from '@common/config/rabbitmq.config.js';

@Injectable()
export class RabbitmqService implements OnModuleInit, OnModuleDestroy {
  private connection?: ChannelModel;
  private channel?: Channel;
  private confirmChannel?: ConfirmChannel;

  private readonly logger = new Logger(RabbitmqService.name);

  constructor(
    @Inject(rabbitmqConfig.KEY)
    private readonly config: ConfigType<typeof rabbitmqConfig>,
  ) {}

  async onModuleInit() {
    await this.openConnection();
  }

  async onModuleDestroy() {
    await this.closeConnection();
  }

  getChannelOrThrow(): Channel {
    if (!this.channel) {
      throw new Error('RabbitMQ channel is not initialized');
    }

    return this.channel;
  }

  getConfirmChannelOrThrow(): ConfirmChannel {
    if (!this.confirmChannel) {
      throw new Error('RabbitMQ ConfirmChannel is not initialized');
    }

    return this.confirmChannel;
  }

  async openConnection() {
    try {
      const connection = await amqp.connect(
        `amqp://${this.config.user}:${this.config.password}@${this.config.url}`,
      );

      this.connection = connection;

      this.connection.on('error', (err) => {
        this.logger.error('RabbitMQ connection error', err);
      });

      this.connection.on('close', () => {
        if (this.connection === connection) {
          this.connection = undefined;
          this.channel = undefined;
          this.confirmChannel = undefined;
        }
        this.logger.warn('RabbitMQ connection closed');
      });

      this.logger.log('Success to connect to RabbitMQ');
    } catch (e) {
      this.logger.error('Failed to connect to RabbitMQ', e);
      throw e;
    }
  }

  async createChannel() {
    if (!this.connection) {
      throw new Error(
        'Cannot create channel: RabbitMQ connection is not initialized',
      );
    }

    try {
      const channel = await this.connection.createChannel();

      this.channel = channel;

      this.channel.on('error', (err) => {
        this.logger.error('RabbitMQ channel error', err);
      });

      this.channel.on('close', () => {
        this.logger.warn('RabbitMQ channel closed');
        if (this.channel === channel) {
          this.channel = undefined;
        }
      });

      this.logger.log('RabbitMQ channel created');
    } catch (e) {
      this.logger.error('Failed to create RabbitMQ channel', e);
      throw e;
    }
  }

  async createConfirmChannel() {
    if (!this.connection) {
      throw new Error(
        'Cannot create ConfirmChannel: RabbitMQ connection is not initialized',
      );
    }

    try {
      const confirmChannel = await this.connection.createConfirmChannel();

      this.confirmChannel = confirmChannel;

      this.confirmChannel.on('error', (err) => {
        this.logger.error('RabbitMQ ConfirmChannel error', err);
      });

      this.confirmChannel.on('close', () => {
        this.logger.warn('RabbitMQ ConfirmChannel closed');
        if (this.confirmChannel === confirmChannel) {
          this.confirmChannel = undefined;
        }
      });

      this.logger.log('RabbitMQ ConfirmChannel created');
    } catch (e) {
      this.logger.error('Failed to create RabbitMQ ConfirmChannel', e);
      throw e;
    }
  }

  async closeChannel() {
    if (this.channel) {
      const channel = this.channel;
      this.channel = undefined;

      try {
        await channel.close();
      } catch (e) {
        this.logger.error('Failed to close RabbitMQ channel', e);
      }
    }
  }

  async closeConfirmChannel() {
    if (this.confirmChannel) {
      const channel = this.confirmChannel;
      this.confirmChannel = undefined;

      try {
        await channel.close();
      } catch (e) {
        this.logger.error('Failed to close RabbitMQ ConfirmChannel', e);
      }
    }
  }

  async closeConnection() {
    await this.closeChannel();
    await this.closeConfirmChannel();

    if (this.connection) {
      const connection = this.connection;
      this.connection = undefined;

      try {
        await connection.close();
        this.logger.log('RabbitMQ connection closed successfully');
      } catch (e) {
        this.logger.error('Failed to close RabbitMQ connection', e);
      }
    }
  }
}
