import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { db, REGION, FieldValue } from '../lib/admin.js';
import type { Order } from '../../../packages/shared/src/types/orders.js';
import type { LoyaltyRules } from '../../../packages/shared/src/types/promos.js';

/** Award loyalty points + queue status emails when an order changes. */
export const onOrderWritten = onDocumentWritten(
  { region: REGION, document: 'orders/{orderId}' },
  async (event) => {
    const before = event.data?.before.data() as Order | undefined;
    const after = event.data?.after.data() as Order | undefined;
    if (!after || before?.status === after.status) return;

    // Loyalty: credit on delivery against the ACTUAL weighed total.
    if (after.status === 'delivered' && after.customer.uid) {
      const rulesSnap = await db.doc('loyaltyRules/main').get();
      const rules = rulesSnap.data() as LoyaltyRules | undefined;
      if (rules?.enabled) {
        const total = after.totals.totalActual ?? after.totals.totalEstimate;
        const points = Math.floor(total * rules.earnPerEuro);
        if (points > 0) {
          await db.doc(`users/${after.customer.uid}`).update({
            loyaltyPoints: FieldValue.increment(points),
          });
        }
      }
    }

    // Free the slot capacity when an order dies.
    if (after.status === 'cancelled' && before?.status !== 'cancelled') {
      await db.doc(`deliverySlots/${after.delivery.slotId}`).update({
        booked: FieldValue.increment(-1),
      });
    }

    // Queue notification email if the customer has one on file.
    if (after.customer.uid) {
      const userSnap = await db.doc(`users/${after.customer.uid}`).get();
      const email = userSnap.data()?.email as string | undefined;
      if (email) {
        const tplSnap = await db.doc(`emailTemplates/order_${after.status}`).get();
        const tpl = tplSnap.data();
        await db.collection('mail').add({
          to: email,
          message: {
            subject: tpl?.subject ?? `Поръчка #${after.orderNumber}: ${after.status}`,
            text:
              tpl?.bodyText ??
              `Статусът на вашата поръчка #${after.orderNumber} е обновен: ${after.status}.`,
            ...(tpl?.bodyHtml ? { html: tpl.bodyHtml } : {}),
          },
        });
      }
    }
  },
);

/** Deactivate past slots nightly so pickers stay clean. */
export const dailySlotRollover = onSchedule(
  { region: REGION, schedule: 'every day 00:30', timeZone: 'Europe/Sofia' },
  async () => {
    const today = new Date().toISOString().slice(0, 10);
    const stale = await db
      .collection('deliverySlots')
      .where('active', '==', true)
      .where('date', '<', today)
      .get();
    if (stale.empty) return;
    const batch = db.batch();
    stale.docs.forEach((d) => batch.update(d.ref, { active: false }));
    await batch.commit();
  },
);
