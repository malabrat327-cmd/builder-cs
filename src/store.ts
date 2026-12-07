import "dotenv/config";
import express from "express";
import { store } from "./store.js";
import * as generatorModule from "./generator.js";
import { MiniAppSpecSchema } from "./types.js";
import { startBot } from "./bot.js";

const app = express();
app.use(express.json());

const port = Number(process.env.PORT || 3000);

type BuilderKind = "game" | "site" | "shop";

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeKind(raw: unknown): BuilderKind {
  if (raw === "game" || raw === "site" || raw === "shop") return raw;
  return "game";
}

function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  const suffix = Math.random().toString(36).slice(2, 7);
  return `${base || "app"}-${suffix}`;
}

function buildSpec(kind: BuilderKind, slug: string, titleInput: string, promptInput: string) {
  const cleanPrompt = promptInput.trim();
  const defaultTitles: Record<BuilderKind, string> = {
    game: "Мини-игра",
    site: "Сайт-визитка",
    shop: "Мини-магазин",
  };

  const title =
    titleInput.trim() || (cleanPrompt ? cleanPrompt.slice(0, 36) : defaultTitles[kind]);
  const description =
    cleanPrompt ||
    (kind === "game"
      ? "Интерактивная мини-игра с очками и действиями."
      : kind === "site"
        ? "Лендинг с разделами и быстрыми действиями."
        : "Каталог товаров с выбором позиций.");

  const items =
    kind === "game"
      ? [
          {
            id: "tap-1",
            title: "Сделать ход / клик",
            subtitle: "+10 очков",
            pointsDelta: 10,
            actionLabel: "Играть",
          },
          {
            id: "boost-1",
            title: "Ускорение",
            subtitle: "+25 очков",
            pointsDelta: 25,
            actionLabel: "Активировать",
          },
        ]
      : kind === "site"
        ? [
            {
              id: "sec-1",
              title: "Главный раздел",
              subtitle: description,
              pointsDelta: 1,
              actionLabel: "Перейти",
            },
            {
              id: "sec-2",
              title: "Быстрый отклик",
              subtitle: "Отметить действие",
              pointsDelta: 1,
              actionLabel: "Нажать",
            },
          ]
        : [
            {
              id: "item-1",
              title: "Позиция #1",
              subtitle: "Выбрать товар",
              pointsDelta: 1,
              actionLabel: "Выбрать",
            },
            {
              id: "item-2",
              title: "Позиция #2",
              subtitle: "Специальное предложение",
              pointsDelta: 1,
              actionLabel: "Добавить",
            },
          ];

  const candidate = {
    slug,
    kind,
    type: kind,
    title,
    description,
    items,
  };

  const parsed = MiniAppSpecSchema.safeParse(candidate);
  if (parsed.success) {
    return parsed.data;
  }
  return candidate;
}

function serializeApp(record: unknown) {
  const r = (record || {}) as Record<string, unknown>;
  const spec = ((r.spec as Record<string, unknown>) || {}) as Record<string, unknown>;
  const slug = String(r.slug || spec.slug || "");
  const kind = normalizeKind(spec.kind || spec.type || r.kind || r.type);
  const title = String(spec.title || r.title || slug || "Приложение");
  const description = String(spec.description || r.description || "");
  const counter = typeof r.counter === "number" ? r.counter : 0;
  const items = Array.isArray(spec.items) ? spec.items : Array.isArray(r.items) ? r.items : [];

  return {
    slug,
    kind,
    title,
    description,
    counter,
    items,
    updatedAt: r.updatedAt || r.updated_at || "",
  };
}

function listAppsSafe() {
  const s = store as unknown as Record<string, unknown>;
  if (typeof s.listApps === "function") {
    const list = (s.listApps as (limit?: number) => unknown[])(50);
    return Array.isArray(list) ? list.map(serializeApp) : [];
  }
  if (typeof s.getAllApps === "function") {
    const list = (s.getAllApps as () => unknown[])();
    return Array.isArray(list) ? list.map(serializeApp) : [];
  }
  return [];
}

