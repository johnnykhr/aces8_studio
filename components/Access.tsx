import { useDialog } from "./StudioDialogs";
import { useState } from "react";
import { api } from "../lib/client";
import { Data, User } from "../lib/model";
export { Files } from "./Gallery";
import { Users, LockKeyhole } from "lucide-react";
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
  const showDialog = useDialog();
  const [code, set] = useState("");
  const admin = data.user.role === "admin";
  const [saving, busy] = useState(false);
  function manage(u: User, role?: User["role"]) {
    showDialog({
      kind: role ? "notice" : "remove",
      title: role ? "Change member role?" : "Delete team member?",
      message: role
        ? `Change ${u.name} (${u.email}) from ${u.role} to ${role}? ${role === "admin" ? "This grants full access to team management and automation settings." : role === "viewer" ? "They will have read-only access and stop receiving notifications." : "They can edit, approve and schedule content."}`
        : `Permanently delete ${u.name} (${u.email}) and revoke all access? Posts and files will stay in Studio. Their tasks will become unassigned. This cannot be undone.`,
      action: role ? "Change role" : "Delete member",
      accept: async () => {
        busy(true);
        try {
          await api(role ? "member-role" : "delete-member", {
            id: u.id,
            previous: u.role,
            role,
          });
          set("");
          await reload();
        } catch (e) {
          report(String(e));
        } finally {
          busy(false);
        }
      },
    });
  }
  function disable(u: User) {
    showDialog({
      kind: "disable",
      title: "Disable team access?",
      message: `${u.name} (${u.email}) will lose access to this workspace.`,
      action: "Disable access",
      accept: async () => {
        try {
          await api("disable", { email: u.email });
          reload();
        } catch (e) {
          report(String(e));
        }
      },
    });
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
            {admin && u.id !== "owner" && u.id !== data.user.id ? (
              <>
                {u.active ? (
                  <>
                    <select
                      style={{ width: "auto" }}
                      aria-label={`Role for ${u.email}`}
                      disabled={saving}
                      value={u.role}
                      onChange={(e) =>
                        manage(u, e.target.value as User["role"])
                      }
                    >
                      <option value="viewer">Viewer</option>
                      <option value="manager">Manager</option>
                      <option value="admin">Admin</option>
                    </select>
                    <button disabled={saving} onClick={() => disable(u)}>
                      Disable
                    </button>
                  </>
                ) : (
                  <span className="pill">Disabled</span>
                )}
                <button
                  disabled={saving}
                  style={{ color: "#b42318" }}
                  onClick={() => manage(u)}
                >
                  Delete
                </button>
              </>
            ) : (
              <span className="pill">
                {!u.active ? "Disabled" : u.id === "owner" ? "Owner" : u.role}
              </span>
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
            Admins have full owner access, including team management and
            automation settings. Managers can edit, approve and schedule
            content. Both can enable notifications. Viewers can read and
            download. Disable a member before reissuing access.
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
              <option value="admin">Admin</option>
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
