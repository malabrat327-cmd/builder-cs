import { Bot, InlineKeyboard } from "grammy";
import { generateMiniAppSpec } from "./generator.js";
import { store } from "./store.js";

export function startBot() {
  const token = process.env.BOT_TOKEN;
  if (!token) {
    console.warn("BOT_TOKEN не задан: бот не запущен, но веб-сервер работает.");
    return;
  }

  const publicUrl = (process.env.PUBLIC_URL || "http://localhost:3000").replace(/\/+$/, "");
  const bot = new Bot(token);

  bot.command("start", async (ctx) => {
    await ctx.reply(
      "Привет! Я помогу собрать Telegram Mini App по текстовому описанию.\n\n" +
        "• Просто напиши, какое приложение хочешь (например: *«Трекер привычек с зелёной темой»* или *«Витрина кофейни»*).\n" +
        "• Следующим сообщением можно попросить внести правки в текущее приложение.\n" +
        "• Команда `/new` — сбросить активный проект и создать новое приложение."
    );
  });

  bot.command("new", async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;

    store.resetActiveApp(userId);
    await ctx.reply("Активный проект сброшен. Следующее сообщение создаст **новое** мини-приложение.", {
      parse_mode: "Markdown",
    });
  });

  bot.on("message:text", async (ctx) => {
    const userId = ctx.from?.id;
    if (!userId) return;

    const prompt = ctx.message.text.trim();
    if (!prompt) return;

    const statusMsg = await ctx.reply("Собираю мини-приложение...");

    const activeApp = store.getActiveAppForUser(userId);
    const baseSpec = activeApp?.spec;

    const spec = await generateMiniAppSpec(prompt, baseSpec);
    const record = store.createOrUpdateApp(
      userId,
      prompt,
      spec,
      activeApp?.slug
    );

    const appUrl = `${publicUrl}/app/${record.slug}`;
    const isHttps = appUrl.startsWith("https://");

    const keyboard = new InlineKeyboard();
    if (isHttps) {
      keyboard.webApp("Открыть Mini App", appUrl);
    } else {
      keyboard.url("Открыть в браузере", appUrl);
    }

    await ctx.api.editMessageText(
      ctx.chat.id,
      statusMsg.message_id,
      `Готово: *${record.spec.title}*\n` +
        `ID: \`${record.slug}\`\n` +
        `Ссылка: ${appUrl}\n\n` +
        `Напишите следующее сообщение, чтобы изменить тему, текст или описание.`,
      {
        parse_mode: "Markdown",
        reply_markup: keyboard,
      }
    );
  });

  bot.start();
  console.log("Telegram bot started.");
}
