import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@clerk/react';
import ProfileMenu from '../../auth/ProfileMenu';
import logo from './assets/logo.png';
import robot from './assets/robot.png';
import './landing.css';

const THEME_KEY = 'tv-landing-theme';

const STAGES = [
  {
    name: 'Clone',
    text: 'A fresh container copies your repo from GitHub.',
    status: 'Cloning',
    scene: 'An empty lot with a building plan on a sign',
  },
  {
    name: 'Install',
    text: 'It spots your package manager and picks the right Node.',
    status: 'Installing',
    scene: 'A wooden frame with crates delivered beside it',
  },
  {
    name: 'Build',
    text: 'Logs arrive line by line while your build runs.',
    status: 'Building',
    scene: 'A house with half a roof and scaffolding',
  },
  {
    name: 'Live',
    text: 'The light comes on and you get a URL to share.',
    status: 'Live',
    scene: 'A finished house with its lights on',
  },
];

// x offset of each house within the street sprite
const HOUSES = [
  { node: 12, x: -3 },
  { node: 14, x: -75 },
  { node: 16, x: -147 },
  { node: 18, x: -219 },
  { node: 20, x: -291 },
  { node: 22, x: -363 },
];

const TECH = [
  ['Build worker', 'Every build gets its own Docker container on Debian bookworm-slim. It clones the repo, detects the package manager and runs the build.'],
  ['Node versions', 'fnm installs the version a project needs inside its container, so old and new projects never share a setup.'],
  ['Storage', 'Finished builds are uploaded to a Cloudflare R2 bucket, and your site is served from those files.'],
  ['Repair agent', 'Coming soon. It will take three inputs: the codebase, the build output and the logs. You will choose between a plan and a pull request.'],
];

const SUN = 'M4 4h4v4H4zM5 0h2v2H5zM5 10h2v2H5zM0 5h2v2H0zM10 5h2v2h-2zM1 1h2v2H1zM9 1h2v2H9zM1 9h2v2H1zM9 9h2v2H9z';
const MOON = 'M4 1h3v1H6v1H5v4h1v1h1v1h3V8h1v2h-1v1H8v1H4v-1H2v-1H1V8H0V5h1V3h1V2h2z';

function readTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === 'day' ? 'day' : 'night';
  } catch {
    return 'night';
  }
}

