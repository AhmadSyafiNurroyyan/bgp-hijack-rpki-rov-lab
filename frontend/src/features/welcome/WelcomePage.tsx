import { Link } from 'react-router-dom'

export function WelcomePage() {
  return (
    <main className="welcome-screen">
      <div className="welcome-screen__top">
        <a className="welcome-brand" href="/" aria-label="BGP ROV Lab home">
          <img src="/assets/logo.webp" alt="" />
          <span>BGP ROV Lab</span>
        </a>
        <div className="welcome-screen__links">
          <a href="https://github.com/AhmadSyafiNurroyyan/bgp-hijack-rpki-rov-lab" target="_blank" rel="noreferrer">GitHub</a>
          <Link to="/app/overview">Open dashboard</Link>
        </div>
      </div>
      <section className="welcome-hero" aria-labelledby="welcome-title">
        <div className="welcome-content">
          <p className="welcome-content__kicker">A hands-on network lab</p>
          <h1 id="welcome-title">Trace a route. Test the policy. See what changes.</h1>
          <p className="welcome-content__summary">
            Explore BGP prefix hijacking, RPKI Route Origin Validation, and IPv6 connectivity through DNS64 and NAT64 in an isolated Containerlab environment.
          </p>
          <div className="welcome-content__actions">
            <Link className="button button--primary welcome-content__action" to="/app/overview">Get started</Link>
            <Link className="button button--quiet welcome-content__guide" to="/app/implementation-guide">Read the implementation guide</Link>
          </div>
        </div>
        <aside className="welcome-visual" aria-label="Prefix announcements configured in this lab">
          <div className="welcome-visual__heading">
            <span>Prefix announcements</span>
            <span>Lab configuration</span>
          </div>
          <article className="prefix-example">
            <div><span>Origin</span><code>AS65010</code></div>
            <strong>203.0.113.0/24</strong>
            <p>Authorized origin prefix</p>
          </article>
          <div className="prefix-comparison" aria-hidden="true"><span /></div>
          <article className="prefix-example prefix-example--specific">
            <div><span>Hijacker</span><code>AS65020</code></div>
            <strong>203.0.113.0/25</strong>
            <p>More-specific announcement</p>
          </article>
          <p className="welcome-visual__note">Observed outcomes depend on the selected scenario and the validator’s ROV policy.</p>
        </aside>
      </section>
      <footer className="welcome-footer">
        <span>BGP hijacking</span>
        <span>RPKI ROV</span>
        <span>DNS64</span>
        <span>NAT64</span>
      </footer>
    </main>
  )
}
