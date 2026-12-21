import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { getMessaging } from 'firebase-admin/messaging';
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

    // Queue notification email + push if the customer has them on file.
    if (after.customer.uid) {
      const userSnap = await db.doc(`users/${after.customer.uid}`).get();
      const userData = userSnap.data();
      const email = userData?.email as string | undefined;
      const tplSnap = await db.doc(`emailTemplates/order_${after.status}`).get();
      const tpl = tplSnap.data();
      // Templates may be flat strings (legacy) or {bg,en} — pick by order locale.
      const lang = after.locale === 'en' ? 'en' : 'bg';
      const pickLoc = (v: unknown): string | undefined =>
        typeof v === 'string'
          ? v
          : ((v as Record<string, string> | undefined)?.[lang] ??
            (v as Record<string, string> | undefined)?.bg);
      const subject =
        pickLoc(tpl?.subject) ??
        (lang === 'en'
          ? `Order #${after.orderNumber}: ${after.status}`
          : `Поръчка #${after.orderNumber}: ${after.status}`);
      const text =
        pickLoc(tpl?.bodyText) ??
        (lang === 'en'
          ? `The status of your order #${after.orderNumber} was updated: ${after.status}.`
          : `Статусът на вашата поръчка #${after.orderNumber} е обновен: ${after.status}.`);

      if (email) {
        await db.collection('mail').add({
          to: email,
          message: {
            subject,
            text,
            ...(tpl?.bodyHtml ? { html: pickLoc(tpl.bodyHtml) } : {}),
          },
        });
      }

      // Push is best-effort — a send failure must never fail the order flow.
      const tokens = (userData?.fcmTokens as string[] | undefined) ?? [];
      if (tokens.length) {
        try {
          const res = await getMessaging().sendEachForMulticast({
            tokens,
            notification: { title: subject, body: text },
          });
          const stale = tokens.filter(
            (_, i) => res.responses[i].error?.code === 'messaging/registration-token-not-registered',
          );
          if (stale.length) {
            await db.doc(`users/${after.customer.uid}`).update({
              fcmTokens: FieldValue.arrayRemove(...stale),
            });
          }
        } catch {
          // Not emulated locally and optional — swallow.
        }
      }
    }
  },
);

/** Nightly housekeeping: stale slots + applicant-data retention purges. */
export const dailySlotRollover = onSchedule(
  { region: REGION, schedule: 'every day 00:30', timeZone: 'Europe/Sofia' },
  async () => {
    const today = new Date().toISOString().slice(0, 10);
    const now = new Date().toISOString();

    // Deactivate past slots so pickers stay clean.
    const stale = await db
      .collection('deliverySlots')
      .where('active', '==', true)
      .where('date', '<', today)
      .get();

    // Bulgaria PDPA Art. 25k: applicants' data kept max 6 months.
    const expiredApps = await db
      .collection('jobApplications')
      .where('deleteAfter', '<', now)
      .get();
    // Job-notification mail carries applicant PII — same retention.
    const expiredMail = await db
      .collection('mail')
      .where('expiresAt', '<', now)
      .get();

    // Chunked commits per collection — one oversized batch (>500 ops) would
    // fail the whole job silently; partial progress per run is fine.
    for (let i = 0; i < stale.docs.length; i += 400) {
      const batch = db.batch();
      stale.docs.slice(i, i + 400).forEach((d) => batch.update(d.ref, { active: false }));
      await batch.commit();
    }
    for (const docs of [expiredApps.docs, expiredMail.docs]) {
      for (let i = 0; i < docs.length; i += 400) {
        const batch = db.batch();
        docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }
  },
);
