import { useRef, useState } from "react";
import { ArrowUpRight, Pause, Play } from "lucide-react";
import { Link } from "react-router-dom";

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function WelcomePage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const autoPlay = !prefersReducedMotion();
  const [motionPlaying, setMotionPlaying] = useState(autoPlay);

  const toggleMotion = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().then(
        () => setMotionPlaying(true),
        () => setMotionPlaying(false),
      );
    } else {
      video.pause();
      setMotionPlaying(false);
    }
  };

  return (
    <main className="welcome-screen">
      <video
        ref={videoRef}
        className="welcome-screen__video"
        autoPlay={autoPlay}
        muted
        loop
        playsInline
        preload="metadata"
        aria-hidden="true"
        tabIndex={-1}
        onPlay={() => setMotionPlaying(true)}
        onPause={() => setMotionPlaying(false)}
        onError={() => setMotionPlaying(false)}
      >
        <source src="/assets/motion-homepage.mp4" type="video/mp4" />
      </video>
      <div className="welcome-screen__scrim" aria-hidden="true" />
      <div className="welcome-screen__top">
        <a className="welcome-brand" href="/" aria-label="BGP64 Lab home">
          <img src="/assets/logo.webp" alt="" />
          <span>BGP64 Lab</span>
        </a>
        <div className="welcome-screen__links">
          <a
            href="https://github.com/AhmadSyafiNurroyyan/bgp-hijack-rpki-rov-lab"
            target="_blank"
            rel="noreferrer"
          >
            GitHub <ArrowUpRight size={18} aria-hidden="true" />
          </a>
          <Link to="/app/overview">
            Open dashboard <ArrowUpRight size={18} aria-hidden="true" />
          </Link>
        </div>
      </div>
      <section className="welcome-hero" aria-labelledby="welcome-title">
        <div className="welcome-content">
          <h1 id="welcome-title">
            Trace a route. Test the policy. <br />
            See what changes.
          </h1>
          <p className="welcome-content__summary">
            Explore BGP prefix hijacking, RPKI Route Origin Validation, and IPv6
            connectivity through DNS64 and NAT64 in an isolated Containerlab
            environment.
          </p>
          <div className="welcome-content__actions">
            <Link
              className="button button--primary welcome-content__action"
              to="/app/overview"
            >
              Get started
            </Link>
            <Link
              className="button button--quiet welcome-content__guide"
              to="/app/implementation-guide"
            >
              Read the implementation guide
            </Link>
          </div>
        </div>
      </section>
      <button
        className="welcome-motion-toggle welcome-motion-toggle--floating"
        type="button"
        aria-label={
          motionPlaying ? "Pause background motion" : "Play background motion"
        }
        aria-pressed={motionPlaying}
        onClick={toggleMotion}
      >
        {motionPlaying ? (
          <Pause size={17} aria-hidden="true" />
        ) : (
          <Play size={17} aria-hidden="true" />
        )}
      </button>
    </main>
  );
}
