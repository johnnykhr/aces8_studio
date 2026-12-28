import { useState, Fragment } from "react";
import { Folder, ChevronRight, House } from "lucide-react";
import { ancestors, leaf, childrenOf, locationLabel } from "../lib/folders";

export function Trail({
  path,
  visit,
}: {
  path: string;
  visit: (p: string) => void;
}) {
  return (
    <nav className="driveTrail" aria-label="Folder location">
      {["", ...ancestors(path)].map((p) => (
        <Fragment key={p}>
          {p && <ChevronRight aria-hidden="true" />}
          <button
            type="button"
            title={leaf(p)}
            aria-current={p === path ? "page" : undefined}
            onClick={() => visit(p)}
          >
            {!p && <House />}
            <span>{leaf(p)}</span>
          </button>
        </Fragment>
      ))}
    </nav>
  );
}

export function Destination({
  initial,
  paths,
  disabled = false,
}: {
  initial: string;
  paths: string[];
  disabled?: boolean;
}) {
  const [path, set] = useState(initial);
  const options = childrenOf(paths, path);
  return (
    <fieldset className="driveDest" disabled={disabled}>
      <legend>Destination</legend>
      <input type="hidden" name="folder" value={path} />
      <Trail path={path} visit={set} />
      {options.length > 0 && (
        <div>
          {options.map((p) => (
            <button
              key={p}
              title={locationLabel(p)}
              type="button"
              onClick={() => set(p)}
            >
              <Folder />
              {leaf(p)}
            </button>
          ))}
        </div>
      )}
      {!path && <small>Choose a folder below My files.</small>}
    </fieldset>
  );
}
