export type RabbitmqReturnedMessageFields = {
  replyCode: number;
  replyText: string;
  exchange: string;
  routingKey: string;
};
