import { Bot, InlineKeyboard, Keyboard } from "grammy";
import { store } from "./store.js";

const token = process.env.BOT_TOKEN;
const builderUrl = (process.env.PUBLIC_URL || "https://builder-cs.onrender.com").replace(/\/+$/, "");

let bot: Bot | null = null;
let started = false;

function getInlineLauncher() {
  return new InlineKeyboard().webApp("Запустить конструктор", builderUrl);
}

function getReplyLauncher() {
  return new Keyboard()
    .webApp("Запустить конструктор", builderUrl)
    .row()
    .text("/myapps")
    .resized();
}

export function startBot() {
  if (!token) {
    console.warn("BOT_TOKEN is not set; Telegram bot skipped.");
    return;
  }

  if (started && bot) {
    return;
  }

  started = true;
  bot = new Bot(token);

  bot.command("start", async (ctx) => {
    await ctx.reply(
      "Нажмите «Запустить конструктор», чтобы открыть приложение прямо в Telegram.",
      { reply_markup: getInlineLauncher() }
    );
  });

  bot.command("myapps", async (ctx) => {
    const s = store as unknown as Record<string, unknown>;
    let apps: Array<Record<string, unknown>> = [];

    if (typeof s.listApps === "function") {
      apps = ((s.listApps as () => unknown[])() || []) as Array<Record<string, unknown>>;
    } else if (typeof s.getAllApps === "function") {
      apps = ((s.getAllApps as () => unknown[])() || []) as Array<Record<string, unknown>>;
    }

    if (!apps.length) {
      await ctx.reply("Созданных приложений пока нет.", {
        reply_markup: getInlineLauncher(),
      });
      return;
    }

    const lines = apps.slice(0, 20).map((item, idx) => {
      const title = String(item.title || item.slug || `App ${idx + 1}`);
      const kind = String(item.kind || "app");
      const slug = encodeURIComponent(String(item.slug || ""));
      return `${idx + 1}. ${title} [${kind}] — ${builderUrl}/app/${slug}`;
    });

    await ctx.reply(`Ваши приложения:\n\n${lines.join("\n")}`, {
      reply_markup: getInlineLauncher(),
    });
  });

  bot.on("message", async (ctx) => {
    await ctx.reply("Нажмите «Запустить конструктор», чтобы открыть приложение в Telegram.", {
      reply_markup: getReplyLauncher(),
    });
  });

  bot.catch((err) => {
    console.error("Grammy bot error:", err.error || err);
  });

  bot.start({
    onStart: () => {
      console.log("Telegram bot started.");
    },
  });
}
