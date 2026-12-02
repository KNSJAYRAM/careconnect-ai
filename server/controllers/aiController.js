import { summarizeDocument, generateAppointmentQuestions, organizeHealthInformation } from '../services/aiService.js';
import Appointment from '../models/Appointment.js';
import FollowUp from '../models/FollowUp.js';
import HealthConcern from '../models/HealthConcern.js';

export const summarizeDocumentController = async (req, res) => {
  try {
    const { name, type, description, contentSnippet } = req.body;
    if (!name) {
      return res.status(400).json({ message: 'Document name is required' });
    }

    const summary = await summarizeDocument({ name, type, description, contentSnippet });
    res.json(summary);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const appointmentQuestionsController = async (req, res) => {
  try {
    const { providerName, specialty, reason, notes, healthConcerns } = req.body;
    const prep = await generateAppointmentQuestions({
      providerName: providerName || 'Healthcare Provider',
      specialty: specialty || 'General Physician',
      reason: reason || 'Consultation',
      notes,
      healthConcerns
    });
    res.json(prep);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const organizeInformationController = async (req, res) => {
  try {
    const { query } = req.body;
    if (!query) {
      return res.status(400).json({ message: 'Query is required' });
    }

    const userId = req.user?._id;
    const useMemoryDb = req.app?.locals?.useMemoryDb;
    const db = req.app?.locals?.inMemoryDb;

    // Scoped read-only patient tool callbacks for Gemini Function Calling
    const toolHandlers = userId ? {
      get_upcoming_appointments: async ({ limit = 3 } = {}) => {
        if (useMemoryDb) {
          return (db?.appointments || [])
            .filter(a => String(a.userId) === String(userId) && a.status === 'Upcoming')
            .slice(0, limit)
            .map(a => ({ providerName: a.providerName, specialty: a.specialty, date: a.date, time: a.time, reason: a.reason }));
        }
        return Appointment.find({ userId, status: 'Upcoming' }).sort({ date: 1 }).limit(limit).select('providerName specialty date time reason').lean();
      },
      get_pending_followups: async ({ includeCompleted = false } = {}) => {
        if (useMemoryDb) {
          return (db?.followups || [])
            .filter(f => String(f.userId) === String(userId) && (includeCompleted || f.status !== 'Completed'))
            .map(f => ({ title: f.title, dueDate: f.dueDate, status: f.status }));
        }
        const filter = includeCompleted ? { userId } : { userId, status: { $ne: 'Completed' } };
        return FollowUp.find(filter).sort({ dueDate: 1 }).limit(10).select('title dueDate status').lean();
      },
      get_health_concerns_summary: async () => {
        if (useMemoryDb) {
          return (db?.concerns || [])
            .filter(c => String(c.userId) === String(userId))
            .map(c => ({ title: c.title, category: c.category, severity: c.severity }));
        }
        return HealthConcern.find({ userId }).sort({ date: -1 }).limit(10).select('title category severity').lean();
      }
    } : null;

    const result = await organizeHealthInformation({ query, toolHandlers });
    res.json(result);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
