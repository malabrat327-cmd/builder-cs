import { MiniAppSpec, MiniAppSpecSchema } from "./types.js";

function makeSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  const suffix = Math.random().toString(36).slice(2, 7);
  return `${base || "mini-app"}-${suffix}`;
}

function fallbackGenerate(prompt: string, currentSpec?: MiniAppSpec): MiniAppSpec {
  const lower = prompt.toLowerCase();

  if (currentSpec) {
    // Простая инкрементальная правка текущего приложения
    const updated: MiniAppSpec = {
      ...currentSpec,
      hero: {
        ...currentSpec.hero,
        subheading: `${currentSpec.hero.subheading} • Обновлено: ${prompt.slice(0, 60)}`,
      },
    };
    if (lower.includes("зелен")) updated.theme.primaryColor = "#16a34a";
    if (lower.includes("фиолет") || lower.includes("сирен")) updated.theme.primaryColor = "#7c3aed";
    if (lower.includes("красн")) updated.theme.primaryColor = "#dc2626";
    if (lower.includes("тёмн") || lower.includes("темн")) {
      updated.theme.bgColor = "#0f172a";
      updated.theme.cardColor = "#1e293b";
      updated.theme.textColor = "#f8fafc";
    }
    return updated;
  }

  const isShop = lower.includes("магазин") || lower.includes("товар") || lower.includes("каталог");
  const title = prompt.trim().slice(0, 36) || "Моё Mini App";

  return {
    slug: makeSlug(title),
    title,
    description: prompt.trim(),
    theme: {
      primaryColor: isShop ? "#0ea5e9" : "#2481cc",
      bgColor: "#f5f7fa",
      cardColor: "#ffffff",
      textColor: "#111827",
    },
    hero: {
      heading: title,
      subheading: prompt.trim(),
      ctaText: isShop ? "Быстрый заказ" : "Сделать действие",
    },
    features: [
      "Мгновенный запуск в Telegram",
      "Сохранение прогресса и выбора",
      "Адаптация под промпт",
    ],
    items: [
      {
        id: "item-1",
        title: isShop ? "Базовый набор" : "Сценарий #1",
        subtitle: "Быстрый старт внутри мини-приложения",
        badge: "Популярное",
        actionLabel: isShop ? "Выбрать" : "Запустить",
        pointsDelta: 15,
      },
      {
        id: "item-2",
        title: isShop ? "Расширенный набор" : "Сценарий #2",
        subtitle: "Дополнительные очки и действия",
        badge: "PRO",
        actionLabel: isShop ? "Выбрать" : "Запустить",
        pointsDelta: 30,
      },
    ],
  };
}

export async function generateMiniAppSpec(
  prompt: string,
  currentSpec?: MiniAppSpec
): Promise<MiniAppSpec> {
  const apiKey = process.env.LLM_API_KEY;
  if (!apiKey) {
    return fallbackGenerate(prompt, currentSpec);
  }

  const baseUrl = (process.env.LLM_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = process.env.LLM_MODEL || "gpt-4o-mini";

  const systemPrompt = `
Ты — генератор спецификаций Telegram Mini App.
Верни ТОЛЬКО валидный JSON без markdown-блоков, соответствующий структуре:
{
  "slug": "string",
  "title": "string",
  "description": "string",
  "theme": { "primaryColor": "#hex", "bgColor": "#hex", "cardColor": "#hex", "textColor": "#hex" },
  "hero": { "heading": "string", "subheading": "string", "ctaText": "string" },
  "features": ["string"],
  "items": [{ "id": "string", "title": "string", "subtitle": "string", "badge": "string", "actionLabel": "string", "pointsDelta": 10 }]
}
Если передан currentSpec — бережно обнови его под запрос пользователя, сохранив id элементов и суть приложения.
`.trim();

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: JSON.stringify({
            prompt,
            currentSpec: currentSpec ?? null,
          }),
        },
      ],
    }),
  });

  if (!res.ok) {
    return fallbackGenerate(prompt, currentSpec);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const raw = data.choices?.[0]?.message?.content?.trim() ?? "";
  const cleaned = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();

  try {
    const parsed = JSON.parse(cleaned);
    const validated = MiniAppSpecSchema.parse({
      ...parsed,
      slug: currentSpec?.slug || parsed.slug || makeSlug(parsed.title || prompt),
    });
    return validated;
  } catch {
    return fallbackGenerate(prompt, currentSpec);
  }
}