export default function Landing() {
  const { isLoaded, isSignedIn } = useAuth();
  const [theme, setTheme] = useState(readTheme);
  const [stage, setStage] = useState(3);
  const [fix, setFix] = useState('pr');

  const night = theme === 'night';

  const toggleTheme = () => {
    const next = night ? 'day' : 'night';
    setTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Storage can be unavailable (private mode); the toggle still works.
    }
  };

  // Hidden until Clerk knows who this is, so the label never flips on screen.
  const cta = (extra = '') => (
    <Link
      to={isSignedIn ? '/dashboard' : '/sign-up'}
      className={`cta ${extra} ${isLoaded ? '' : 'pending'}`}
    >
      {isSignedIn ? 'Go to console' : 'Get started'}
    </Link>
  );

  return (
    <div className={`tv ${theme}`}>
      <section className="hero">
        <div className="pix skyline" aria-hidden="true">
          {[0.6, 1.3, 1.8, 2.6].map((delay, i) => (
            <div key={delay} className={`pix lamp l${i + 1}`} style={{ animationDelay: `${delay}s` }} />
          ))}
        </div>

        <div className="wrap hero-content">
          <header className="topbar">
            <div className="brand">
              <img src={logo} alt="" />
              <span>Tiny Vercel</span>
            </div>
            <div className="actions">
              <button
                type="button"
                className="theme-toggle"
                aria-label={night ? 'Switch to day' : 'Switch to night'}
                onClick={toggleTheme}
              >
                <svg width="24" height="24" viewBox="0 0 12 12" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
                  <path d={night ? SUN : MOON} />
                </svg>
              </button>
              {cta('small')}
              {isSignedIn && (
                <div className="account">
                  <ProfileMenu />
                </div>
              )}
            </div>
          </header>

          <div className="intro">
            <h1>Give your repo a home on the internet</h1>
            <p>
              Tiny Vercel turns a GitHub repo into a live website. It builds on the Node version your project needs and
              shows every line of the log. Build repair is coming soon.
            </p>
            <div className="intro-links">
              {cta()}
              <a href="#how" className="how-link">See how a build works</a>
            </div>
          </div>
        </div>
      </section>

      <section id="how" className="wrap stages">
        <h2>Every deploy builds a house</h2>
        <p className="lead">Pick a stage to see what happens to your code, and what the log says while it happens.</p>

        <div className="stage-view">
          <div
            className="pix scene"
            role="img"
            aria-label={STAGES[stage].scene}
            style={{ backgroundPosition: `calc(${-112 * stage}px * var(--s)) 0` }}
          />
          <div className="log build">
            <div className="log-head">
              <span>you/your-app</span>
              <span className="gold">{STAGES[stage].status}</span>
            </div>
            <div>Cloning you/your-app from GitHub</div>
            <div>Found package.json and yarn.lock</div>
            {stage >= 1 && (
              <>
                <div>Using Node 18</div>
                <div>yarn install</div>
                <div>Packages installed</div>
              </>
            )}
            {stage >= 2 && (
              <>
                <div>yarn build</div>
                <div>Compiled successfully</div>
              </>
            )}
            {stage >= 3 && (
              <>
                <div>Uploading the finished build</div>
                <div className="gold">Your app is live at its own URL</div>
              </>
            )}
          </div>
        </div>

        <div className="steps">
          {STAGES.map((item, i) => (
            <button
              key={item.name}
              type="button"
              className="step stage-btn"
              aria-pressed={stage === i}
              onClick={() => setStage(i)}
            >
              <span className="stage-name">
                <span aria-hidden="true" className={`dot ${i <= stage ? 'done' : ''}`} />
                {item.name}
              </span>
              <span className="stage-text">{item.text}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="wrap block">
        <div className="repair">
          <div className="repair-intro">
            <img src={robot} alt="A small repair robot holding a wrench and a lantern" />
            <span className="badge">Coming soon</span>
            <h2>Broken builds get a repair visit</h2>
            <p>
              An AI agent will read your code, the build output and the logs, then tell you what actually went wrong. It
              will also look into builds that finish but open to a white screen.
            </p>
          </div>

          <div className="repair-demo">
            <div className="log">
              <div>yarn install --frozen-lockfile</div>
              <div className="err">error Your lockfile needs to be updated</div>
            </div>
            <div className="card">
              <p className="diagnosis">
                Your package.json lists packages that yarn.lock doesn’t know about, so yarn stopped before installing
                anything. Your code is fine.
              </p>
              <div className="choices">
                <button type="button" className="step choice" aria-pressed={fix === 'plan'} onClick={() => setFix('plan')}>
                  Just show me the plan
                </button>
                <button type="button" className="step choice" aria-pressed={fix === 'pr'} onClick={() => setFix('pr')}>
                  Fix it and open a PR
                </button>
              </div>
              {fix === 'plan' ? (
                <ol className="result">
                  <li>Run yarn install on your machine.</li>
                  <li>Commit the updated yarn.lock.</li>
                  <li>Deploy again.</li>
                </ol>
              ) : (
                <div className="result">
                  <strong>Update yarn.lock to match package.json</strong>
                  <p>A pull request would open on your repo with one changed file. Nothing merges until you merge it.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="wrap street">
        <h2>Old projects are welcome here</h2>
        <p className="lead">
          That app from years ago can live next door to the one you started today. Each build runs on its own version of
          Node, so neither has to change for the other.
        </p>
        <div className="houses">
          {HOUSES.map(({ node, x }) => (
            <div key={node}>
              <div className="pix house" aria-hidden="true" style={{ backgroundPosition: `calc(${x}px * var(--k)) 0` }} />
              <div className="house-name">Node {node}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="underground">
        <div className="pix soil" aria-hidden="true" />
        <div className="wrap">
          <h2>What runs under the town</h2>
          <dl className="tech">
            {TECH.map(([term, detail]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{detail}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="closing">
        <div className="closing-text">
          <h2>There’s an empty lot for your project</h2>
          <p>{isSignedIn ? 'Pick a repo and watch the light come on.' : 'Sign in, pick a repo and watch the light come on.'}</p>
          {cta()}
        </div>
        <div className="pix lot" role="img" aria-label="A row of pixel houses with one empty lot and a sign in the middle" />
      </section>

      <footer>
        <div className="wrap">
          <span className="name">Tiny Vercel</span>
          <nav>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
            <a href="https://rohantewari.dev">Built by Rohan Tewari</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
