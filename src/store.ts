import { AppRecord, MiniAppSpec } from "./types.js";

class MemoryStore {
  private appsBySlug = new Map<string, AppRecord>();
  private activeSlugByUser = new Map<number, string>();

  createOrUpdateApp(
    telegramId: number,
    prompt: string,
    spec: MiniAppSpec,
    existingSlug?: string
  ): AppRecord {
    const slug = existingSlug || spec.slug;
    const prev = this.appsBySlug.get(slug);

    const record: AppRecord = {
      slug,
      ownerTelegramId: telegramId,
      promptHistory: [...(prev?.promptHistory ?? []), prompt],
      spec: { ...spec, slug },
      counter: prev?.counter ?? 0,
      selectedIds: prev?.selectedIds ?? [],
      updatedAt: new Date().toISOString(),
    };

    this.appsBySlug.set(slug, record);
    this.activeSlugByUser.set(telegramId, slug);
    return record;
  }

  getApp(slug: string): AppRecord | undefined {
    return this.appsBySlug.get(slug);
  }

  getActiveAppForUser(telegramId: number): AppRecord | undefined {
    const slug = this.activeSlugByUser.get(telegramId);
    return slug ? this.appsBySlug.get(slug) : undefined;
  }

  interactWithApp(slug: string, itemId?: string): AppRecord | undefined {
    const app = this.appsBySlug.get(slug);
    if (!app) return undefined;

    if (!itemId) {
      app.counter += 1;
    } else {
      const item = app.spec.items.find((i) => i.id === itemId);
      app.counter += item ? item.pointsDelta : 1;
      if (!app.selectedIds.includes(itemId)) {
        app.selectedIds.push(itemId);
      }
    }

    app.updatedAt = new Date().toISOString();
    return app;
  }
}

export const store = new MemoryStore();
