export async function api(path: string, body?: unknown) {
  const response = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const value = await response
    .json()
    .catch(() => ({ error: "The server did not respond." }));
  if (!response.ok) throw Error(value.error || "Request failed");
  return value;
}
