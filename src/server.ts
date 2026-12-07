import "dotenv/config";
import express from "express";
import { store } from "./store.js";
import { startBot } from "./bot.js";

const app = express();
app.use(express.json());

const port = Number(process.env.PORT || 3000);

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

// Страница самого Telegram Mini App
app.get("/app/:slug", (req, res) => {
  const slug = req.params.slug;
  res.type("html").send(`<!doctype html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Mini App — ${slug}</title>
  <script src="https://telegram.org/js/telegram-web-app.js"></script>
  <style>
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    body { margin: 0; padding: 16px; background: var(--bg, #f5f7fa); color: var(--text, #111827); }
    .container { max-width: 520px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
    .card { background: var(--card, #ffffff); border-radius: 16px; padding: 16px; box-shadow: 0 4px 16px rgba(0,0,0,0.06); }
    .badge { display: inline-block; font-size: 12px; padding: 3px 8px; border-radius: 999px; background: rgba(36,129,204,0.12); color: var(--primary, #2481cc); font-weight: 600; }
    .btn { border: none; border-radius: 12px; padding: 11px 16px; font-size: 14px; font-weight: 600; cursor: pointer; background: var(--primary, #2481cc); color: #fff; }
    .btn:active { transform: scale(0.98); }
    .item { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 0; border-top: 1px solid rgba(128,128,128,0.15); }
    .item:first-child { border-top: none; padding-top: 0; }
    .muted { opacity: 0.72; font-size: 13px; margin: 4px 0 0; }
    .stats { display: flex; justify-content: space-between; align-items: center; font-weight: 700; font-size: 16px; }
  </style>
</head>
<body>
  <div class="container" id="root">Загрузка мини-приложения...</div>
  <script>
    const tg = window.Telegram?.WebApp;
    if (tg) {
      tg.ready();
      tg.expand();
    }

    const slug = ${JSON.stringify(slug)};

    function applyTheme(theme) {
      document.documentElement.style.setProperty("--bg", theme.bgColor);
      document.documentElement.style.setProperty("--card", theme.cardColor);
      document.documentElement.style.setProperty("--text", theme.textColor);
      document.documentElement.style.setProperty("--primary", theme.primaryColor);
    }

    async function interact(itemId) {
      const res = await fetch("/api/apps/" + encodeURIComponent(slug) + "/interact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId }),
      });
      if (res.ok) {
        const data = await res.json();
        render(data);
        tg?.HapticFeedback?.impactOccurred("light");
      }
    }

    function render(data) {
      const { spec, counter, selectedIds } = data;
      applyTheme(spec.theme);
      document.title = spec.title;

      const itemsHtml = spec.items.map((item) => {
        const chosen = selectedIds.includes(item.id);
        return \`
          <div class="item">
            <div>
              <div><strong>\${item.title}</strong> \${item.badge ? '<span class="badge">' + item.badge + '</span>' : ''}</div>
              <p class="muted">\${item.subtitle || ""} (+\${item.pointsDelta} баллов)</p>
            </div>
            <button class="btn" onclick="interact('\${item.id}')">\${chosen ? "Выбрано ✓" : item.actionLabel}</button>
          </div>
        \`;
      }).join("");

      const featuresHtml = spec.features.map((f) => "<li>" + f + "</li>").join("");

      document.getElementById("root").innerHTML = \`
        <div class="card">
          <span class="badge">Mini App • \${spec.slug}</span>
          <h1 style="margin: 10px 0 6px; font-size: 22px;">\${spec.hero.heading}</h1>
          <p class="muted">\${spec.hero.subheading}</p>
          <div style="margin-top: 14px;">
            <button class="btn" onclick="interact()">\${spec.hero.ctaText}</button>
          </div>
        </div>

        <div class="card stats">
          <span>Прогресс / Счётчик</span>
          <span>\${counter}</span>
        </div>

        <div class="card">
          <h2 style="margin: 0 0 12px; font-size: 16px;">Действия и разделы</h2>
          \${itemsHtml}
        </div>

        <div class="card">
          <h2 style="margin: 0 0 8px; font-size: 16px;">Возможности</h2>
          <ul style="margin: 0; padding-left: 18px;" class="muted">\${featuresHtml}</ul>
        </div>
      \`;
    }

    async function load() {
      const res = await fetch("/api/apps/" + encodeURIComponent(slug));
      if (!res.ok) {
        document.getElementById("root").innerHTML = '<div class="card">Мини-приложение не найдено. Создайте его через бота.</div>';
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

app.listen(port, () => {
  console.log(\`Server listening on http://localhost:\${port}\`);
});

startBot();
