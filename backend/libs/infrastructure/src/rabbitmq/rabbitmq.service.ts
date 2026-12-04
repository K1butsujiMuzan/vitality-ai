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
import { randomUUID } from 'node:crypto';

import rabbitmqConfig from '@common/config/rabbitmq.config.js';
import {
  PendingPublication,
  RabbitmqReturnedMessageFields,
} from './types/rabbitmq-returned-message.types.js';

@Injectable()
export class RabbitmqService implements OnModuleInit, OnModuleDestroy {
  private connection?: ChannelModel;
  private channel?: Channel;
  private confirmChannel?: ConfirmChannel;

  private isShuttingDown = false;
  private reconnectPromise?: Promise<void>;
  private reconnectAttempts = 0;

  private readonly reconnectDelayMs = 5_000;
  private readonly maxReconnectDelayMs = 30_000;

  private readonly topologyRecoveryHandlers: Array<() => Promise<void>> = [];
  private readonly consumerRecoveryHandlers: Array<() => Promise<void>> = [];

  private readonly pendingPublications = new Map<string, PendingPublication>();

  private readonly logger = new Logger(RabbitmqService.name);

  constructor(
    @Inject(rabbitmqConfig.KEY)
    private readonly config: ConfigType<typeof rabbitmqConfig>,
  ) {}

  async onModuleInit() {
    await this.openConnection();
  }

  async onModuleDestroy() {
    this.isShuttingDown = true;
    await this.closeConnection();
  }

  registerTopologyRecoveryHandler(handler: () => Promise<void>): void {
    this.topologyRecoveryHandlers.push(handler);
  }

