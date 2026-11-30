import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, type J } from "../api";
import { Async, Notice, errText, useLoad } from "../ui";

const label = (value: string) =>
  value
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

export function TemplateGallery() {
  const { id } = useParams();
  const gallery = useLoad(() => api("GET", "/api/templates"), []);
  const discovery = useLoad(
    () => api("GET", `/api/sites/${id}/templates/state`),
    [id],
  );
  const [industry, setIndustry] = useState("all");
  const [style, setStyle] = useState("all");
  const [collection, setCollection] = useState("all");
  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState<{ url: string; title: string } | null>(
    null,
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<J | null>(null);
  const [creationMode, setCreationMode] = useState("quick-start");
  const [instruction, setInstruction] = useState("");
  const templates: J[] = gallery.data?.templates ?? [];
  const discoveryById = useMemo(
    () =>
      new Map<string, J>(
        (discovery.data ?? []).map((item: J) => [item.templateId, item]),
      ),
    [discovery.data],
  );
  const styles = useMemo(
    () => [...new Set(templates.flatMap((template) => template.tags))].sort(),
    [templates],
  );
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return templates
      .filter(
        (template) =>
          (industry === "all" || template.industry === industry) &&
          (style === "all" || template.tags.includes(style)) &&
          (collection === "all" ||
            (collection === "favorites" &&
              discoveryById.get(template.templateId)?.favorite) ||
            (collection === "recent" &&
              discoveryById.get(template.templateId)?.lastViewedAt)) &&
          (!needle ||
            [
              template.templateId,
              template.subIndustry,
              template.designDirection,
              template.summary,
              ...template.tags,
            ].some((value: string) => value.toLowerCase().includes(needle))),
      )
      .sort((a, b) => {
        if (collection !== "recent") return 0;
        return String(
          discoveryById.get(b.templateId)?.lastViewedAt ?? "",
        ).localeCompare(
          String(discoveryById.get(a.templateId)?.lastViewedAt ?? ""),
        );
      });
  }, [collection, discoveryById, industry, query, style, templates]);

  const recordView = async (templateId: string) => {
    await api("POST", `/api/sites/${id}/templates/${templateId}/view`, {});
    discovery.reload();
  };

  const openDemo = async (template: J) => {
    setError(null);
    try {
      await recordView(template.templateId);
      setPreview({
        url: `/api/templates/${template.templateId}/preview/`,
        title: template.designDirection,
      });
    } catch (reason) {
      setError(errText(reason));
    }
  };

  const toggleFavorite = async (template: J) => {
    setError(null);
    try {
      await api(
        "POST",
        `/api/sites/${id}/templates/${template.templateId}/favorite`,
        { favorite: !discoveryById.get(template.templateId)?.favorite },
      );
      discovery.reload();
    } catch (reason) {
      setError(errText(reason));
    }
  };

  const previewWithBrand = async (template: J) => {
    setBusy(template.templateId);
    setError(null);
    try {
      await recordView(template.templateId);
      const result = await api(
        "POST",
        `/api/sites/${id}/templates/${template.templateId}/preview`,
        {
          creationMode,
          ...(instruction.trim() ? { instruction: instruction.trim() } : {}),
        },
      );
      setPreview({
        url: result.previewUrl,
        title: `${template.designDirection} with my brand`,
      });
    } catch (reason) {
      setError(errText(reason));
    } finally {
      setBusy(null);
    }
  };

  const apply = async (template: J) => {
    setBusy(template.templateId);
    setError(null);
    setSaved(null);
    try {
      const result = await api(
        "POST",
        `/api/sites/${id}/templates/${template.templateId}/apply`,
        {
          creationMode,
          ...(instruction.trim() ? { instruction: instruction.trim() } : {}),
        },
      );
      setSaved(result);
    } catch (reason) {
      setError(errText(reason));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="stack">
      <header className="card stack">
        <div className="row between">
          <div>
            <p className="k-overline">Website launch</p>
            <h1 style={{ marginBottom: 8 }}>Choose a design worth keeping</h1>
            <p className="muted" style={{ maxWidth: 760 }}>
              Every design is an editable SiteSpec project—not a screenshot.
              Preview your approved logo, colours and business facts before
              creating a draft.
            </p>
          </div>
          <span className="badge-test">100 premium designs</span>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              "minmax(220px,2fr) repeat(3,minmax(140px,1fr))",
            gap: 12,
          }}
        >
          <label>
            <span className="small muted">Search</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search style, industry or goal"
            />
          </label>
          <label>
            <span className="small muted">Industry</span>
            <select
              value={industry}
              onChange={(event) => setIndustry(event.target.value)}
            >
              <option value="all">All industries</option>
              {(gallery.data?.industries ?? []).map((value: string) => (
                <option key={value} value={value}>
                  {label(value)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="small muted">Art direction</span>
            <select
              value={style}
              onChange={(event) => setStyle(event.target.value)}
            >
              <option value="all">All directions</option>
              {styles.map((value) => (
                <option key={value} value={value}>
                  {label(value)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="small muted">Collection</span>
            <select
              value={collection}
              onChange={(event) => setCollection(event.target.value)}
            >
              <option value="all">All designs</option>
              <option value="favorites">Saved favorites</option>
              <option value="recent">Recently viewed</option>
            </select>
          </label>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,260px),1fr))",
            gap: 12,
          }}
        >
          <label>
            <span className="small muted">Creation mode</span>
            <select
              value={creationMode}
              onChange={(event) => setCreationMode(event.target.value)}
            >
              <option value="quick-start">Quick Start</option>
              <option value="ai-guided">AI Guided</option>
              <option value="custom-creative">Custom Creative</option>
              <option value="expert-edit">Expert Edit</option>
            </select>
          </label>
          <label>
            <span className="small muted">Direction request (optional)</span>
            <input
              value={instruction}
              onChange={(event) => setInstruction(event.target.value)}
              disabled={
                creationMode === "quick-start" || creationMode === "expert-edit"
              }
              placeholder="Make the hero more luxurious, calmer or bolder"
            />
          </label>
        </div>
      </header>

      {error && <Notice kind="bad">{error}</Notice>}
      {saved && (
        <Notice kind="ok">
          {saved.template.designDirection} is now an editable draft. Your live
          website was not changed.{" "}
          <Link to={`/app/sites/${id}/website-studio`}>
            Open Website Studio
          </Link>
        </Notice>
      )}

      <Async state={gallery}>
        {() => (
          <>
            <div className="row between">
              <strong>
                {visible.length} design{visible.length === 1 ? "" : "s"}
              </strong>
              <span className="small muted">
                First-party · Responsive · BrandOS ready
              </span>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))",
                gap: 18,
              }}
            >
              {visible.map((template) => (
                <article
                  className="card stack"
                  key={template.templateId}
                  style={{ padding: 0, overflow: "hidden" }}
                >
                  <button
                    type="button"
                    aria-label={`Preview ${template.designDirection}`}
                    onClick={() => void openDemo(template)}
                    style={{
                      display: "grid",
                      gridTemplateRows: "2.2fr 1fr",
                      width: "100%",
                      minHeight: 210,
                      padding: 0,
                      border: 0,
                      cursor: "pointer",
                      background: template.swatches[0],
                      color: template.swatches[1],
                      textAlign: "left",
                    }}
                  >
                    <span
                      style={{
                        display: "flex",
                        alignItems: "end",
                        padding: "32px 26px",
                        fontFamily: "Georgia, serif",
                        fontSize: "clamp(1.8rem,3vw,2.8rem)",
                        lineHeight: 0.98,
                        borderBottom: `1px solid ${template.swatches[3]}`,
                      }}
                    >
                      {template.designDirection.replaceAll(" · ", "\n")}
                    </span>
                    <span
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(4,1fr)",
                      }}
                    >
                      {template.swatches.map((swatch: string) => (
                        <span key={swatch} style={{ background: swatch }} />
                      ))}
                    </span>
                  </button>
                  <div className="stack" style={{ padding: "4px 22px 22px" }}>
                    <div>
                      <p className="k-overline">{label(template.industry)}</p>
                      <h2 style={{ fontSize: "1.35rem", marginBottom: 7 }}>
                        {template.designDirection}
                      </h2>
                      <p className="muted small">{template.summary}</p>
                    </div>
                    <div className="row">
                      {template.tags.map((tag: string) => (
                        <span className="chip" key={tag}>
                          {tag}
                        </span>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="btn quiet sm"
                      aria-pressed={Boolean(
                        discoveryById.get(template.templateId)?.favorite,
                      )}
                      onClick={() => void toggleFavorite(template)}
                    >
                      {discoveryById.get(template.templateId)?.favorite
                        ? "★ Saved"
                        : "☆ Save favorite"}
                    </button>
                    <div className="row">
                      <button
                        type="button"
                        className="btn"
                        disabled={busy === template.templateId}
                        onClick={() => void previewWithBrand(template)}
                      >
                        {busy === template.templateId
                          ? "Preparing…"
                          : "Preview with my brand"}
                      </button>
                      <button
                        type="button"
                        className="btn ghost"
                        disabled={busy === template.templateId}
                        onClick={() => void apply(template)}
                      >
                        Use design
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </Async>

      {preview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${preview.title}`}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 100,
            background: "rgba(15,12,18,.82)",
            padding: "clamp(12px,3vw,36px)",
            display: "grid",
            gridTemplateRows: "auto 1fr",
            gap: 12,
          }}
        >
          <div className="row between" style={{ color: "white" }}>
            <strong>{preview.title}</strong>
            <button
              type="button"
              className="btn sm"
              onClick={() => setPreview(null)}
            >
              Close preview
            </button>
          </div>
          <iframe
            title={preview.title}
            src={preview.url}
            style={{
              width: "100%",
              height: "100%",
              border: 0,
              borderRadius: 10,
              background: "white",
            }}
          />
        </div>
      )}
    </div>
  );
}