async function createAppSafe(params: {
  kind: BuilderKind;
  title: string;
  prompt: string;
  telegramId: number;
}) {
  const gen = generatorModule as unknown as Record<string, unknown>;
  const s = store as unknown as Record<string, unknown>;
  const slug = slugify(params.title || params.prompt || params.kind);
  const baseSpec = buildSpec(params.kind, slug, params.title, params.prompt);

  let generated: Record<string, unknown> = {};
  if (typeof gen.generateAppSpec === "function") {
    generated =
      ((await (gen.generateAppSpec as (p: unknown) => unknown)({
        ...params,
        slug,
        kind: params.kind,
        type: params.kind,
      })) || {}) as Record<string, unknown>;
  } else if (typeof gen.generateApp === "function") {
    generated =
      ((await (gen.generateApp as (p: unknown) => unknown)({
        ...params,
        slug,
        kind: params.kind,
        type: params.kind,
      })) || {}) as Record<string, unknown>;
  }

  const mergedCandidate = {
    ...baseSpec,
    ...generated,
    slug,
    kind: params.kind,
    type: params.kind,
    title:
      typeof generated.title === "string" && generated.title.trim()
        ? generated.title.trim()
        : baseSpec.title,
    description:
      typeof generated.description === "string" && generated.description.trim()
        ? generated.description.trim()
        : baseSpec.description,
    items:
      Array.isArray(generated.items) && generated.items.length > 0
        ? generated.items
        : baseSpec.items,
  };

  const parsed = MiniAppSpecSchema.safeParse(mergedCandidate);
  const finalSpec = parsed.success ? parsed.data : mergedCandidate;
  const promptText =
    params.prompt.trim() || `${params.kind}: ${finalSpec.title}`;

  if (typeof s.createOrUpdateApp === "function") {
    const saved = (s.createOrUpdateApp as (
      telegramId: number,
      prompt: string,
      spec: unknown,
      existingSlug?: string
    ) => unknown)(params.telegramId, promptText, finalSpec, slug);
    return serializeApp(saved);
  }

  return serializeApp({
    slug,
    spec: finalSpec,
    counter: 0,
    updatedAt: new Date().toISOString(),
  });
}

