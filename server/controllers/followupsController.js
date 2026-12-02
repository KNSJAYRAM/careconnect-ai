import mongoose from 'mongoose';
import FollowUp from '../models/FollowUp.js';
import TimelineEvent from '../models/TimelineEvent.js';
import { runWithTransaction } from '../utils/dbTransaction.js';
import { escapeRegex } from '../middleware/sanitizeMiddleware.js';
import { applyFilterSortGroup, buildMongoSort, groupRecordsByField } from '../utils/queryHelpers.js';

const FOLLOWUP_SORT_FIELDS = ['dueDate', 'title', 'status', 'createdAt'];
const FOLLOWUP_GROUP_FIELDS = ['status'];

export const getFollowups = async (req, res) => {
  try {
    const userId = req.user._id;
    const { status, search, sortBy = 'dueDate', order = 'asc', groupBy } = req.query || {};

    if (req.app.locals.useMemoryDb) {
      const db = req.app.locals.inMemoryDb;
      const todayStr = new Date().toISOString().split('T')[0];

      // Update overdue items on read
      db.followups.forEach(f => {
        if (String(f.userId) === String(userId) && f.status === 'Pending' && f.dueDate < todayStr) {
          f.status = 'Overdue';
        }
      });

      const userItems = db.followups.filter(f => String(f.userId) === String(userId));
      const result = applyFilterSortGroup(userItems, {
        filters: { status },
        search,
        searchFields: ['title', 'description'],
        sortBy,
        order,
        allowedSortFields: FOLLOWUP_SORT_FIELDS,
        groupBy: FOLLOWUP_GROUP_FIELDS.includes(groupBy) ? groupBy : ''
      });
      return res.json(result);
    }

    const todayStr = new Date().toISOString().split('T')[0];
    await FollowUp.updateMany(
      { userId, status: 'Pending', dueDate: { $lt: todayStr } },
      { $set: { status: 'Overdue' } }
    );

    const query = { userId };
    if (status && status !== 'All') query.status = String(status);
    if (search && String(search).trim()) {
      const regex = new RegExp(escapeRegex(String(search).trim()), 'i');
      query.$or = [{ title: regex }, { description: regex }];
    }

    const sortObj = buildMongoSort(sortBy, order, FOLLOWUP_SORT_FIELDS, { dueDate: 1 });
    const followups = await FollowUp.find(query).sort(sortObj);

    if (groupBy && FOLLOWUP_GROUP_FIELDS.includes(groupBy)) {
      return res.json(groupRecordsByField(followups, groupBy));
    }

    res.json(followups);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const createFollowup = async (req, res) => {
  try {
    const userId = req.user._id;
    const { appointmentId, title, description, dueDate, status } = req.body;

    if (!title || !title.trim() || !dueDate) {
      return res.status(400).json({ message: 'Title and due date are required' });
    }

    const cleanTitle = title.trim();
    const todayStr = new Date().toISOString().split('T')[0];
    const initialStatus = status || (dueDate < todayStr ? 'Overdue' : 'Pending');

    const validApptId = (appointmentId && mongoose.Types.ObjectId.isValid(appointmentId)) ? appointmentId : undefined;

    if (req.app.locals.useMemoryDb) {
      const db = req.app.locals.inMemoryDb;
      const newFollowup = {
        _id: 'f_' + Date.now(),
        userId: String(userId),
        appointmentId: appointmentId || null,
        title: cleanTitle,
        description: description || '',
        dueDate,
        status: initialStatus,
        createdAt: new Date()
      };

      db.followups.push(newFollowup);

      db.timelineEvents.unshift({
        _id: 't_' + Date.now(),
        userId: String(userId),
        type: 'followup',
        title: `Follow-up Task Created: ${cleanTitle}`,
        description: `Due Date: ${dueDate}`,
        date: new Date(dueDate),
        relatedId: newFollowup._id,
        createdAt: new Date()
      });

      return res.status(201).json(newFollowup);
    }

    const followup = await runWithTransaction(false, async (session) => {
      const opts = session ? { session } : {};
      const [createdFollowup] = await FollowUp.create([{
        userId,
        appointmentId: validApptId,
        title: cleanTitle,
        description: description || '',
        dueDate,
        status: initialStatus
      }], opts);

      await TimelineEvent.create([{
        userId,
        type: 'followup',
        title: `Follow-up Task Created: ${cleanTitle}`,
        description: `Due Date: ${dueDate}`,
        date: new Date(dueDate),
        relatedId: createdFollowup._id.toString()
      }], opts);

      return createdFollowup;
    });

    res.status(201).json(followup);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateFollowup = async (req, res) => {
  try {
    const userId = req.user._id;
    const { id } = req.params;
    const { title, description, dueDate, status, appointmentId } = req.body;

    if (req.app.locals.useMemoryDb) {
      const db = req.app.locals.inMemoryDb;
      const index = db.followups.findIndex(f => String(f._id) === String(id) && String(f.userId) === String(userId));
      if (index === -1) return res.status(404).json({ message: 'Follow-up not found' });

      if (title !== undefined) db.followups[index].title = title.trim();
      if (description !== undefined) db.followups[index].description = description;
      if (dueDate !== undefined) db.followups[index].dueDate = dueDate;
      if (status !== undefined) db.followups[index].status = status;
      if (appointmentId !== undefined) db.followups[index].appointmentId = appointmentId;

      return res.json(db.followups[index]);
    }

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid follow-up ID format' });
    }

    const followup = await FollowUp.findOne({ _id: id, userId });
    if (!followup) return res.status(404).json({ message: 'Follow-up not found' });

    if (title !== undefined) followup.title = title.trim();
    if (description !== undefined) followup.description = description;
    if (dueDate !== undefined) followup.dueDate = dueDate;
    if (status !== undefined) followup.status = status;
    if (appointmentId !== undefined) {
      followup.appointmentId = (appointmentId && mongoose.Types.ObjectId.isValid(appointmentId)) ? appointmentId : null;
    }

    const updated = await followup.save();
    res.json(updated);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const deleteFollowup = async (req, res) => {
  try {
    const userId = req.user._id;
    const { id } = req.params;

    if (req.app.locals.useMemoryDb) {
      const db = req.app.locals.inMemoryDb;
      const exists = db.followups.some(f => String(f._id) === String(id) && String(f.userId) === String(userId));
      if (!exists) return res.status(404).json({ message: 'Follow-up not found' });

      db.followups = db.followups.filter(f => !(String(f._id) === String(id) && String(f.userId) === String(userId)));
      db.timelineEvents = db.timelineEvents.filter(t => !(t.relatedId === String(id) && String(t.userId) === String(userId)));
      return res.json({ message: 'Follow-up removed successfully' });
    }

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid follow-up ID format' });
    }

    const followup = await runWithTransaction(false, async (session) => {
      const opts = session ? { session } : {};
      const deleted = await FollowUp.findOneAndDelete({ _id: id, userId }, opts);
      if (!deleted) return null;

      await TimelineEvent.deleteMany({ relatedId: id, userId }, opts);
      return deleted;
    });
    if (!followup) return res.status(404).json({ message: 'Follow-up not found' });

    res.json({ message: 'Follow-up removed successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
