import { PrismaClient, Prisma } from '@prisma/client';

export type Db = PrismaClient;
export type Tx = Prisma.TransactionClient;

export function createDb(url: string): PrismaClient {
  return new PrismaClient({ datasources: { db: { url } } });
}

export { Prisma };
