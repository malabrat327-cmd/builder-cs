import "dotenv/config";
import express from "express";
import { store } from "./store.js";
import { startBot } from "./bot.js";

const app = express();
app.use(express.json());

const port = Number(process.env.PORT || 3000);

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// API: получить данные мини-приложения
app.get("/api/apps/:slug", (req, res) => {
  const appRecord = store.getApp(req.params.slug);
  if (!appRecord) {
    return res.status(404).json({ error: "Приложение не найдено" });
  }
  return res.json(appRecord);
});

// API: интерактивное действие внутри мини-приложения
app.post("/api/apps/:slug/interact", (req, res) => {
  const itemId = typeof req.body?.itemId === "string" ? req.body.itemId : undefined;
  const updated = store.interactWithApp(req.params.slug, itemId);
  if (!updated) {
    return res.status(404).json({ error: "Приложение не найдено" });
  }
  return res.json(updated);
});

// Страница мини-приложения по slug
app.get("/app/:slug", (req, res) => {
  const slug = escapeHtml(req.params.slug);

  res.type("html").send(`<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Mini App — ${slug}</title>
  <script src="https://telegram.org/js/telegram-web-app.js"></script>
  <style>
    body {
      margin: 0;
      padding: 16px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--tg-theme-bg-color, #121212);
      color: var(--tg-theme-text-color, #ffffff);
    }
    .card {
      background: var(--tg-theme-secondary-bg-color, #1e1e1e);
      border-radius: 12px;
      padding: 16px;
      margin-bottom: 12px;
    }
    button {
      background: var(--tg-theme-button-color, #2ea6ff);
      color: var(--tg-theme-button-text-color, #ffffff);
      border: none;
      border-radius: 10px;
      padding: 10px 14px;
      font-size: 15px;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <div id="root">Загрузка...</div>
  <script>
    const tg = window.Telegram && window.Telegram.WebApp;
    if (tg) {
      tg.ready();
      tg.expand();
    }

    const slug = ${JSON.stringify(req.params.slug)};

    function esc(v) {
      return String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    async function triggerAction(itemId) {
      const res = await fetch("/api/apps/" + encodeURIComponent(slug) + "/interact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId })
      });
      if (res.ok) {
        const data = await res.json();
        render(data);
      }
    }

    function render(data) {
      const items = Array.isArray(data.items) ? data.items : [];
      const itemsHtml = items.length
        ? items.map((item) => \`
            <div class="card">
              <div><strong>\${esc(item.title || item.name || item.id)}</strong></div>
              \${item.subtitle ? \`<div style="opacity:0.8;margin-top:4px;">\${esc(item.subtitle)}</div>\` : ""}
              <div style="margin-top:8px;">
                <button onclick="triggerAction('\${esc(item.id)}')">Действие</button>
              </div>
            </div>
          \`).join("")
        : \`<div class="card"><button onclick="triggerAction()">Выполнить действие</button></div>\`;

      document.getElementById("root").innerHTML = \`
        <div class="card">
          <h2 style="margin:0 0 8px;font-size:20px;">\${esc(data.title || slug)}</h2>
          \${data.description ? \`<p style="margin:0;opacity:0.85;">\${esc(data.description)}</p>\` : ""}
        </div>
        <div>\${itemsHtml}</div>
      \`;
    }

    async function load() {
      const res = await fetch("/api/apps/" + encodeURIComponent(slug));
      if (!res.ok) {
        document.getElementById("root").innerHTML =
          '<div class="card">Приложение не найдено.</div>';
        return;
      }
      const data = await res.json();
      render(data);
    }

    load();
  </script>
</body>
</html>`);
});

app.listen(port, "0.0.0.0", () => {
  console.log(`Server listening on 0.0.0.0:${port}`);
});

Promise.resolve()
  .then(() => startBot())
  .catch((err) => {
    console.error("Bot startup error:", err);
  });
