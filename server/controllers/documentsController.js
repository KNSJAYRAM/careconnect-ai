import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import MedicalDocument from '../models/MedicalDocument.js';
import TimelineEvent from '../models/TimelineEvent.js';
import { summarizeDocument } from '../services/aiService.js';
import { validateFileMagicBytes } from '../middleware/uploadMiddleware.js';
import { runWithTransaction } from '../utils/dbTransaction.js';
import { escapeRegex } from '../middleware/sanitizeMiddleware.js';
import { applyFilterSortGroup, buildMongoSort, groupRecordsByField } from '../utils/queryHelpers.js';

const DOC_SORT_FIELDS = ['uploadDate', 'name', 'type', 'createdAt'];
const DOC_GROUP_FIELDS = ['type'];

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const removeFileIfExists = (fileUrl) => {
  if (fileUrl && fileUrl.startsWith('/uploads/')) {
    const filename = fileUrl.replace('/uploads/', '');
    const filePath = path.join(__dirname, '../uploads', filename);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch (err) {
        console.warn('Could not remove file on disk:', err.message);
      }
    }
  }
};

export const getDocuments = async (req, res) => {
  try {
    const userId = req.user._id;
    const { type, search, sortBy = 'uploadDate', order = 'desc', groupBy } = req.query || {};

    if (req.app.locals.useMemoryDb) {
      const db = req.app.locals.inMemoryDb;
      const userItems = db.documents.filter(d => String(d.userId) === String(userId));
      const result = applyFilterSortGroup(userItems, {
        filters: { type },
        search,
        searchFields: ['name', 'description', 'type'],
        sortBy,
        order,
        allowedSortFields: DOC_SORT_FIELDS,
        groupBy: DOC_GROUP_FIELDS.includes(groupBy) ? groupBy : ''
      });
      return res.json(result);
    }

    const query = { userId };
    if (type && type !== 'All') query.type = String(type);
    if (search && String(search).trim()) {
      const regex = new RegExp(escapeRegex(String(search).trim()), 'i');
      query.$or = [{ name: regex }, { description: regex }, { type: regex }];
    }

    const sortObj = buildMongoSort(sortBy, order, DOC_SORT_FIELDS, { uploadDate: -1 });
    const docs = await MedicalDocument.find(query).sort(sortObj);

    if (groupBy && DOC_GROUP_FIELDS.includes(groupBy)) {
      return res.json(groupRecordsByField(docs, groupBy));
    }

    res.json(docs);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getDocumentById = async (req, res) => {
  try {
    const userId = req.user._id;
    const { id } = req.params;

    if (req.app.locals.useMemoryDb) {
      const db = req.app.locals.inMemoryDb;
      const doc = db.documents.find(d => String(d._id) === String(id) && String(d.userId) === String(userId));
      if (!doc) return res.status(404).json({ message: 'Document not found' });
      return res.json(doc);
    }

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid document ID format' });
    }

    const doc = await MedicalDocument.findOne({ _id: id, userId });
    if (!doc) return res.status(404).json({ message: 'Document not found' });
    res.json(doc);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const createDocument = async (req, res) => {
  try {
    const userId = req.user._id;
    let { name, type, description, contentSnippet, uploadDate } = req.body;

    if (!name && req.file) {
      name = req.file.originalname;
    }

    if (!name) {
      return res.status(400).json({ message: 'Document name is required' });
    }

    const validTypes = ['Blood Test', 'Scan', 'Prescription', 'Consultation Report', 'Discharge Summary', 'Other'];
    const docType = validTypes.includes(type) ? type : 'Blood Test';
    const fileUrl = req.file ? `/uploads/${req.file.filename}` : '';

    // If a physical file was uploaded, validate its magic bytes signature to prevent spoofed uploads
    if (req.file) {
      const ext = path.extname(req.file.originalname).toLowerCase();
      const isValidSignature = validateFileMagicBytes(req.file.path, ext);
      if (!isValidSignature) {
        // Clean up invalid file from disk immediately
        if (fs.existsSync(req.file.path)) {
          fs.unlinkSync(req.file.path);
        }
        return res.status(400).json({
          message: `File contents do not match the expected format for ${ext}. Upload rejected for security.`
        });
      }
    }

    // Generate AI Summary
    const aiSummary = await summarizeDocument({
      name,
      type: docType,
      description: description || '',
      contentSnippet: contentSnippet || (req.file ? `Uploaded file: ${req.file.originalname}` : '')
    });

    if (req.app.locals.useMemoryDb) {
      const db = req.app.locals.inMemoryDb;
      const newDoc = {
        _id: 'doc_' + Date.now(),
        userId: String(userId),
        name,
        type: docType,
        fileUrl: fileUrl || '/uploads/sample_report.pdf',
        uploadDate: uploadDate ? new Date(uploadDate) : new Date(),
        description: description || '',
        contentSnippet: contentSnippet || '',
        summary: aiSummary,
        createdAt: new Date()
      };

      db.documents.unshift(newDoc);

      db.timelineEvents.unshift({
        _id: 't_' + Date.now(),
        userId: String(userId),
        type: 'document',
        title: `Medical Document Uploaded: ${name}`,
        description: `Category: ${docType}`,
        date: newDoc.uploadDate,
        relatedId: newDoc._id,
        createdAt: new Date()
      });

      return res.status(201).json(newDoc);
    }

    const doc = await runWithTransaction(false, async (session) => {
      const opts = session ? { session } : {};
      const [createdDoc] = await MedicalDocument.create([{
        userId,
        name,
        type: docType,
        fileUrl: fileUrl || '/uploads/sample_report.pdf',
        uploadDate: uploadDate ? new Date(uploadDate) : new Date(),
        description: description || '',
        contentSnippet: contentSnippet || '',
        summary: aiSummary
      }], opts);

      await TimelineEvent.create([{
        userId,
        type: 'document',
        title: `Medical Document Uploaded: ${name}`,
        description: `Category: ${docType}`,
        date: createdDoc.uploadDate,
        relatedId: createdDoc._id.toString()
      }], opts);

      return createdDoc;
    });

    res.status(201).json(doc);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const deleteDocument = async (req, res) => {
  try {
    const userId = req.user._id;
    const { id } = req.params;

    if (req.app.locals.useMemoryDb) {
      const db = req.app.locals.inMemoryDb;
      const targetDoc = db.documents.find(d => String(d._id) === String(id) && String(d.userId) === String(userId));
      if (!targetDoc) return res.status(404).json({ message: 'Document not found' });

      removeFileIfExists(targetDoc.fileUrl);
      db.documents = db.documents.filter(d => !(String(d._id) === String(id) && String(d.userId) === String(userId)));
      db.timelineEvents = db.timelineEvents.filter(t => !(t.relatedId === String(id) && String(t.userId) === String(userId)));

      return res.json({ message: 'Document removed successfully' });
    }

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid document ID format' });
    }

    const doc = await runWithTransaction(false, async (session) => {
      const opts = session ? { session } : {};
      const deleted = await MedicalDocument.findOneAndDelete({ _id: id, userId }, opts);
      if (!deleted) return null;

      await TimelineEvent.deleteMany({ relatedId: id, userId }, opts);
      return deleted;
    });
    if (!doc) return res.status(404).json({ message: 'Document not found' });

    removeFileIfExists(doc.fileUrl);

    res.json({ message: 'Document removed successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
