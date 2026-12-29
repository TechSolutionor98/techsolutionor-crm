import { MongoClient, type Db } from 'mongodb';
import { loadEnv } from './env.js';

let client: MongoClient | null = null;
let db: Db | null = null;
let connecting: Promise<Db> | null = null;
// Injected by tests so auth flows run against an isolated in-memory stand-in.
let overrideDb: Db | null = null;

export function setDatabaseOverride(db: Db | null): void { overrideDb = db; }

export async function connectDatabase(): Promise<Db> {
  if (overrideDb) return overrideDb;
  if (db) return db;
  if (connecting) return connecting;
  const env = loadEnv();
  connecting = (async () => {
    const nextClient = new MongoClient(env.MONGODB_URI, {
      connectTimeoutMS: 5000,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 15000,
      maxPoolSize: 10,
      retryWrites: true,
    });
    await nextClient.connect();
    const nextDb = nextClient.db(env.PARTNERSHIP_DB_NAME);
    await nextDb.command({ ping: 1 });
    client = nextClient;
    db = nextDb;
    return nextDb;
  })();
  try {
    return await connecting;
  } catch (error) {
    connecting = null;
    throw error;
  }
}

export async function getDb(): Promise<Db> {
  if (overrideDb) return overrideDb;
  if (!db) return connectDatabase();
  return db;
}

export async function pingDatabase(): Promise<boolean> {
  if (overrideDb) return true;
  if (!db) return false;
  try {
    await db.command({ ping: 1 });
    return true;
  } catch {
    return false;
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (client) await client.close();
  client = null;
  db = null;
  connecting = null;
}
