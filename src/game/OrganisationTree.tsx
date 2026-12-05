import { useId, useState } from "react";
import type { Project } from "../../server/domain";
import { isProjectVisible, type OfficeBranch } from "./organisation";

function canChangeVisibility(project: Project) {
  return project.visibility !== "excluded" && !project.ignored;
}

type TreeActions = {
  activeProjectId: string | null;
  privacy: boolean;
  busy: boolean;
  onEnter: (project: Project) => void;
  onVisibility: (projects: Project[], visible: boolean) => void;
};

export function OrganisationTree({
  offices,
  ...actions
}: TreeActions & { offices: OfficeBranch[] }) {
  if (!offices.length) {
    return (
      <p className="menu-empty">Local projects appear here when discovered.</p>
    );
  }

  return (
    <ul className="organisation-tree" aria-label="Local organisation">
      {offices.map((office) => (
        <OfficeBranchRow
          key={office.id === null ? "unassigned" : `office:${office.id}`}
          office={office}
          {...actions}
        />
      ))}
    </ul>
  );
}

function OfficeBranchRow({
  office,
  activeProjectId,
  privacy,
  busy,
  onEnter,
  onVisibility,
}: TreeActions & { office: OfficeBranch }) {
  const childrenId = useId();
  const [expanded, setExpanded] = useState(true);
  const manageable = office.projects.filter(canChangeVisibility);
  const shown = manageable.filter(isProjectVisible).length;
  const checked = shown > 0 && shown === manageable.length;
  const mixed = shown > 0 && !checked;

  return (
    <li>
      <div className="office-tree-branch">
        {office.projects.length ? (
          <button
            className="office-tree-disclosure"
            aria-controls={childrenId}
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            <span className="office-tree-chevron" aria-hidden="true" />
            {office.name}
          </button>
        ) : (
          <b className="office-tree-office-name">{office.name}</b>
        )}
        {office.projects.length > 0 && (
          <label className="office-tree-visibility">
            <input
              type="checkbox"
              aria-label={`Show all projects in ${office.name}`}
              checked={checked}
              ref={(input) => {
                if (input) input.indeterminate = mixed;
              }}
              disabled={!manageable.length}
              aria-disabled={busy}
              onChange={(event) =>
                !busy && onVisibility(manageable, event.target.checked)
              }
            />
            Show all
          </label>
        )}
      </div>
      {office.projects.length > 0 && (
        <ul className="office-tree-projects" id={childrenId} hidden={!expanded}>
          {office.projects.map((project) => {
            const name = privacy ? "Private project" : project.name;
            const visible = isProjectVisible(project);
            return (
              <li className="office-tree-project" key={project.id}>
                <b>{name}</b>
                <label className="office-tree-visibility">
                  <input
                    type="checkbox"
                    aria-label={`Show ${name}`}
                    checked={visible}
                    disabled={!canChangeVisibility(project)}
                    aria-disabled={busy}
                    onChange={(event) =>
                      !busy && onVisibility([project], event.target.checked)
                    }
                  />
                  {project.visibility === "excluded"
                    ? "Excluded"
                    : project.ignored
                      ? "Ignored"
                      : "Show"}
                </label>
                {project.groupId && (
                  <button
                    aria-label={`Enter ${name}`}
                    aria-current={
                      visible && activeProjectId === project.id
                        ? "location"
                        : undefined
                    }
                    disabled={busy || !canChangeVisibility(project)}
                    onClick={() => onEnter(project)}
                  >
                    {visible ? "Enter →" : "Show & enter →"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}
