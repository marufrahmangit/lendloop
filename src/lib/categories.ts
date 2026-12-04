export const CATEGORY_LABELS = {
  power_tools: "Power tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  other: "Other",
} as const;

export type Category = keyof typeof CATEGORY_LABELS;

export const CONDITION_LABELS = {
  new: "New",
  good: "Good",
  fair: "Fair",
  worn: "Worn",
} as const;

export type Condition = keyof typeof CONDITION_LABELS;
