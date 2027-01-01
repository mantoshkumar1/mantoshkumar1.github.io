/* Privacy-bounded page actions. This is best-effort forwarding, not a receipt. */
(() => {
  const MAX_PENDING = 4;
  const PENDING_TTL_MS = 2000;
  const pending = [];

  function forward(name, props) {
    try {
      window.plausible(name, { props });
    } catch {
      // No retry or durable queue: a callback failure is not evidence of delivery.
    }
  }

  function publish(name, props) {
    if (typeof window.plausible === "function") {
      forward(name, props);
      return;
    }
    if (pending.length >= MAX_PENDING) return;

    const record = { name, props, timer: null };
    record.timer = window.setTimeout(() => {
      const index = pending.indexOf(record);
      if (index !== -1) pending.splice(index, 1);
    }, PENDING_TTL_MS);
    pending.push(record);
  }

  function flush() {
    if (typeof window.plausible !== "function") return;
    const batch = pending.splice(0, pending.length);
    for (const record of batch) {
      window.clearTimeout(record.timer);
      forward(record.name, record.props);
    }
  }

  function resumeAction(action) {
    if (arguments.length !== 1 || !["view", "download"].includes(action)) return;
    publish("resume_action", { action, format: "pdf", page_group: "resume" });
  }

  function contactAction(action, result) {
    if (action === "email_open" && arguments.length === 1) {
      publish("contact_action", { action, page_group: "contact" });
      return;
    }
    if (action === "copy_email" && arguments.length === 2 && ["success", "failed"].includes(result)) {
      publish("contact_action", { action, page_group: "contact", result });
    }
  }

  window.addEventListener("plausible-ready", flush);
  window.SiteConversionAnalytics = Object.freeze({ resumeAction, contactAction });
})();
