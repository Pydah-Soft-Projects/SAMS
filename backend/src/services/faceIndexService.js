import Registration from '../models/Registration.js';
import HrmsEmployeeRegistration from '../models/HrmsEmployeeRegistration.js';
import { REGISTRATION_STATUS } from '../constants/index.js';
import { syncFaceIndex, upsertFaceIndexEntry, removeFaceIndexEntry } from './aiClient.js';

export const HRMS_FACE_ID_PREFIX = 'hrms:';

const EMBEDDING_SIZE = parseInt(process.env.FACE_EMBEDDING_SIZE || '512', 10);

function isValidEmbedding(embedding) {
  return Array.isArray(embedding) && embedding.length === EMBEDDING_SIZE;
}

export async function rebuildFaceIndexFromDb() {
  // .lean() matters here: hydrating thousands of 512-float arrays into
  // mongoose documents roughly triples the memory needed for the sync.
  const [verified, verifiedHrms] = await Promise.all([
    Registration.find({
      status: REGISTRATION_STATUS.VERIFIED,
      faceEmbedding: { $exists: true, $ne: [] },
    })
      .select('_id faceEmbedding')
      .lean(),
    HrmsEmployeeRegistration.find({
      frsStatus: 'verified',
      faceEmbedding: { $exists: true, $ne: [] },
    })
      .select('_id faceEmbedding')
      .lean(),
  ]);

  const regEntries = verified
    .filter((r) => isValidEmbedding(r.faceEmbedding))
    .map((r) => ({
      id: r._id.toString(),
      embedding: r.faceEmbedding,
    }));

  const hrmsEntries = verifiedHrms
    .filter((r) => isValidEmbedding(r.faceEmbedding))
    .map((r) => ({
      id: `${HRMS_FACE_ID_PREFIX}${r._id.toString()}`,
      embedding: r.faceEmbedding,
    }));

  const entries = [...regEntries, ...hrmsEntries];
  const skipped = verified.length + verifiedHrms.length - entries.length;
  const result = await syncFaceIndex(entries);

  return {
    indexed: result.count ?? entries.length,
    skipped,
    totalVerified: verified.length + verifiedHrms.length,
  };
}

export async function indexVerifiedRegistration(registration) {
  if (
    registration.status !== REGISTRATION_STATUS.VERIFIED ||
    !isValidEmbedding(registration.faceEmbedding)
  ) {
    return null;
  }

  return upsertFaceIndexEntry(registration._id.toString(), registration.faceEmbedding);
}

export async function removeRegistrationFromFaceIndex(registrationId) {
  return removeFaceIndexEntry(registrationId.toString());
}

export async function indexHrmsEmployeeRegistration(doc) {
  if (doc?.frsStatus !== 'verified' || !isValidEmbedding(doc?.faceEmbedding)) {
    return null;
  }
  return upsertFaceIndexEntry(`${HRMS_FACE_ID_PREFIX}${doc._id.toString()}`, doc.faceEmbedding);
}

export async function removeHrmsEmployeeFromFaceIndex(id) {
  return removeFaceIndexEntry(`${HRMS_FACE_ID_PREFIX}${id.toString()}`);
}
