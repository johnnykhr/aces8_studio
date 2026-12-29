import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { NextRequest } from "next/server";
import { Pool } from "pg";
import { secret } from "../lib/auth";
import { POST, GET } from "../app/api/[...path]/route";
test("owner setup, invitations, permissions, conflicting edits and revocation", async () => {
  const pg = new PGlite();
  const origin = "https://studio.test";
  process.env.DATABASE_URL = "postgres://localhost/test";
  process.env.STUDIO_SETUP_KEY = secret();
  Pool.prototype.query = ((s: string, args: any[]) => pg.query(s, args)) as any;
  const call = async (path: string, body?: object, cookie = "") => {
    const req = new NextRequest(origin + "/api/" + path, {
      method: body ? "POST" : "GET",
      headers: { origin, "content-type": "application/json", cookie },
      body: body ? JSON.stringify(body) : undefined,
    });
    const r = await (body ? POST : GET)(req);
    return {
      status: r.status,
      body: await r.json(),
      cookie: r.headers.get("set-cookie")?.split(";")[0] || "",
    };
  };
  const user = {
    name: "Owner",
    email: "owner@example.test",
    password: secret(),
  };
  assert.equal((await call("workspace")).status, 401);
  assert.equal((await call("setup", user)).status, 403);
  const owner = await call("setup", {
    ...user,
    code: process.env.STUDIO_SETUP_KEY,
  });
  assert.equal(owner.status, 200);
  assert.equal(
    (await call("setup", { ...user, code: process.env.STUDIO_SETUP_KEY }))
      .status,
    401,
  );
  const sign = await call("login", user);
  assert.ok(sign.cookie);
  assert.equal((await call("profile", { name: "Test" })).status, 401);
  for (const name of ["   ", "a".repeat(61), "a\nb"]) {
    assert.equal((await call("profile", { name }, owner.cookie)).status, 400);
  }
  assert.equal(
    (await call("profile", { name: "  Johnny  " }, owner.cookie)).status,
    200,
  );
  const again = await call("login", user);
  const after = (await call("workspace", undefined, again.cookie)).body;
  assert.equal(after.user.name, "Johnny");
  assert.equal(after.user.email, user.email);
  assert.equal(after.team[0].name, "Johnny");
  assert.match(after.log[0], /Changed username to Johnny/);
  const admin = { name: "Admin", email: "admin@example.test", role: "admin" };
  const invite = await call("invite", admin, owner.cookie);
  const session = await call("activate", {
    email: admin.email,
    password: secret(),
    code: invite.body.code,
  });
  assert.ok(session.cookie);
  assert.equal(
    (
      await call(
        "invite",
        { ...admin, email: "another@example.test" },
        session.cookie,
      )
    ).status,
    200,
  );
  for (const email of [user.email, admin.email])
    assert.equal(
      (await call("disable", { email }, session.cookie)).status,
      403,
    );
  assert.equal((await call("disable", admin, owner.cookie)).status, 200);
  assert.equal(
    (await call("workspace", undefined, session.cookie)).status,
    401,
  );
  const change = {
    version: 0,
    message: "Task created",
    posts: [],
    tasks: [{ title: "Record reel" }],
  };
  for (const role of ["viewer", "manager"]) {
    const member = { name: role, email: role + "@example.test", role };
    const invitation = await call("invite", member, owner.cookie);
    const credentials = {
      email: member.email,
      password: secret(),
      code: invitation.body.code,
    };
    const login = await call("activate", credentials);
    assert.ok(login.cookie);
    assert.equal(
      (await call("profile", { id: "owner", name: "Other" }, login.cookie))
        .status,
      400,
    );
    assert.equal(
      (await call("profile", { name: "新名字" }, login.cookie)).status,
      200,
    );
    const team = (await call("workspace", undefined, owner.cookie)).body.team;
    assert.equal(
      team.find((u: any) => u.email === member.email).name,
      "新名字",
    );
    assert.equal(team.find((u: any) => u.id === "owner").name, "Johnny");
    assert.equal((await call("activate", credentials)).status, 401);
    assert.equal((await call("invite", member, login.cookie)).status, 403);
    assert.equal(
      (await call("workspace", change, login.cookie)).status,
      role === "viewer" ? 403 : 200,
    );
    if (role === "viewer")
      assert.equal((await call("upload", {}, login.cookie)).status, 403);
    await call("disable", member, owner.cookie);
    assert.equal(
      (await call("workspace", undefined, login.cookie)).status,
      401,
    );
  }
  assert.equal((await call("workspace", change, owner.cookie)).status, 409);
  assert.equal(
    (await call("workspace", undefined, owner.cookie)).body.tasks[0].title,
    "Record reel",
  );
  await call("logout", {}, owner.cookie);
  assert.equal((await call("workspace", undefined, owner.cookie)).status, 401);
  await pg.close();
});
