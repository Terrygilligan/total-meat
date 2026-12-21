import { useEffect, useState, type FormEvent } from 'react';
import { collection, getDocs, orderBy, query, where } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { db } from '../../lib/firebase';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import type { JobApplication, JobApplicationStatus, JobOpening, PickupPoint } from '@shared/index';

type Loc = Record<string, string>;

interface EditingJob {
  id?: string;
  title: Loc;
  location: Loc;
  pay: Loc;
  schedule: Loc;
  description: Loc;
  storeId: string;
  contactEmail: string;
  active: boolean;
  sortOrder: number;
}

const emptyJob = (storeId: string): EditingJob => ({
  title: { bg: '', en: '' },
  location: { bg: '', en: '' },
  pay: { bg: '', en: '' },
  schedule: { bg: '', en: '' },
  description: { bg: '', en: '' },
  storeId,
  contactEmail: '',
  active: true,
  sortOrder: 0,
});

const STATUSES: JobApplicationStatus[] = ['new', 'reviewed', 'rejected', 'hired'];

export default function JobsAdmin() {
  const { t } = useTranslation();
  const { staff } = useAuth();
  const scoped = (staff?.storeIds ?? []).length > 0;
  const allowedStores = staff?.storeIds ?? [];

  const [tab, setTab] = useState<'postings' | 'applications'>('postings');
  const [jobs, setJobs] = useState<JobOpening[]>([]);
  const [apps, setApps] = useState<JobApplication[]>([]);
  const [pickupPoints, setPickupPoints] = useState<PickupPoint[]>([]);
  const [editing, setEditing] = useState<EditingJob | null>(null);
  const [saveError, setSaveError] = useState(false);

  const storeName = (id?: string) =>
    id ? pickupPoints.find((p) => p.id === id)?.name.bg ?? id : t('admin.store_none');

  const load = () => {
    // Rules aren't filters — scoped staff MUST constrain reads to their stores.
    const jobsQ = scoped
      ? query(collection(db, 'jobs'), where('storeId', 'in', allowedStores))
      : query(collection(db, 'jobs'));
    getDocs(jobsQ).then((s) =>
      setJobs(
        s.docs
          .map((d) => ({ id: d.id, ...d.data() }) as JobOpening)
          .sort((a, b) => a.sortOrder - b.sortOrder),
      ),
    );
    const appsQ = scoped
      ? query(
          collection(db, 'jobApplications'),
          where('storeId', 'in', allowedStores),
          orderBy('createdAt', 'desc'),
        )
      : query(collection(db, 'jobApplications'), orderBy('createdAt', 'desc'));
    getDocs(appsQ)
      .then((s) => setApps(s.docs.map((d) => ({ id: d.id, ...d.data() }) as JobApplication)))
      .catch(() => setApps([]));
    getDocs(collection(db, 'pickupPoints')).then((s) =>
      setPickupPoints(s.docs.map((d) => ({ id: d.id, ...d.data() }) as PickupPoint)),
    );
  };
  useEffect(() => { void load(); }, []);

  const visiblePoints = scoped
    ? pickupPoints.filter((p) => allowedStores.includes(p.id))
    : pickupPoints;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const strip = (l: Loc) => Object.fromEntries(Object.entries(l).filter(([, v]) => v.trim()));
    const { id, ...rest } = editing;
    try {
      await api.upsertJob({
        ...(id ? { id } : {}),
        title: strip(rest.title),
        location: strip(rest.location),
        pay: strip(rest.pay),
        ...(rest.schedule.bg || rest.schedule.en ? { schedule: strip(rest.schedule) } : {}),
        ...(rest.description.bg || rest.description.en ? { description: strip(rest.description) } : {}),
        storeId: editing.storeId || null,
        ...(editing.contactEmail ? { contactEmail: editing.contactEmail } : {}),
        active: editing.active,
        sortOrder: editing.sortOrder,
      });
      setEditing(null);
      load();
    } catch {
      setSaveError(true);
    }
  };

  const setStatus = async (id: string, status: JobApplicationStatus) => {
    await api.updateJobApplication({ id, status });
    load();
  };

  const locField = (
    key: 'title' | 'location' | 'pay' | 'schedule' | 'description',
    required = false,
  ) =>
    editing && (
      <div className="row" key={key}>
        <div className="field" style={{ flex: 1 }}>
          <label>{t(`admin.j${key}_bg`)}</label>
          <input
            required={required}
            value={editing[key].bg ?? ''}
            onChange={(e) => setEditing({ ...editing, [key]: { ...editing[key], bg: e.target.value } })}
          />
        </div>
        <div className="field" style={{ flex: 1 }}>
          <label>{t(`admin.j${key}_en`)}</label>
          <input
            value={editing[key].en ?? ''}
            onChange={(e) => setEditing({ ...editing, [key]: { ...editing[key], en: e.target.value } })}
          />
        </div>
      </div>
    );

  return (
    <div className="stack">
      <div className="row-between">
        <h2>{t('admin.jobs')}</h2>
        <div className="row">
          <button className={tab === 'postings' ? 'btn-primary' : 'btn-ghost'} onClick={() => setTab('postings')}>
            {t('admin.jpostings')}
          </button>
          <button className={tab === 'applications' ? 'btn-primary' : 'btn-ghost'} onClick={() => setTab('applications')}>
            {t('admin.job_apps')} ({apps.length})
          </button>
        </div>
      </div>

      {tab === 'postings' ? (
        <>
          <table>
            <thead>
              <tr><th>{t('admin.jtitle_th')}</th><th>{t('admin.store')}</th><th>{t('jobs.pay_label')}</th><th>{t('admin.active')}</th><th></th></tr>
            </thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.id}>
                  <td>{j.title.bg}</td>
                  <td className="small">{storeName(j.storeId)}</td>
                  <td className="small">{j.pay.bg}</td>
                  <td>{j.active ? '✓' : '—'}</td>
                  <td className="row">
                    <button
                      className="btn-ghost"
                      onClick={() =>
                        setEditing({
                          id: j.id,
                          title: { bg: j.title.bg ?? '', en: j.title.en ?? '' },
                          location: { bg: j.location.bg ?? '', en: j.location.en ?? '' },
                          pay: { bg: j.pay.bg ?? '', en: j.pay.en ?? '' },
                          schedule: { bg: j.schedule?.bg ?? '', en: j.schedule?.en ?? '' },
                          description: { bg: j.description?.bg ?? '', en: j.description?.en ?? '' },
                          storeId: j.storeId ?? '',
                          contactEmail: j.contactEmail ?? '',
                          active: j.active,
                          sortOrder: j.sortOrder,
                        })
                      }
                    >
                      {t('common.edit')}
                    </button>
                    <button
                      className="btn-ghost"
                      onClick={async () => { await api.deleteJob({ id: j.id }); load(); }}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
              {jobs.length === 0 && (
                <tr><td colSpan={5} className="muted small">{t('admin.jpostings_empty')}</td></tr>
              )}
            </tbody>
          </table>
          <div className="card row">
            <button
              className="btn-secondary"
              onClick={() => setEditing(emptyJob(scoped ? allowedStores[0] : ''))}
            >
              + {t('common.add')}
            </button>
          </div>
        </>
      ) : (
        <table>
          <thead>
            <tr>
              <th>{t('checkout.name')}</th><th>{t('jobs.phone')}</th><th>{t('admin.jtitle_th')}</th>
              <th>{t('admin.store')}</th><th>{t('admin.jdate')}</th><th>{t('admin.jstatus')}</th><th></th>
            </tr>
          </thead>
          <tbody>
            {apps.map((a) => (
              <tr key={a.id}>
                <td>{a.name}{a.message && <div className="small muted">{a.message}</div>}</td>
                <td className="small"><a href={`tel:${a.phone.replace(/\s+/g, '')}`}>{a.phone}</a></td>
                <td className="small">{a.jobTitle}</td>
                <td className="small">{storeName(a.storeId)}</td>
                <td className="small">{a.createdAt.slice(0, 10)}</td>
                <td>
                  <select value={a.status} onChange={(e) => setStatus(a.id, e.target.value as JobApplicationStatus)}>
                    {STATUSES.map((s) => <option key={s} value={s}>{t(`admin.jst_${s}`)}</option>)}
                  </select>
                </td>
                <td>
                  <button
                    className="btn-ghost"
                    onClick={async () => { await api.updateJobApplication({ id: a.id, delete: true }); load(); }}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))}
            {apps.length === 0 && (
              <tr><td colSpan={7} className="muted small">{t('admin.japps_empty')}</td></tr>
            )}
          </tbody>
        </table>
      )}

      {editing && (
        <form className="card stack" onSubmit={save}>
          <h3>{editing.id ? t('common.edit') : t('common.add')}</h3>
          {locField('title', true)}
          {locField('location', true)}
          {locField('pay', true)}
          {locField('schedule')}
          {locField('description')}
          <div className="row">
            <div className="field" style={{ flex: 1 }}>
              <label>{t('admin.store')}</label>
              <select
                value={editing.storeId}
                disabled={scoped && allowedStores.length === 1}
                onChange={(e) => setEditing({ ...editing, storeId: e.target.value })}
              >
                {!scoped && <option value="">{t('admin.store_none')}</option>}
                {visiblePoints.map((p) => (
                  <option key={p.id} value={p.id}>{p.name.bg}</option>
                ))}
              </select>
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label>{t('admin.jcontact')}</label>
              <input
                type="email"
                value={editing.contactEmail}
                onChange={(e) => setEditing({ ...editing, contactEmail: e.target.value })}
              />
            </div>
            <div className="field">
              <label>{t('admin.jsort')}</label>
              <input
                type="number"
                min={0}
                max={10000}
                value={editing.sortOrder}
                onChange={(e) => setEditing({ ...editing, sortOrder: Number(e.target.value) || 0 })}
              />
            </div>
          </div>
          <label className="row" style={{ gap: '0.4rem' }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={editing.active} onChange={(e) => setEditing({ ...editing, active: e.target.checked })} />
            {t('admin.active')}
          </label>
          {saveError && <div className="notice notice-err">{t('jobs.error')}</div>}
          <div className="row">
            <button type="submit" className="btn-primary">{t('common.save')}</button>
            <button type="button" className="btn-ghost" onClick={() => setEditing(null)}>{t('common.cancel')}</button>
          </div>
        </form>
      )}
    </div>
  );
}
