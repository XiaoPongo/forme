import { z } from "zod";
import { slugSchema } from "./primitives";

export const equipmentCategorySchema = z.enum([
  "free_weights",
  "machines",
  "cables",
  "bodyweight",
  "accessories",
  "other",
]);

export const equipmentScopeSchema = z.enum(["catalogue", "user"]);

/** Input for creating a user-scope equipment record (what the user owns). */
export const userEquipmentInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  slug: slugSchema,
  category: equipmentCategorySchema,
});

export type UserEquipmentInput = z.infer<typeof userEquipmentInputSchema>;
