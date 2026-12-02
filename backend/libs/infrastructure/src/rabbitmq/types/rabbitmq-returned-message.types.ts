import { randomUUID } from 'node:crypto';
import { type ConfirmChannel, type Message } from 'amqplib';

export type RabbitmqReturnedMessageFields = {
  replyCode: number;
  replyText: string;
  exchange: string;
  routingKey: string;
};

export type PendingPublication = {
  channel: ConfirmChannel;
  returnedMessage?: RabbitmqReturnedMessageFields;
  reject: (error: Error) => void;
};
