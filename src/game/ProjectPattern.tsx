import { useState } from "react";
import type { Project } from "../../server/domain";

export function ProjectPattern({
  projects,
  busy,
  apply,
}: {
  projects: Project[];
  busy: boolean;
  apply: (list: Project[], visible: boolean) => void;
}) {
  const [pattern, setPattern] = useState("");
  let matches: Project[] = [];
  let invalid = false;
  try {
    if (pattern) {
      const re = new RegExp(pattern, "i");
      matches = projects.filter(
        (p) => !p.ignored && p.visibility !== "excluded" && re.test(p.name),
      );
    }
  } catch {
    invalid = true;
  }
  return (
    <section className="menu-note">
      <label>
        Project name regex{" "}
        <input
          type="text"
          maxLength={160}
          placeholder="^(archive|scratch)-"
          value={pattern}
          onChange={(e) => setPattern(e.target.value)}
        />
      </label>
      {invalid ? (
        <p role="alert">Invalid regular expression</p>
      ) : pattern ? (
        <>
          <p>
            {matches.length} matches · {matches.map((p) => p.name).join(", ")}
          </p>
          {[true, false].map((show) => (
            <button
              key={String(show)}
              disabled={
                busy ||
                !matches.some(
                  (p) => p.visibility !== (show ? "visible" : "hidden"),
                )
              }
              onClick={() => apply(matches, show)}
            >
              {show ? "Show matches" : "Hide matches"}
            </button>
          ))}
        </>
      ) : (
        <p>
          Preview names before applying. Excluded and ignored projects stay
          unchanged.
        </p>
      )}
    </section>
  );
}