  registerConsumerRecoveryHandler(handler: () => Promise<void>): void {
    this.consumerRecoveryHandlers.push(handler);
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
  async openConnection(): Promise<void> {
    const connection = await amqp.connect(
      `amqp://${encodeURIComponent(this.config.user ?? '')}:${encodeURIComponent(this.config.password ?? '')}@${this.config.url}`,
    );

    this.connection = connection;

    connection.on('error', (error) => {
      this.logger.error('RabbitMQ connection error', error);
    });

    connection.on('close', () => {
      if (this.connection !== connection) {
        return;
      }

      this.connection = undefined;
      this.channel = undefined;
      this.confirmChannel = undefined;

      this.logger.warn('RabbitMQ connection closed');

      this.scheduleReconnect('Connection closed');
    });

    this.logger.log('Successfully connected to RabbitMQ');
  }

  private scheduleReconnect(reason: string): void {
    if (this.isShuttingDown || this.reconnectPromise) {
      return;
    }

    this.logger.warn(`Starting RabbitMQ reconnect. Reason: ${reason}`);

    this.reconnectPromise = this.reconnectLoop().finally(() => {
      this.reconnectPromise = undefined;
    });
  }

  private async reconnectLoop(): Promise<void> {
    while (!this.isShuttingDown) {
      const delay = Math.min(
        this.reconnectDelayMs * 2 ** this.reconnectAttempts,
        this.maxReconnectDelayMs,
      );

      this.logger.warn(
        `RabbitMQ reconnect attempt ${this.reconnectAttempts + 1} in ${delay}ms`,
      );

      await new Promise<void>((resolve) => setTimeout(resolve, delay));

      if (this.isShuttingDown) {
        return;
      }

      try {
        await this.closeConnection();
        await this.openConnection();

        await this.createChannel();
        await this.createConfirmChannel();

        for (const handler of this.topologyRecoveryHandlers) {
          await handler();
        }

        for (const handler of this.consumerRecoveryHandlers) {
          await handler();
        }

        if (!this.connection || !this.channel || !this.confirmChannel) {
          throw new Error(
            'RabbitMQ connection or channels were closed during recovery',
          );
        }

        this.reconnectAttempts = 0;

        this.logger.log('RabbitMQ successfully reconnected and recovered');

        return;
      } catch (error) {
        this.reconnectAttempts++;

        this.logger.error('RabbitMQ reconnect failed', error);

        await this.closeConnection();
      }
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

      channel.on('error', (error) => {
        this.logger.error('RabbitMQ channel error', error);
      });

      channel.on('close', () => {
        this.logger.warn('RabbitMQ channel closed');

        if (this.channel === channel) {
          this.channel = undefined;
          this.scheduleReconnect('Consumer channel closed');
        }
      });

      this.logger.log('RabbitMQ channel created');
    } catch (error) {
      this.logger.error('Failed to create RabbitMQ channel', error);
      throw error;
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

      confirmChannel.on('error', (error) => {
        this.logger.error('RabbitMQ ConfirmChannel error', error);
      });

      confirmChannel.on('close', () => {
        this.logger.warn('RabbitMQ ConfirmChannel closed');

        this.rejectPendingPublications(
          confirmChannel,
          new Error(
            'RabbitMQ ConfirmChannel closed before publication confirmation.',
          ),
        );

        if (this.confirmChannel === confirmChannel) {
          this.confirmChannel = undefined;
          this.scheduleReconnect('ConfirmChannel closed');
        }
      });

      confirmChannel.on('return', this.handleReturnedMessage);

      this.logger.log('RabbitMQ ConfirmChannel created');
    } catch (error) {
      this.logger.error('Failed to create RabbitMQ ConfirmChannel', error);
      throw error;
    }
  }

  async closeChannel() {
    if (this.channel) {
      const channel = this.channel;
      this.channel = undefined;

      try {
        await channel.close();
      } catch (error) {
        this.logger.error('Failed to close RabbitMQ channel', error);
      }
    }
  }

  async closeConfirmChannel() {
    if (this.confirmChannel) {
      const channel = this.confirmChannel;
      this.confirmChannel = undefined;

      this.rejectPendingPublications(
        channel,
        new Error(
          'RabbitMQ ConfirmChannel is closing. Publication outcome is unknown.',
        ),
      );

      try {
        await channel.close();
      } catch (error) {
        this.logger.error('Failed to close RabbitMQ ConfirmChannel', error);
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
      } catch (error) {
        this.logger.error('Failed to close RabbitMQ connection', error);
      }
    }
  }

  private handleReturnedMessage = (message: amqp.Message): void => {
    const messageId = message.properties.messageId;

    if (typeof messageId !== 'string') {
      this.logger.warn('RabbitMQ returned a message without messageId');
      return;
    }

    const pending = this.pendingPublications.get(messageId);

    if (!pending) {
      this.logger.warn(
        `Returned message has no pending publication. Message ID: ${messageId}`,
      );
      return;
    }

    const fields = message.fields as typeof message.fields &
      RabbitmqReturnedMessageFields;

    pending.returnedMessage = {
      replyCode: fields.replyCode,
      replyText: fields.replyText,
      exchange: fields.exchange,
      routingKey: fields.routingKey,
    };

    this.logger.warn(
      `Message ${messageId} was returned by RabbitMQ. ` +
        `Code: ${fields.replyCode}, Reason: ${fields.replyText}`,
    );
  };

  private rejectPendingPublications(
    channel: ConfirmChannel,
    error: Error,
  ): void {
    for (const [messageId, pending] of this.pendingPublications) {
      if (pending.channel !== channel) {
        continue;
      }

      this.pendingPublications.delete(messageId);
      pending.reject(error);
    }
  }

  async sendMessage(
    exchange: string,
    routingKey: string,
    message: object,
    confirmTimeoutMs?: number,
  ): Promise<void> {
    const channel = this.getConfirmChannelOrThrow();

    const messageId = randomUUID();

    const serializedMessage = JSON.stringify(message);

    if (serializedMessage === undefined) {
      throw new Error('Failed to serialize RabbitMQ message');
    }

    const content = Buffer.from(serializedMessage, 'utf8');

    return new Promise<void>((resolve, reject) => {
      const timer =
        confirmTimeoutMs === undefined
          ? undefined
          : setTimeout(() => {
              this.pendingPublications.delete(messageId);
              reject(new Error('RabbitMQ publication confirmation timed out'));
            }, confirmTimeoutMs);
      const pending: PendingPublication = {
        channel,
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      };

      this.pendingPublications.set(messageId, pending);

      try {
        channel.publish(
          exchange,
          routingKey,
          content,
          {
            persistent: true,
            mandatory: true,
            messageId,
          },
          (error) => {
            if (this.pendingPublications.get(messageId) !== pending) {
              return;
            }

            this.pendingPublications.delete(messageId);
            clearTimeout(timer);

            if (error) {
              reject(
                new Error(`RabbitMQ failed to confirm message ${messageId}`, {
                  cause: error,
                }),
              );
              return;
            }

            if (pending.returnedMessage) {
              const returned = pending.returnedMessage;

              reject(
                new Error(
                  `Message ${messageId} was returned by RabbitMQ. ` +
                    `Code: ${returned.replyCode}, ` +
                    `Reason: ${returned.replyText}, ` +
                    `Exchange: ${returned.exchange}, ` +
                    `Routing key: ${returned.routingKey}`,
                ),
              );
              return;
            }

            resolve();
          },
        );
      } catch (error) {
        clearTimeout(timer);
        if (this.pendingPublications.get(messageId) === pending) {
          this.pendingPublications.delete(messageId);
        }

        reject(
          error instanceof Error
            ? error
            : new Error('Failed to publish RabbitMQ message', {
                cause: error,
              }),
        );
      }
    });
  }
}
