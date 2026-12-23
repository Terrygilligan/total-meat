// Cloudflare Turnstile server-side verification — gates the provision trigger.
// https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
export async function verifyTurnstile(secret, token, remoteip) {
    if (!token)
        return false;
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            secret,
            response: token,
            ...(remoteip ? { remoteip } : {}),
        }),
    });
    if (!res.ok)
        return false;
    const j = (await res.json());
    return j.success === true;
}
//# sourceMappingURL=turnstile.js.map