// Trial notification mail via Brevo REST — same provider as the storefront,
// same axiom: mail never blocks. No key → log + event only.
import { defineSecret, defineString } from 'firebase-functions/params';
import { logger } from 'firebase-functions/v2';
export const brevoKey = defineSecret('BREVO_API_KEY');
const mailFrom = defineString('MAIL_FROM', { default: 'Total Meat Platform <ops@total-meat.web.app>' });
export async function sendMail(to, subject, text) {
    const key = brevoKey.value();
    if (!key || key === 'placeholder') {
        logger.warn('sendMail skipped (no BREVO_API_KEY)', { to, subject });
        return false;
    }
    try {
        const res = await fetch('https://api.brevo.com/v3/smtp/email', {
            method: 'POST',
            headers: { 'api-key': key, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sender: { email: mailFrom.value().replace(/^.*<|>$/g, ''), name: mailFrom.value().replace(/\s*<.*>/, '') },
                to: [{ email: to }],
                subject,
                textContent: text,
            }),
        });
        if (!res.ok) {
            logger.error('brevo send failed', { status: res.status, to, subject });
            return false;
        }
        return true;
    }
    catch (e) {
        logger.error('brevo send error', { error: String(e), to });
        return false;
    }
}
//# sourceMappingURL=mail.js.map