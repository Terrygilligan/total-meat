import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { defineSecret, defineString } from 'firebase-functions/params';
import { logger } from 'firebase-functions/v2';
import { REGION } from '../lib/admin.js';

/**
 * Mail transport — consumes docs written to `mail/` by app code
 * (same contract as the firestore-send-email extension) and delivers
 * them through a transactional provider's REST API.
 *
 * Config (functions params / secrets):
 *   MAIL_PROVIDER   'brevo' (default) | 'resend'
 *   MAIL_FROM       e.g. 'Total Meat <orders@total-meat.bg>'
 *   BREVO_API_KEY   secret (Brevo → SMTP & API → API keys)
 *   RESEND_API_KEY  secret (Resend → API Keys)
 *
 * With no provider key configured the doc is marked failed and logged —
 * nothing throws, so the queue stays inspectable instead of retry-looping.
 */

const mailProvider = defineString('MAIL_PROVIDER', { default: 'brevo' });
const mailFrom = defineString('MAIL_FROM', { default: 'Total Meat <orders@localhost>' });
const brevoKey = defineSecret('BREVO_API_KEY');
const resendKey = defineSecret('RESEND_API_KEY');

interface MailDoc {
  to: string | string[];
  message: { subject: string; text?: string; html?: string };
}

async function sendViaBrevo(key: string, from: string, m: MailDoc): Promise<void> {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sender: { name: 'Total Meat', email: from.match(/<(.+)>/)?.[1] ?? from },
      to: (Array.isArray(m.to) ? m.to : [m.to]).map((email) => ({ email })),
      subject: m.message.subject,
      textContent: m.message.text,
      htmlContent: m.message.html,
    }),
  });
  if (!res.ok) throw new Error(`brevo ${res.status}: ${await res.text()}`);
}

async function sendViaResend(key: string, from: string, m: MailDoc): Promise<void> {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to: Array.isArray(m.to) ? m.to : [m.to],
      subject: m.message.subject,
      text: m.message.text,
      html: m.message.html,
    }),
  });
  if (!res.ok) throw new Error(`resend ${res.status}: ${await res.text()}`);
}

export const sendMail = onDocumentCreated(
  {
    region: REGION,
    document: 'mail/{id}',
    secrets: [brevoKey, resendKey],
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;
    const mail = snap.data() as MailDoc;
    const provider = mailProvider.value();
    const from = mailFrom.value();
    const key = provider === 'resend' ? resendKey.value() : brevoKey.value();

    try {
      if (!key) {
        throw new Error(`mail transport not configured (MAIL_PROVIDER=${provider}, key missing)`);
      }
      if (provider === 'resend') await sendViaResend(key, from, mail);
      else await sendViaBrevo(key, from, mail);
      // Mirror the extension's delivery state so docs stay compatible.
      await snap.ref.update({
        delivery: { state: 'SUCCESS', endTime: new Date().toISOString() },
      });
    } catch (e) {
      const msg = (e as Error).message;
      logger.error('mail send failed', { id: snap.id, to: mail.to, error: msg });
      await snap.ref.update({
        delivery: { state: 'ERROR', error: msg, endTime: new Date().toISOString() },
      });
    }
  },
);


