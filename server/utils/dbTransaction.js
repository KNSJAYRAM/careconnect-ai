import mongoose from 'mongoose';

// Runs multi-document writes in a MongoDB transaction when on a replica set;
// falls back to direct execution on standalone MongoDB instances or in-memory mode.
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
