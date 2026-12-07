import { z } from "zod";

export const MiniAppItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  subtitle: z.string().optional(),
  badge: z.string().optional(),
  actionLabel: z.string().default("Выбрать"),
  pointsDelta: z.number().int().default(10),
});

export const MiniAppSpecSchema = z.object({
  slug: z.string(),
  title: z.string(),
  description: z.string(),
  theme: z.object({
    primaryColor: z.string().default("#2481cc"),
    bgColor: z.string().default("#f5f7fa"),
    cardColor: z.string().default("#ffffff"),
    textColor: z.string().default("#111827"),
  }),
  hero: z.object({
    heading: z.string(),
    subheading: z.string(),
    ctaText: z.string().default("Начать"),
  }),
  features: z.array(z.string()).max(4),
  items: z.array(MiniAppItemSchema).min(1).max(8),
});

export type MiniAppSpec = z.infer<typeof MiniAppSpecSchema>;

export interface AppRecord {
  slug: string;
  ownerTelegramId: number;
  promptHistory: string[];
  spec: MiniAppSpec;
  counter: number;
  selectedIds: string[];
  updatedAt: string;
}
