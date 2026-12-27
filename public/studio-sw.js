// Push only. Never cache workspace data or authenticated requests.
self.addEventListener("push", (event) => {
  const { target, count } = event.data.json();
  const test = target === "test";
  event.waitUntil(
    self.registration.showNotification(
      test ? "ACES8 Studio · Test" : "Ready for approval",
      {
        body: test
          ? "Notifications are working on this device."
          : count === 1
            ? "One post is ready. Review it and choose a posting time."
            : count + " posts are ready to review and schedule.",
        icon: "/studio-192.png",
        tag: "studio-" + target,
        data: { target },
      },
    ),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target =
    event.notification.data?.target === "content" ? "content" : "inbox";
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const client = windows.find((c) => new URL(c.url).pathname === "/");
      if (client) {
        await client.focus();
        client.postMessage({ type: "studio-review", target });
      } else await self.clients.openWindow("/#" + target);
    })(),
  );
});
