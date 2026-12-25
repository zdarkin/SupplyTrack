import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import mysql, { type Pool } from "mysql2/promise";
import * as schema from "./schema";

type SupplyTrackDb = MySql2Database<typeof schema>;

const globalForDb = globalThis as unknown as {
  mysqlPool?: Pool;
  drizzleDb?: SupplyTrackDb;
};

function getPool(): Pool {
  if (globalForDb.mysqlPool) {
    return globalForDb.mysqlPool;
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL is not defined. Check web/.env.local before connecting to MySQL."
    );
  }
  const created = mysql.createPool({
    uri: databaseUrl,
    waitForConnections: true,
    connectionLimit: 10,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    maxIdle: 2,
    idleTimeout: 20000,
    connectTimeout: 15000,
  });
  globalForDb.mysqlPool = created;
  return created;
}

function getDb(): SupplyTrackDb {
  if (!globalForDb.drizzleDb) {
    globalForDb.drizzleDb = drizzle(getPool(), { schema, mode: "default" });
  }
  return globalForDb.drizzleDb;
}

export const pool = new Proxy({} as Pool, {
  get(_target, prop, receiver) {
    const instance = getPool();
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

export const db = new Proxy({} as SupplyTrackDb, {
  get(_target, prop, receiver) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

export * from "./schema";
