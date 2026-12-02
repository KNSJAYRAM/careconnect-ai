import mongoose from 'mongoose';

/**
 * Executes a multi-document database operation inside a MongoDB transaction
 * when running against a replica set / mongos.
 *
 * Gracefully falls back to non-transactional execution when:
 * - Running in In-Memory Database mode (`useMemoryDb === true`), or
 * - Connected to a standalone MongoDB instance that does not support multi-document
 *   transactions (MongoServerError code 20 / IllegalOperation).
 *
 * @param {boolean} useMemoryDb - Whether the app is currently using the in-memory store
 * @param {Function} workFn - Async callback receiving `(session)` (or `null` in fallback mode)
 */
export const runWithTransaction = async (useMemoryDb, workFn) => {
  if (useMemoryDb || mongoose.connection.readyState !== 1) {
    return workFn(null);
  }

  let session = null;
  try {
    session = await mongoose.startSession();
    let result;
    await session.withTransaction(async () => {
      result = await workFn(session);
    });
    return result;
  } catch (error) {
    // Standalone MongoDB instances raise code 20 (IllegalOperation) for transactions.
    const isStandaloneUnsupported =
      error?.code === 20 ||
      error?.codeName === 'IllegalOperation' ||
      error?.message?.includes('Transaction numbers are only allowed on a replica set member');

    if (isStandaloneUnsupported) {
      console.warn('MongoDB standalone instance detected; executing multi-write without replica-set transaction.');
      return workFn(null);
    }
    throw error;
  } finally {
    if (session) {
      await session.endSession();
    }
  }
};
