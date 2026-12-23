// clients/{id} registry — the control plane's source of truth for every silo.
// Schema mirrors scripts/provisioner/machine.mjs FirestoreStore writes.
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
export const clientsCol = () => getFirestore().collection('clients');
export async function getClient(id) {
    const snap = await clientsCol().doc(id).get();
    return snap.exists ? { id, data: snap.data() } : null;
}
export async function transition(id, patch, event) {
    await clientsCol()
        .doc(id)
        .update({
        ...patch,
        updatedAt: FieldValue.serverTimestamp(),
        events: FieldValue.arrayUnion(event),
    });
}
export async function countActive() {
    const snap = await clientsCol()
        .where('status', 'in', ['provisioning', 'trial', 'live', 'active'])
        .get();
    return snap.size;
}
//# sourceMappingURL=registry.js.map