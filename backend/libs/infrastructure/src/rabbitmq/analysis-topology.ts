import type { Channel } from 'amqplib';

export const analysisExchange = 'vitality-ai.exchange';
export const analysisQueue = 'vitality-ai.analysis-task';
export const analysisRoutingKey = 'vitality-ai.analysis-task.requested';

export async function assertAnalysisTopology(channel: Channel) {
  await channel.assertExchange(analysisExchange, 'direct', { durable: true });
  await channel.assertQueue(analysisQueue, { durable: true });
  await channel.bindQueue(analysisQueue, analysisExchange, analysisRoutingKey);
}
