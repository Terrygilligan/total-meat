import { Link } from 'react-router-dom';
import { PRESETS } from '../presets/catalog';
import { useAuth } from '../context/AuthContext';
import { PLATFORM_NAME } from '../config';

export default function Landing() {
  const { user } = useAuth();
  return (
    <>
      <header className="topbar">
        <Link to="/" className="brand">{PLATFORM_NAME}</Link>
        <nav>
          {user ? (
            <>
              <Link to="/dashboard">Dashboard</Link>
              <Link to="/login">Account</Link>
            </>
          ) : (
            <>
              <Link to="/login">Log in</Link>
              <Link to="/signup" className="btn">Get started</Link>
            </>
          )}
        </nav>
      </header>

      <section className="hero">
        <h1>Your business online in about 15 minutes.</h1>
        <p>
          Pick a style, sign up, and we build your shop on a free 14-day trial —
          your own site, your own admin panel, no code. Keep it by subscribing,
          or let it expire and take your data with you.
        </p>
        <div className="steps">
          <div><b>1 — Style</b>Choose a look below, or describe your business</div>
          <div><b>2 — Sign up</b>Name, email — that's it</div>
          <div><b>3 — Live</b>We build your site; you run it from your own admin</div>
        </div>
      </section>

      <div className="grid">
        <Link className="card describe" to="/describe">
          <h3>Describe my business instead</h3>
          <p>
            Tell us what you do — our AI drafts a custom look, tagline and
            starter catalog. You review it before anything is built.
          </p>
          <span className="tag">custom design</span>
        </Link>
        {PRESETS.map((p) => (
          <Link key={p.slug} className="card" to={`/signup?preset=${p.slug}`}>
            <div className="thumb">
              <img src={`/presets/${p.slug}/mockup.png`} alt="" loading="lazy" />
            </div>
            <div className="meta">
              <h3>{p.name}</h3>
              <p>{p.blurb}</p>
              <span className="tag">mode: {p.mode}</span>
              {p.seeded ? (
                <span className="tag seed">comes with a stocked catalog</span>
              ) : (
                <span className="tag">starts with an empty catalog</span>
              )}
            </div>
          </Link>
        ))}
      </div>

      <footer className="footer">
        {PLATFORM_NAME} — Bulgarian small-business storefronts. Free 14-day trial, no card required.
      </footer>
    </>
  );
}