// Главный экран конструктора (открывается из бота по корню /)
app.get("/", (_req, res) => {
  res.type("html").send(`<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Конструктор приложений</title>
  <script src="https://telegram.org/js/telegram-web-app.js"></script>
  <style>
    :root {
      --bg: var(--tg-theme-bg-color, #0f1117);
      --card: var(--tg-theme-secondary-bg-color, #181c26);
      --text: var(--tg-theme-text-color, #f3f4f6);
      --muted: var(--tg-theme-hint-color, #9ca3af);
      --accent: var(--tg-theme-button-color, #3b82f6);
      --accent-text: var(--tg-theme-button-text-color, #ffffff);
      --border: rgba(255, 255, 255, 0.08);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
    }
    .wrap { max-width: 640px; margin: 0 auto; }
    h1 { margin: 0 0 6px; font-size: 22px; }
    .sub { margin: 0 0 16px; color: var(--muted); font-size: 14px; }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 14px;
      margin-bottom: 14px;
    }
    .types {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      margin-bottom: 12px;
    }
    .type-btn {
      padding: 10px 8px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: transparent;
      color: var(--text);
      font-weight: 600;
      font-size: 14px;
      cursor: pointer;
    }
    .type-btn.active {
      background: var(--accent);
      color: var(--accent-text);
      border-color: var(--accent);
    }
    label { display: block; font-size: 13px; color: var(--muted); margin-bottom: 6px; }
    input, textarea {
      width: 100%;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: rgba(0, 0, 0, 0.25);
      color: var(--text);
      padding: 10px 12px;
      font-size: 14px;
      font-family: inherit;
      margin-bottom: 12px;
    }
    textarea { min-height: 76px; resize: vertical; }
    .primary-btn {
      width: 100%;
      padding: 12px 16px;
      border: none;
      border-radius: 12px;
      background: var(--accent);
      color: var(--accent-text);
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
    }
    .primary-btn:disabled { opacity: 0.6; cursor: not-allowed; }
    .app-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      padding: 10px 0;
      border-bottom: 1px solid var(--border);
    }
    .app-item:last-child { border-bottom: none; }
    .badge {
      display: inline-block;
      font-size: 11px;
      padding: 2px 8px;
      border-radius: 999px;
      background: rgba(59, 130, 246, 0.18);
      color: #93c5fd;
      margin-left: 6px;
    }
    .open-link {
      display: inline-block;
      padding: 8px 12px;
      border-radius: 9px;
      background: var(--accent);
      color: var(--accent-text);
      text-decoration: none;
      font-size: 13px;
      font-weight: 600;
      white-space: nowrap;
    }
    .status { font-size: 13px; color: var(--muted); margin-top: 10px; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>Конструктор приложений</h1>
    <p class="sub">Выберите формат — игру, сайт или магазин — опишите задачу и откройте готовое приложение.</p>

    <div class="card">
      <div class="types" id="typeSelector">
        <button type="button" class="type-btn active" data-kind="game">Игра</button>
        <button type="button" class="type-btn" data-kind="site">Сайт</button>
        <button type="button" class="type-btn" data-kind="shop">Магазин</button>
      </div>

      <label for="appTitle">Название (необязательно)</label>
      <input id="appTitle" type="text" placeholder="Например: Неоновый кликер или Магазин кроссовок" />

      <label for="appPrompt">Что нужно сделать внутри приложения?</label>
      <textarea id="appPrompt" placeholder="Опишите экраны, кнопки, правила игры, разделы сайта или товары..."></textarea>

      <button id="generateBtn" class="primary-btn" type="button">Сгенерировать приложение</button>
      <div id="statusMsg" class="status"></div>
    </div>

    <div class="card">
      <div style="font-weight: 600; margin-bottom: 8px;">Созданные приложения</div>
      <div id="appsList"><div class="status">Загрузка списка...</div></div>
    </div>
  </div>

  <script>
    const tg = window.Telegram && window.Telegram.WebApp;
    if (tg) {
      tg.ready();
      tg.expand();
    }

    const tgUserId =
      tg && tg.initDataUnsafe && tg.initDataUnsafe.user && tg.initDataUnsafe.user.id
        ? Number(tg.initDataUnsafe.user.id)
        : 0;

    let selectedKind = "game";
    const kindLabels = { game: "Игра", site: "Сайт", shop: "Магазин" };

    function esc(v) {
      return String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    document.querySelectorAll(".type-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".type-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        selectedKind = btn.dataset.kind || "game";
      });
    });

    async function loadApps() {
      const box = document.getElementById("appsList");
      try {
        const res = await fetch("/api/apps");
        if (!res.ok) {
          box.innerHTML = '<div class="status">Список пока недоступен.</div>';
          return;
        }
        const apps = await res.json();
        if (!Array.isArray(apps) || apps.length === 0) {
          box.innerHTML = '<div class="status">Пока ничего не создано — сгенерируйте первое приложение выше.</div>';
          return;
        }
        box.innerHTML = apps.map((item) => \`
          <div class="app-item">
            <div>
              <strong>\${esc(item.title || item.slug)}</strong>
              <span class="badge">\${esc(kindLabels[item.kind] || item.kind || "App")}</span>
              <div class="status" style="margin-top:3px;">\${esc(item.description || "")}</div>
            </div>
            <a class="open-link" href="/app/\${encodeURIComponent(item.slug)}">Открыть</a>
          </div>
        \`).join("");
      } catch {
        box.innerHTML = '<div class="status">Ошибка загрузки списка.</div>';
      }
    }

    document.getElementById("generateBtn").addEventListener("click", async () => {
      const btn = document.getElementById("generateBtn");
      const status = document.getElementById("statusMsg");
      const title = document.getElementById("appTitle").value.trim();
      const prompt = document.getElementById("appPrompt").value.trim();

      btn.disabled = true;
      status.textContent = "Генерирую приложение...";

      try {
        const res = await fetch("/api/apps/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind: selectedKind,
            title,
            prompt,
            telegramId: tgUserId,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.slug) {
          status.textContent = data.error || "Не удалось сгенерировать приложение.";
          btn.disabled = false;
          return;
        }
        const targetUrl = "/app/" + encodeURIComponent(data.slug);
        status.innerHTML = 'Готово! <a href="' + targetUrl + '">Открыть /app/' + esc(data.slug) + "</a>";
        await loadApps();
      } catch {
        status.textContent = "Ошибка сети при генерации.";
      } finally {
        btn.disabled = false;
      }
    });

    loadApps();
  </script>
</body>
</html>`);
});

