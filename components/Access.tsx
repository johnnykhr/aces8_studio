import { useState } from "react";
import { api } from "../lib/client";
import { Data, User } from "../lib/model";
import { put } from "@vercel/blob/client";
import { Folder, Download, Users, LockKeyhole } from "lucide-react";
export function Login({
  reload,
  error,
}: {
  reload: () => void;
  error: string;
}) {
  const [mode, set] = useState("login"),
    [msg, say] = useState(""),
    [busy, wait] = useState(false);
  return (
    <div className="login">
      <section>
        <img src="/aces8-studio-hrz-icon.webp" width="210" alt="ACES8 Studio" />
        <form
          className="box"
          key={mode}
          onSubmit={async (e) => {
            e.preventDefault();
            wait(true);
            try {
              await api(
                mode,
                Object.fromEntries(new FormData(e.currentTarget)),
              );
              reload();
            } catch (err) {
              say((err as Error).message);
            } finally {
              wait(false);
            }
          }}
        >
          <LockKeyhole size={25} />
          <h1>
            {mode === "setup"
              ? "Set up owner"
              : mode === "activate"
                ? "Join your team"
                : "Sign in"}
          </h1>
          <p>ACES8 management workspace</p>
          {mode === "setup" && (
            <label>
              Name
              <input name="name" required />
            </label>
          )}
          <label>
            Work email
            <input name="email" type="email" autoComplete="username" required />
          </label>
          {mode !== "login" && (
            <label>
              {mode === "setup" ? "Owner setup key" : "Invitation code"}
              <input name="code" type="password" autoComplete="off" required />
            </label>
          )}
          <label>
            {mode === "login"
              ? "Password"
              : "Choose a password · 12+ characters"}
            <input
              name="password"
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
              minLength={12}
              type="password"
              required
            />
          </label>
          {(msg || error) && <p role="alert">{msg || error}</p>}
          <button disabled={busy} className="primary">
            {busy
              ? "Please wait…"
              : mode === "login"
                ? "Sign in"
                : "Create account"}
          </button>
          <div className="row between">
            {Object.entries({
              login: "Sign in",
              activate: "Use invitation",
              setup: "Owner setup",
            })
              .filter(([id]) => id !== mode)
              .map(([id, name]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    set(id);
                    say("");
                  }}
                >
                  {name}
                </button>
              ))}
          </div>
        </form>
      </section>
    </div>
  );
}
type Props = { data: Data; reload: () => void; report: (m: string) => void };
export function Team({ data, reload, report }: Props) {
  const [code, set] = useState("");
  const admin = data.user.role === "admin";
  async function disable(u: User) {
    if (confirm("Disable access for " + u.name + "?"))
      try {
        await api("disable", { email: u.email });
        reload();
      } catch (e) {
        report(String(e));
      }
  }
  return (
    <>
      <section className="box">
        <h2>
          <Users /> Management team
        </h2>
        {data.team.map((u) => (
          <div className="item" key={u.id}>
            <b>{u.name}</b>
            <span className="grow">{u.email}</span>
            <span className="pill">{!u.active ? "Disabled" : u.role}</span>
            {admin && u.active && u.role !== "admin" && (
              <button onClick={() => disable(u)}>Disable</button>
            )}
          </div>
        ))}
      </section>
      {admin && (
        <form
          className="box"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            set("");
            try {
              const r = await api(
                "invite",
                Object.fromEntries(new FormData(form)),
              );
              set(r.code);
              form.reset();
              reload();
            } catch (err) {
              report(String(err));
            }
          }}
        >
          <h2>Invite a member</h2>
          <p>
            Managers can edit shared content and upload files. Viewers can read
            and download. Disable a member before reissuing access.
          </p>
          <div className="pair">
            <label>
              Name
              <input required name="name" />
            </label>
            <label>
              Email
              <input required type="email" name="email" />
            </label>
          </div>
          <label>
            Role
            <select name="role">
              <option value="viewer">Viewer</option>
              <option value="manager">Manager</option>
            </select>
          </label>
          <button className="primary">Create invitation</button>
          {code && (
            <div>
              <p>
                Share this one-time code privately. It expires in 24 hours. The
                member selects Use invitation on the sign-in page.
              </p>
              <input readOnly value={code} onFocus={(e) => e.target.select()} />
              <button onClick={() => set("")} type="button">
                Hide code
              </button>
            </div>
          )}
        </form>
      )}
    </>
  );
}
export function Files({ data, reload, report }: Props) {
  const [current, select] = useState(""),
    [progress, set] = useState<number | null>(null);
  const folders = [...new Set(data.files.map((f) => f.folder))].sort();
  const edit = data.user.role !== "viewer";
  return (
    <>
      <section className="box">
        <h2>
          <Folder /> Shared files
        </h2>
        <p>
          {data.storage
            ? "Private files · Up to 512 MB each"
            : "Private storage is not connected. Add a private Blob store to this Vercel environment."}
        </p>
        {edit && data.storage && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget,
                values = new FormData(form),
                file = values.get("file") as File;
              try {
                if (file.size > 512 * 1024 * 1024)
                  throw Error("File too large");
                set(0);
                const { id, pathname, clientToken } = await api("upload", {
                  name: file.name,
                  folder: values.get("folder"),
                  ext: file.name.split(".").pop()?.toLowerCase(),
                });
                await put(pathname, file, {
                  token: clientToken,
                  access: "private",
                  multipart: file.size > 5 * 1024 * 1024,
                  onUploadProgress: (p) => set(Math.round(p.percentage)),
                });
                await api("complete", { id });
                form.reset();
                select("");
                reload();
              } catch (err) {
                report(String(err));
              } finally {
                set(null);
              }
            }}
          >
            <div className="pair">
              <label>
                Folder path
                <input
                  name="folder"
                  list="folders"
                  defaultValue="Marketing/Reels"
                  required
                />
              </label>
              <label>
                File
                <input
                  type="file"
                  name="file"
                  accept=".mp4,.webm,.mov,.mp3,.jpg,.jpeg,.png,.webp,.pdf"
                  required
                />
              </label>
            </div>
            <button disabled={progress !== null} className="primary">
              {progress === null ? "Upload file" : progress + "%"}
            </button>
          </form>
        )}
      </section>
      <datalist id="folders">
        {folders.map((f) => (
          <option key={f}>{f}</option>
        ))}
      </datalist>
      <div className="box">
        <select
          aria-label="Filter folders"
          value={current}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">All folders</option>
          {folders.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
        {!data.files.length && (
          <p>
            Uploaded files will appear here. Use a slash to create subfolders.
          </p>
        )}
        {data.files
          .filter((f) => !current || f.folder === current)
          .map((f) => (
            <div key={f.id} className="item">
              <div className="grow">
                <b>{f.name}</b>
                <p>
                  {f.folder} · {(f.bytes / 1048576).toFixed(2)} MB
                </p>
              </div>
              <a href={"/api/download/" + f.id}>
                <Download /> Download
              </a>
              {edit && (
                <details>
                  <summary>Move or rename</summary>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      try {
                        await api("move", {
                          ...Object.fromEntries(new FormData(e.currentTarget)),
                          id: f.id,
                        });
                        select("");
                        reload();
                      } catch (err) {
                        report(String(err));
                      }
                    }}
                  >
                    <label>
                      File name
                      <input name="name" required defaultValue={f.name} />
                    </label>
                    <label>
                      Folder path
                      <input
                        list="folders"
                        name="folder"
                        required
                        defaultValue={f.folder}
                      />
                    </label>
                    <button>Save</button>
                  </form>
                </details>
              )}
            </div>
          ))}
      </div>
    </>
  );
}
