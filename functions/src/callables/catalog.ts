import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { db, REGION, nowIso } from '../lib/admin.js';
import { requireStaffPerm } from '../lib/guard.js';
import { audit } from '../lib/audit.js';
import {
  productSchema,
  categorySchema,
} from '../../../packages/shared/src/validation/schemas.js';

export const upsertProduct = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'products.manage');
  const { id, ...data } = request.data as { id?: string } & Record<string, unknown>;
  const parsed = productSchema.parse(data);
  const ref = id ? db.doc(`products/${id}`) : db.collection('products').doc();
  await ref.set(
    {
      ...parsed,
      updatedAt: nowIso(),
      ...(id ? {} : { createdAt: nowIso() }),
    },
    { merge: true },
  );
  await audit(uid, id ? 'product.update' : 'product.create', `products/${ref.id}`);
  return { id: ref.id };
});

export const deleteProduct = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'products.manage');
  const { id } = request.data as { id?: string };
  if (!id) throw new HttpsError('invalid-argument', 'id required');
  await db.doc(`products/${id}`).update({ available: false, updatedAt: nowIso() });
  await audit(uid, 'product.archive', `products/${id}`);
  return { ok: true };
});

export const upsertCategory = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'products.manage');
  const { id, ...data } = request.data as { id?: string } & Record<string, unknown>;
  const parsed = categorySchema.parse(data);
  const ref = id ? db.doc(`categories/${id}`) : db.collection('categories').doc();
  await ref.set(parsed, { merge: true });
  await audit(uid, id ? 'category.update' : 'category.create', `categories/${ref.id}`);
  return { id: ref.id };
});

export const deleteCategory = onCall({ region: REGION }, async (request) => {
  const uid = await requireStaffPerm(request, 'products.manage');
  const { id } = request.data as { id?: string };
  if (!id) throw new HttpsError('invalid-argument', 'id required');
  const inUse = await db
    .collection('products')
    .where('categoryId', '==', id)
    .limit(1)
    .get();
  if (!inUse.empty) {
    throw new HttpsError('failed-precondition', 'Category has products — reassign first.');
  }
  await db.doc(`categories/${id}`).delete();
  await audit(uid, 'category.delete', `categories/${id}`);
  return { ok: true };
});
