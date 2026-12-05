import { Link } from "react-router-dom";
import { api, type J } from "../api";
import { Async, Empty, useLoad } from "../ui";

type Mode = "create" | "designs" | "brand" | "assets" | "publish";
const titles: Record<Mode, [string, string]> = {
  create: [
    "What are we building today?",
    "Start with the business outcome. Krevstudio will carry the same facts, brand and approved assets into the work.",
  ],
  designs: [
    "Your design workspaces",
    "Open an existing business to create, edit and export its connected graphics.",
  ],
  brand: [
    "Logo & Brand",
    "Approve a vector mark and manage the same Brand OS used by your sites and designs.",
  ],
  assets: [
    "Your asset libraries",
    "Review your approved images and reuse them across the same business.",
  ],
  publish: [
    "Publishing",
    "See your current website versions, verified public URLs and release history.",
  ],
};
const CREATE_INTENTS = [
  {
    title: "Launch my business",
    detail: "Complete the identity, website and launch checklist in order.",
    path: "today",
  },
  {
    title: "Build a website",
    detail: "Preview 100 industry designs with your approved brand.",
    path: "templates",
  },
  {
    title: "Create my brand",
    detail: "Develop and approve the identity used across every Studio.",
    path: "brand",
  },
  {
    title: "Improve my business",
    detail: "Review verified facts, customer paths and the next priority.",
    path: "presence",
  },
  {
    title: "Create a campaign",
    detail: "Turn one objective into coordinated marketing deliverables.",
    path: "campaigns",
  },
  {
    title: "Make a promotional video",
    detail: "Create editable scenes and export a real MP4.",
    path: "create?tool=video",
  },
  {
    title: "Start selling",
    detail: "Set up a catalogue, enquiries, booking or payment path.",
    path: "build",
  },
  {
    title: "Get more customers",
    detail: "Use observed activity to choose and execute the next action.",
    path: "today",
  },
] as const;
export function KrevWorkspaceEntry({ mode }: { mode: Mode }) {
  const sites = useLoad(() => api<J[]>("GET", "/api/sites"), []);
  const [title, subtitle] = titles[mode];
  return (
    <div className="stack">
      <header className="card stack">
        <p className="k-overline">Krevstudio / {title}</p>
        <h1>{title}</h1>
        <p className="muted">{subtitle}</p>
      </header>
      <Async state={sites}>
        {(items) =>
          items.length === 0 ? (
            <Empty title="Create your first business workspace">
              Your logo, website and creative files will be connected here.{" "}
              <Link to="/app/sites/new">Create a business</Link>
            </Empty>
          ) : (
            <div className="grid">
              {items.map((site) => (
                <article className="card stack krev-workspace" key={site.id}>
                  <div className="row between">
                    <div>
                      <p className="k-overline">Business workspace</p>
                      <h2>{site.name}</h2>
                    </div>
                    <Link className="btn sm quiet" to={`/app/sites/${site.id}`}>
                      Open overview
                    </Link>
                  </div>
                  <p className="muted">
                    {site.description ||
                      "Shared workspace for brand, website and campaign assets"}
                  </p>
                  {mode === "create" ? (
                    <nav
                      className="krev-intent-board"
                      aria-label={`Create for ${site.name}`}
                    >
                      {CREATE_INTENTS.map((intent, index) => (
                        <Link
                          key={`${intent.title}-${index}`}
                          to={`/app/sites/${site.id}/${intent.path}`}
                        >
                          <span className="krev-intent-number">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <span>
                            <strong>{intent.title}</strong>
                            <small>{intent.detail}</small>
                          </span>
                          <span aria-hidden="true">→</span>
                        </Link>
                      ))}
                    </nav>
                  ) : (
                    <div className="row">
                      {mode === "brand" && (
                        <Link
                          className="btn sm"
                          to={`/app/sites/${site.id}/brand`}
                        >
                          Brand DNA
                        </Link>
                      )}
                      {(mode === "designs" || mode === "brand") && (
                        <Link
                          className="btn sm"
                          to={`/app/sites/${site.id}/creative-studio`}
                        >
                          Graphics & logos
                        </Link>
                      )}
                      {mode === "assets" && (
                        <Link
                          className="btn sm ghost"
                          to={`/app/sites/${site.id}/images`}
                        >
                          Assets
                        </Link>
                      )}
                      {mode === "publish" && (
                        <Link
                          className="btn sm ghost"
                          to={`/app/sites/${site.id}/build`}
                        >
                          Websites & publish
                        </Link>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )
        }
      </Async>
      {mode === "create" && (
        <Link className="btn ghost" to="/app/sites/new">
          New business workspace
        </Link>
      )}
    </div>
  );
}
