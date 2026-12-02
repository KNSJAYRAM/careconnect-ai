import mongoose from 'mongoose';
import Appointment from '../models/Appointment.js';
import MedicalDocument from '../models/MedicalDocument.js';
import FollowUp from '../models/FollowUp.js';
import TimelineEvent from '../models/TimelineEvent.js';
import HealthConcern from '../models/HealthConcern.js';

const safeTimestamp = (dateStr, timeStr = '') => {
  if (!dateStr) return 0;
  const combo = timeStr ? `${dateStr} ${timeStr}` : dateStr;
  const t = new Date(combo).getTime();
  return isNaN(t) ? 0 : t;
};

export const getDashboardSummary = async (req, res) => {
  try {
    const userId = req.user?._id;
    if (!userId) {
      return res.status(401).json({ message: 'User not authenticated' });
    }

    if (req.app.locals.useMemoryDb) {
      const db = req.app.locals.inMemoryDb;
      const userAppointments = (db.appointments || [])
        .filter(a => String(a.userId) === String(userId))
        .sort((a, b) => safeTimestamp(a.date, a.time) - safeTimestamp(b.date, b.time));

      const userDocs = (db.documents || [])
        .filter(d => String(d.userId) === String(userId))
        .sort((a, b) => safeTimestamp(b.uploadDate) - safeTimestamp(a.uploadDate));

      const userFollowups = (db.followups || []).filter(f => String(f.userId) === String(userId));
      const userTimeline = (db.timelineEvents || [])
        .filter(t => String(t.userId) === String(userId))
        .sort((a, b) => safeTimestamp(b.date) - safeTimestamp(a.date));

      const userConcerns = (db.concerns || []).filter(c => String(c.userId) === String(userId));

      const nextAppointment = userAppointments.find(a => a.status === 'Upcoming') || null;
      const pendingFollowupsCount = userFollowups.filter(f => f.status === 'Pending' || f.status === 'Overdue').length;

      // Aggregate analytics breakdown (mirrors MongoDB $group pipeline in memory mode)
      const countBy = (arr, field, defaultVal) => {
        const map = {};
        for (const item of arr) {
          const k = item[field] || defaultVal;
          map[k] = (map[k] || 0) + 1;
        }
        return Object.entries(map).map(([_id, count]) => ({ _id, count })).sort((a, b) => b.count - a.count);
      };

      return res.json({
        userName: req.user.name || 'User',
        upcomingAppointment: nextAppointment,
        totalDocuments: userDocs.length,
        pendingFollowups: pendingFollowupsCount,
        totalHealthEvents: userTimeline.length,
        totalConcerns: userConcerns.length,
        recentDocuments: userDocs.slice(0, 3),
        recentActivity: userTimeline.slice(0, 5),
        analytics: {
          concernsBySeverity: countBy(userConcerns, 'severity', 'Moderate'),
          documentsByType: countBy(userDocs, 'type', 'Other'),
          followupsByStatus: countBy(userFollowups, 'status', 'Pending')
        }
      });
    }

    // MongoDB validation
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ message: 'Invalid user identifier' });
    }

    const userObjectId = new mongoose.Types.ObjectId(userId);

    const [
      upcomingAppointment,
      totalDocuments,
      pendingFollowups,
      totalHealthEvents,
      totalConcerns,
      recentDocuments,
      recentActivity,
      concernsBySeverity,
      documentsByType,
      followupsByStatus
    ] = await Promise.all([
      Appointment.findOne({ userId, status: 'Upcoming' }).sort({ date: 1, time: 1 }),
      MedicalDocument.countDocuments({ userId }),
      FollowUp.countDocuments({ userId, status: { $in: ['Pending', 'Overdue'] } }),
      TimelineEvent.countDocuments({ userId }),
      HealthConcern.countDocuments({ userId }),
      MedicalDocument.find({ userId }).sort({ uploadDate: -1 }).limit(3),
      TimelineEvent.find({ userId }).sort({ date: -1 }).limit(5),
      // MongoDB Aggregation Pipelines for patient analytics
      HealthConcern.aggregate([
        { $match: { userId: userObjectId } },
        { $group: { _id: '$severity', count: { $sum: 1 } } },
        { $sort: { count: -1 } }
      ]),
      MedicalDocument.aggregate([
        { $match: { userId: userObjectId } },
        { $group: { _id: '$type', count: { $sum: 1 } } },
        { $sort: { count: -1 } }
      ]),
      FollowUp.aggregate([
        { $match: { userId: userObjectId } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
        { $sort: { count: -1 } }
      ])
    ]);

    res.json({
      userName: req.user.name || 'User',
      upcomingAppointment,
      totalDocuments,
      pendingFollowups,
      totalHealthEvents,
      totalConcerns,
      recentDocuments,
      recentActivity,
      analytics: {
        concernsBySeverity,
        documentsByType,
        followupsByStatus
      }
    });
  } catch (error) {
    console.error('Error fetching dashboard summary:', error);
    res.status(500).json({ message: error.message || 'Error generating dashboard summary' });
  }
};
