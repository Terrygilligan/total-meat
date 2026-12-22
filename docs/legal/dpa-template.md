# Data Processing Agreement (template)

Art. 28 GDPR agreement between a client ("Controller") and the platform operator
("Processor"). One signed copy per client; fill the bracketed fields.

---

**Parties**

- **Controller:** [client company name], UIC [ЕИК], registered address [address],
  represented by [name], email [email].
- **Processor:** [operator entity], UIC [ЕИК], registered address [address],
  contact [email].

**1. Subject matter and duration**

Processor operates the Controller's online store (hosting, ordering, customer
accounts, staff administration, transactional email) on behalf of the Controller
for the duration of the service agreement.

**2. Nature and purpose of processing**

Storage and processing of personal data strictly necessary to operate the
store: customer orders and fulfilment, customer accounts, staff administration,
job applications, and transactional notification emails. No sale, advertising
use, or profiling of end-customer data.

**3. Categories of data subjects and data**

- Store customers: name, phone, delivery addresses, order history, account
  credentials (Firebase Auth), loyalty balances.
- Staff: name, email, role/permissions.
- Job applicants: name, phone, application message (auto-deleted ≤ 6 months
  after selection closes).

**4. Sub-processors**

| Sub-processor | Service | Location |
|---|---|---|
| Google Firebase / Google Cloud | hosting, database (Firestore, europe-west3), functions, auth, push (FCM) | EU (europe-west3) |
| Brevo | transactional email delivery | EU |
| Cloudflare | web analytics beacon (only if enabled + consented) | EU/US with SCCs |

Processor will notify Controller of sub-processor changes; Controller may object
within 14 days.

**5. Processor obligations**

- Process data only on documented Controller instructions.
- Confidentiality undertakings for all persons handling the data.
- Appropriate technical/organisational measures: HTTPS-only access, callable-
  gated writes, role-based permissions, Firestore security rules, audit logging.
- Assist Controller with data-subject requests (access/erasure — the platform
  provides a self-service erasure flow and an admin erasure callable).
- Notify Controller without undue delay of any personal-data breach.
- Delete or return all personal data on termination (Firestore export via the
  platform's backup tooling, then project deletion or handover).
- Make available information reasonably necessary to demonstrate compliance.

**6. Controller obligations**

- Lawful basis for processing (contract for orders; consent where applicable).
- Privacy policy naming the platform and sub-processors; cookie consent for
  analytics where enabled.
- Fiscal/consumer obligations (НАП fiscal receipts, consumer terms) remain with
  Controller — platform emails are notifications, not fiscal documents.

**7. Liability and term**

Follows the service agreement. Termination: data exported and handed over;
Processor deletes residual data within [30] days unless legally required
otherwise.

Signed: Controller ______________ Processor ______________ Date ____
