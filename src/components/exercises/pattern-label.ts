/**
 * Shared movement-pattern label helper (presentation only).
 */
const PATTERN_LABELS: Record<string, string> = {
  horizontal_push: "Horizontal push",
  vertical_push: "Vertical push",
  horizontal_pull: "Horizontal pull",
  vertical_pull: "Vertical pull",
  squat: "Squat",
  hinge: "Hip hinge",
  lunge: "Lunge",
  carry: "Carry",
  rotation: "Rotation",
  anti_rotation: "Anti-rotation",
  anti_extension: "Anti-extension",
  lateral_stability: "Lateral stability",
  flexion: "Flexion",
  extension: "Extension",
  locomotion: "Locomotion",
  cardio: "Cardio",
  mobility: "Mobility",
  flexibility: "Flexibility",
};

export function patternLabel(pattern: string): string {
  return (
    PATTERN_LABELS[pattern] ??
    pattern
      .split(/[_\s-]+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ")
  );
}

/** Generic enum value → human label (variant, difficulty, …). */
export function variantLabel(value: string): string {
  return value
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}
