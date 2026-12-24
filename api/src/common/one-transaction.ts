import { AsyncLocalStorage } from 'node:async_hooks';
import type { DataSource, QueryRunner } from 'typeorm';

const shared = new AsyncLocalStorage<QueryRunner>();
const patched = new WeakSet<DataSource>();

/** Hands the running transaction's connection to every repository, and leaves releasing it to the owner. */
function shareConnection(dataSource: DataSource) {
  if (patched.has(dataSource)) return;
  patched.add(dataSource);
  const original = dataSource.createQueryRunner.bind(dataSource);
  dataSource.createQueryRunner = (mode) => {
    const runner = shared.getStore();
    if (!runner || runner.isReleased) return original(mode);
    return new Proxy(runner, {
      get(target, key) {
        if (key === 'release') return async () => undefined;
        const value: unknown = Reflect.get(target, key, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  };
}

/**
 * Runs work that calls several services as one transaction: all of it is saved, or none of it.
 * Transactions the services open themselves become savepoints inside this one.
 */
export async function inOneTransaction<T>(dataSource: DataSource, work: (runner: QueryRunner) => Promise<T>): Promise<T> {
  shareConnection(dataSource);
  const runner = dataSource.createQueryRunner();
  await runner.connect();
  await runner.startTransaction();
  try {
    const result = await shared.run(runner, () => work(runner));
    await runner.commitTransaction();
    return result;
  } catch (error) {
    if (runner.isTransactionActive) await runner.rollbackTransaction();
    throw error;
  } finally {
    await runner.release();
  }
}
