import FollowUp from '../models/FollowUp.js';

/**
 * Background Scheduler / Periodic Job Runner
 *
 * Runs periodic maintenance tasks without external broker dependencies:
 * - Marks past-due 'Pending' follow-up tasks as 'Overdue' automatically, even when
 *   patients haven't visited the Follow-ups endpoint yet.
 * - Uses `.unref()` on the interval timer so it never blocks Node.js graceful shutdown
 *   or automated test suite exit.
 */

let maintenanceTimer = null;

/**
 * Executes a single pass of follow-up overdue status synchronization.
 * Exported directly so unit & integration tests can verify job behavior deterministically.
 */
export const runFollowUpMaintenanceJob = async (app) => {
  const todayStr = new Date().toISOString().split('T')[0];

  if (app?.locals?.useMemoryDb) {
    const followups = app.locals.inMemoryDb?.followups || [];
    let updatedCount = 0;
    for (const item of followups) {
      if (item.status === 'Pending' && item.dueDate && item.dueDate < todayStr) {
        item.status = 'Overdue';
        updatedCount++;
      }
    }
    return { mode: 'in-memory', updatedCount, checkedAt: new Date().toISOString() };
  }

  const result = await FollowUp.updateMany(
    { status: 'Pending', dueDate: { $lt: todayStr } },
    { $set: { status: 'Overdue' } }
  );

  return {
    mode: 'mongodb',
    updatedCount: result?.modifiedCount || 0,
    checkedAt: new Date().toISOString()
  };
};

/**
 * Starts the periodic background maintenance schedule.
 * Default interval: every 60 minutes (3,600,000 ms).
 */
export const startScheduledJobs = (app, intervalMs = 60 * 60 * 1000) => {
  if (maintenanceTimer) {
    clearInterval(maintenanceTimer);
  }

  // Run an initial non-blocking pass shortly after startup
  const startupTimer = setTimeout(() => {
    runFollowUpMaintenanceJob(app)
      .then((res) => {
        if (res.updatedCount > 0) {
          console.log(`[Scheduler] Marked ${res.updatedCount} follow-up(s) as Overdue (${res.mode}).`);
        }
      })
      .catch((err) => console.warn('[Scheduler] Initial maintenance check warning:', err.message));
  }, 1500);
  if (typeof startupTimer.unref === 'function') startupTimer.unref();

  maintenanceTimer = setInterval(() => {
    runFollowUpMaintenanceJob(app)
      .then((res) => {
        if (res.updatedCount > 0) {
          console.log(`[Scheduler] Periodic check updated ${res.updatedCount} overdue follow-up(s).`);
        }
      })
      .catch((err) => console.warn('[Scheduler] Periodic job warning:', err.message));
  }, intervalMs);

  // Prevent timer from keeping the event loop alive during graceful shutdown
  if (typeof maintenanceTimer.unref === 'function') {
    maintenanceTimer.unref();
  }

  return maintenanceTimer;
};

export const stopScheduledJobs = () => {
  if (maintenanceTimer) {
    clearInterval(maintenanceTimer);
    maintenanceTimer = null;
  }
};