// API: список приложений
app.get("/api/apps", (_req, res) => {
  try {
    const apps = listAppsSafe();
    return res.json(apps);
  } catch (err) {
    console.error("List apps error:", err);
    return res.status(500).json({ error: "Ошибка чтения списка приложений" });
  }
});

// API: сгенерировать новое мини-приложение (игра / сайт / магазин)
app.post("/api/apps/generate", async (req, res) => {
  try {
    const kind = normalizeKind(req.body?.kind || req.body?.type);
    const title = typeof req.body?.title === "string" ? req.body.title : "";
    const prompt = typeof req.body?.prompt === "string" ? req.body.prompt : "";
    const telegramId =
      typeof req.body?.telegramId === "number" && Number.isFinite(req.body.telegramId)
        ? req.body.telegramId
        : 0;

    const created = await createAppSafe({ kind, title, prompt, telegramId });
    return res.status(201).json({
      ...created,
      url: `/app/${encodeURIComponent(created.slug)}`,
    });
  } catch (err) {
    console.error("Generate app error:", err);
    return res.status(500).json({ error: "Ошибка генерации приложения" });
  }
});

// API: получить данные мини-приложения
app.get("/api/apps/:slug", (req, res) => {
  const appRecord = store.getApp(req.params.slug);
  if (!appRecord) {
    return res.status(404).json({ error: "Приложение не найдено" });
  }
  return res.json(serializeApp(appRecord));
});

// API: интерактивное действие внутри мини-приложения
app.post("/api/apps/:slug/interact", (req, res) => {
  const itemId = typeof req.body?.itemId === "string" ? req.body.itemId : undefined;
  const updated = store.interactWithApp(req.params.slug, itemId);
  if (!updated) {
    return res.status(404).json({ error: "Приложение не найдено" });
  }
  return res.json(serializeApp(updated));
});

// Страница сгенерированного мини-приложения по slug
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
    button, .back-link {
      background: var(--tg-theme-button-color, #2ea6ff);
      color: var(--tg-theme-button-text-color, #ffffff);
      border: none;
      border-radius: 10px;
      padding: 10px 14px;
      font-size: 14px;
      text-decoration: none;
      display: inline-block;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <div style="margin-bottom:12px;">
    <a class="back-link" href="/">← В конструктор</a>
  </div>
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
                <button onclick="triggerAction('\${esc(item.id)}')">\${esc(item.actionLabel || "Действие")}</button>
              </div>
            </div>
          \`).join("")
        : \`<div class="card"><button onclick="triggerAction()">Выполнить действие</button></div>\`;

      document.getElementById("root").innerHTML = \`
        <div class="card">
          <h2 style="margin:0 0 8px;font-size:20px;">\${esc(data.title || slug)}</h2>
          \${data.description ? \`<p style="margin:0;opacity:0.85;">\${esc(data.description)}</p>\` : ""}
          \${typeof data.counter === "number" ? \`<p style="margin:8px 0 0;opacity:0.8;">Счётчик: \${esc(data.counter)}</p>\` : ""}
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
