import { ObjectId, type Db } from 'mongodb';
import { escapeRegex, mapApplication, normalizeApplicationStatus, type ApplicationStatus } from './application-mapping.js';
import { APPLICANT_TYPES, ALL_PARTNERSHIP_CATEGORIES, isKnownPartnershipCategory } from './partnership-categories.js';
import { HttpError } from '../utils/http.js';

export type ListParams = Record<string, string>;

function pagination(params: ListParams) {
  const page = Math.max(1, Math.min(10000, Number.parseInt(params.page || '1', 10) || 1));
  const limit = Math.max(1, Math.min(100, Number.parseInt(params.limit || '20', 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
}

function toObjectId(value: string): ObjectId {
  if (!/^[a-f\d]{24}$/i.test(value)) throw new HttpError(404, 'NOT_FOUND', 'Record not found.');
  return new ObjectId(value);
}

export function listApplications(db: Db, params: ListParams) {
  const { page, limit, skip } = pagination(params);
  const query: Record<string, unknown> = {};
  const status = params.status;
  const category = params.category;
  const type = params.type;
  if (status === 'pending_review') query.$or = [{ status: { $exists: false } }, { status: null }, { status: { $in: ['pending_review', 'pending', 'Pending review', 'Pending Review', 'submitted'] } }];
  else if (['approved', 'rejected', 'more_information'].includes(status || '')) query.status = { $in: status === 'approved' ? ['approved', 'Approved', 'accepted'] : status === 'rejected' ? ['rejected', 'Rejected', 'declined'] : ['more_information', 'information_requested', 'needs_information'] };
  if (category && isKnownPartnershipCategory(category)) {
    const entry = ALL_PARTNERSHIP_CATEGORIES.find((item) => item.id === category);
    const values = entry ? [entry.id, entry.title, entry.model] : [category];
    const categoryFilter = { $or: ['partnershipCategory', 'categoryId', 'partnerModel', 'category'].map((field) => ({ [field]: { $in: values } })) };
    query.$and = Array.isArray(query.$and) ? [...query.$and, categoryFilter] : [categoryFilter];
  }
  if (type && APPLICANT_TYPES.includes(type as typeof APPLICANT_TYPES[number])) query.applicantType = type;
  const from = params.from; const to = params.to;
  if (from || to) query.createdAt = { ...(from ? { $gte: new Date(`${from}T00:00:00.000Z`) } : {}), ...(to ? { $lte: new Date(`${to}T23:59:59.999Z`) } : {}) };
  const search = (params.q || '').trim().slice(0, 120);
  if (search) {
    const regex = new RegExp(escapeRegex(search), 'i');
    const searchFilter = { $or: ['applicantName', 'fullName', 'name', 'companyName', 'businessName', 'email', 'contact.email', 'applicationReference', 'reference'].map((field) => ({ [field]: regex })) };
    query.$and = query.$or ? [{ $or: query.$or as unknown[] }, searchFilter] : [searchFilter];
    delete query.$or;
  }
  const sortField = ['createdAt', 'updatedAt', 'status'].includes(params.sort || '') ? params.sort! : 'createdAt';
  const direction = params.direction === 'asc' ? 1 : -1;
  const collection = db.collection('partner_applications');
  return Promise.all([collection.countDocuments(query), collection.find(query).sort({ [sortField]: direction, _id: -1 }).skip(skip).limit(limit).toArray()]).then(([total, docs]) => ({ items: docs.map(mapApplication), page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) }));
}

export async function getApplicationDetail(db: Db, id: string) {
  const doc = await db.collection('partner_applications').findOne({ _id: toObjectId(id) } as never);
  if (!doc) return null;
  const notes = await db.collection('partner_admin_notes').find({ targetType: 'application', targetId: id }).sort({ createdAt: -1 }).limit(50).toArray();
  return { item: mapApplication(doc), statusHistory: Array.isArray(doc.statusHistory) ? doc.statusHistory : [], notes: notes.map((note) => ({ id: String(note._id), text: note.text, createdAt: note.createdAt, actorName: note.actorName })) };
}

const ALLOWED_TRANSITIONS = new Set<ApplicationStatus>(['pending_review', 'approved', 'rejected', 'more_information']);

export async function transitionApplication(db: Db, id: string, input: { status: string; rejectionReason?: string; actorId: string }) {
  const status = input.status as ApplicationStatus;
  const reason = (input.rejectionReason || '').trim().slice(0, 1000);
  if (!ALLOWED_TRANSITIONS.has(status)) throw new HttpError(400, 'VALIDATION_ERROR', 'Choose a valid application status.');
  if (status === 'rejected' && !reason) throw new HttpError(400, 'VALIDATION_ERROR', 'Add a rejection reason before rejecting this application.');
  const collection = db.collection('partner_applications');
  const current = await collection.findOne({ _id: toObjectId(id) } as never);
  if (!current) throw new HttpError(404, 'NOT_FOUND', 'Record not found.');
  const from = normalizeApplicationStatus(current.status);
  if (from !== 'pending_review' || !['approved', 'rejected', 'more_information'].includes(status)) throw new HttpError(409, 'INVALID_STATUS_TRANSITION', 'Only pending applications can be approved, rejected, or returned for more information.');
  const now = new Date();
  const result = await collection.updateOne({ _id: toObjectId(id), updatedAt: current.updatedAt } as never, {
    $set: { status, updatedAt: now, ...(status === 'rejected' ? { rejectionReason: reason } : {}) },
    $push: { statusHistory: { from, to: status, actorId: input.actorId, createdAt: now, reason: status === 'rejected' ? reason : '' } },
  } as never);
  if (!result.modifiedCount) throw new HttpError(409, 'CONCURRENT_UPDATE', 'This application changed while you were reviewing it. Refresh and try again.');
  const updated = await collection.findOne({ _id: toObjectId(id) } as never);
  return { item: mapApplication(updated!), accountCreated: false, invitationCreated: false, auditAction: `application_${status}`, from, to: status, reason: status === 'rejected' ? reason : '' };
}
