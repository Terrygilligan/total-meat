import { useEffect, useState, type FormEvent } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { db } from '../lib/firebase';
import { api } from '../lib/api';
import brand from '@brand/brand.config';
import type { JobOpening } from '@shared/index';

function ApplyForm({ job, onDone }: { job: JobOpening; onDone: () => void }) {
  const { t, i18n } = useTranslation();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setState('sending');
    try {
      await api.applyForJob({
        jobId: job.id,
        name,
        phone,
        ...(message.trim() ? { message } : {}),
        locale: i18n.language,
      });
      setState('sent');
    } catch {
      setState('error');
    }
  };

  if (state === 'sent') {
    return <div className="notice notice-ok">{t('jobs.success')}</div>;
  }

  return (
    <form className="stack" onSubmit={submit}>
      <div className="row">
        <div className="field" style={{ flex: 1 }}>
          <label>{t('jobs.name')}</label>
          <input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={80} />
        </div>
        <div className="field" style={{ flex: 1 }}>
          <label>{t('jobs.phone')}</label>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} required minLength={6} maxLength={20} inputMode="tel" />
        </div>
      </div>
      <div className="field">
        <label>{t('jobs.message')}</label>
        <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} rows={3} />
      </div>
      <label className="row small" style={{ gap: '0.4rem' }}>
        <input type="checkbox" style={{ width: 'auto' }} checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
        {t('jobs.consent_text')}
      </label>
      {state === 'error' && <div className="notice notice-err">{t('jobs.error')}</div>}
      <div className="row">
        <button type="submit" className="btn-primary" disabled={!consent || state === 'sending'}>
          {state === 'sending' ? t('common.loading') : t('jobs.submit')}
        </button>
        <button type="button" className="btn-ghost" onClick={onDone}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}

export default function JobsPage() {
  const { t, i18n } = useTranslation();
  const [jobs, setJobs] = useState<JobOpening[] | null>(null);
  const [applyingTo, setApplyingTo] = useState<string | null>(null);
  const loc = (rec?: Record<string, string>) => (rec ? rec[i18n.language] ?? rec.bg : undefined);

  useEffect(() => {
    getDocs(query(collection(db, 'jobs'), where('active', '==', true)))
      .then((s) =>
        setJobs(
          s.docs
            .map((d) => ({ id: d.id, ...d.data() }) as JobOpening)
            .sort((a, b) => a.sortOrder - b.sortOrder),
        ),
      )
      .catch(() => setJobs([]));
  }, []);

  return (
    <div className="stack" style={{ maxWidth: 760 }}>
      <h2>{t('jobs.title')}</h2>
      <p className="muted">{t('jobs.subtitle')}</p>

      {jobs === null ? (
        <p className="muted">{t('common.loading')}</p>
      ) : jobs.length === 0 ? (
        <div className="card stack">
          <p>{t('jobs.no_openings')}</p>
          <p>
            <a className="btn-secondary" href={`tel:${brand.contact.phone.replace(/\s+/g, '')}`}>
              {t('jobs.call_direct', { phone: brand.contact.phone })}
            </a>
          </p>
        </div>
      ) : (
        jobs.map((job) => (
          <div className="card stack" key={job.id}>
            <div className="row-between">
              <h3 style={{ margin: 0 }}>{loc(job.title)}</h3>
              <span className="small muted">{loc(job.location)}</span>
            </div>
            <table>
              <tbody>
                <tr><th>{t('jobs.pay_label')}</th><td>{loc(job.pay)}</td></tr>
                {job.schedule && (
                  <tr><th>{t('jobs.schedule_label')}</th><td>{loc(job.schedule)}</td></tr>
                )}
              </tbody>
            </table>
            {job.description && <p>{loc(job.description)}</p>}
            {applyingTo === job.id ? (
              <ApplyForm job={job} onDone={() => setApplyingTo(null)} />
            ) : (
              <div className="row">
                <button className="btn-primary" onClick={() => setApplyingTo(job.id)}>
                  {t('jobs.apply')}
                </button>
                <a className="btn-ghost" href={`tel:${brand.contact.phone.replace(/\s+/g, '')}`}>
                  {t('jobs.call_direct', { phone: brand.contact.phone })}
                </a>
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}
