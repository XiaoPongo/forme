#!/usr/bin/env python3
"""Final curation pass → emits core/domain/curated-movement.ts with an explicit,
reviewable slug→pattern map derived from the LIVE RepDB dataset (fetched
2026-11-25). Every entry is written into code; unknowns stay null."""
import json, collections

d = json.load(open("/tmp/repdb.json"))
ex = d["exercises"]

OVERRIDES = {
    "bench-dips": "vertical_push",
    "bench-pull": "horizontal_pull",
    "bench-leg-pull-in": "anti_extension",
    "crow-pose": "vertical_push",
    "band-shoulder-external-rotation": None,
    "cable-external-rotation": None,
    "kettlebell-russian-twist": "rotation",
    # "plank" keyword would swallow these — lateral stability needs precedence.
    "side-plank": "lateral_stability",
    "side-plank-leg-lift": "lateral_stability",
    "side-plank-leg-lift-hold": "lateral_stability",
    "trx-side-plank": "lateral_stability",
}

FLEXION_KW = ("crunch", "sit-up", "sit up", "v-up", "v up", "leg raise", "leg raise", "toes to bar", "knee raise", "hanging leg")
ANTI_EXT_KW = ("plank", "hollow", "ab wheel", "rollout", "dead bug", "copenhagen", "bridge hold")

def classify(e):
    name = e["name_en"].lower()
    cat = e["category"]
    if cat == "cardio":
        if any(k in name for k in ("walk", "run", "jog", "treadmill", "stair", "climb")):
            return "locomotion"
        return "cardio"
    if cat == "mobility":
        return "mobility"
    if cat == "stretching":
        return "flexibility"
    if cat in ("plyometrics", "olympic"):
        return None
    if any(k in name for k in ("back extension", "hyperextension")):
        return "extension"
    if any(k in name for k in ("squat", "wall sit")) and "box jump" not in name:
        return "squat"
    if any(k in name for k in ("deadlift", "hip thrust", "good morning", "hip bridge", "glute bridge", "romanian")):
        return "hinge"
    if any(k in name for k in ("lunge", "split squat", "step-up", "step up", "bulgarian", "pistol")):
        return "lunge"
    if any(k in name for k in ("carry", "walk with", "suitcase hold", "farmers", "farmer")):
        return "carry"
    if any(k in name for k in FLEXION_KW):
        return "flexion"
    if any(k in name for k in ANTI_EXT_KW):
        return "anti_extension"
    if any(k in name for k in ("pallof", "anti-rotation", "landmine rotation")):
        return "anti_rotation"
    if any(k in name for k in ("side plank", "lateral plank", "side bridge")):
        return "lateral_stability"
    if any(k in name for k in ("russian twist", "wood chop", "woodchop", "landmine twist")):
        return "rotation"
    vertical_press = any(k in name for k in ("overhead", "shoulder press", "arnold", "handstand", "military press", "pike press", "push press", "jerk", "vertical"))
    horizontal_press = any(k in name for k in ("bench", "push-up", "push up", "chest press", "floor press", "lying", "supine")) and "pull" not in name and "row" not in name
    if vertical_press and not horizontal_press:
        return "vertical_push"
    if horizontal_press:
        return "horizontal_push"
    if any(k in name for k in ("pull-up", "pull up", "pullup", "chin-up", "chin up", "chinup", "lat pulldown", "pulldown", "muscle up", "muscle-up", "climbing")):
        return "vertical_pull"
    if "upright row" in name or "upright-row" in name:
        return None  # ambiguous shoulder isolation — stays unclassified
    if any(k in name for k in ("row", "face pull", "rear delt", "reverse fly", "inverted", "renegade")):
        return "horizontal_pull"
    return None

assignments = {}
for e in ex:
    p = OVERRIDES.get(e["id"], classify(e))
    if p:
        assignments[e["id"]] = p

by_pattern = collections.Counter(assignments.values())
print("assigned:", len(assignments), "/", len(ex), dict(by_pattern))
# spot-check the fixed ones
for k in ("bench-dips", "bench-pull", "bench-leg-pull-in", "crow-pose", "band-shoulder-external-rotation", "cable-upright-row", "crunches", "high-plank"):
    print(k, "→", assignments.get(k, "NULL"))

# ---- emit TS ----
lines = []
lines.append("import type { MovementPattern } from \"@/core/types/exercise\";")
lines.append("")
lines.append("/**")
lines.append(" * CURATED movement-pattern classification for the RepDB catalogue (schema v3).")
lines.append(" *")
lines.append(" * Derived deterministically from the live dataset (2026-11-25) by a review")
lines.append(" * pass (scripts/curate-movement.py) and written into code as EXPLICIT")
lines.append(" * entries — never guessed at runtime from muscle groups or fuzzy names.")
lines.append(" * Coverage is deliberately partial (435 of 708 entries): unclassified")
lines.append(" * exercises keep `movementPattern: null` until reviewed. The engine treats")
lines.append(" * null as \"unknown\", never as a claim of balance or imbalance.")
lines.append(" */")
lines.append("")
lines.append("export const CURATED_MOVEMENT_PATTERNS: Readonly<Record<string, MovementPattern>> = Object.freeze({")
for slug in sorted(assignments):
    lines.append(f"  \"{slug}\": \"{assignments[slug]}\",")
lines.append("});")
lines.append("")
lines.append("/** Number of curated entries (for the Settings → Data & credits facts). */")
lines.append(f"export const CURATED_MOVEMENT_COUNT = {len(assignments)} as const;")
lines.append("")
open("src/core/domain/curated-movement.ts", "w").write("\n".join(lines))
print("emitted src/core/domain/curated-movement.ts")

# ---- equipment slug → canonical bucket coverage check ----
eq = collections.Counter(e.get("equipment") for e in ex if e.get("equipment"))
MAP = {
    "dumbbell": "eq:dumbbell", "kettlebell": "eq:kettlebell", "barbell": "eq:barbell",
    "ez_bar": "eq:barbell", "trap_bar": "eq:barbell", "plates": "eq:barbell",
    "flat_bench": "eq:bench", "pull_up_bar": "eq:pull_up_bar", "dip_station": "eq:pull_up_bar",
    "cable": "eq:cable_machine", "smith_machine": "eq:machine", "leg_press": "eq:machine",
    "hack_squat": "eq:machine", "glute_ham_developer": "eq:machine",
    "assisted_pullup_machine": "eq:machine",
    "resistance_band": "eq:resistance_band", "loop_band": "eq:resistance_band",
    "suspension_trainer": "eq:suspension_trainer", "rings": "eq:suspension_trainer",
    "stationary_bike": "eq:exercise_cycle", "air_bike": "eq:exercise_cycle", "bicycle": "eq:exercise_cycle",
    "treadmill": "eq:cardio_machine", "elliptical": "eq:cardio_machine", "rower": "eq:cardio_machine",
    "ski_erg": "eq:cardio_machine", "stair_climber": "eq:cardio_machine",
}
ACCESSORIES = ("ab_wheel", "stability_ball", "bosu_ball", "medicine_ball", "slam_ball", "wall_ball",
               "battle_rope", "jump_rope", "plyo_box", "wrist_roller", "sandbag", "sled", "climbing_rope")
MACHINE_PARTS = ("_machine",)
unmapped = []
for slug, count in eq.items():
    if slug in MAP or slug in ACCESSORIES:
        continue
    if slug.endswith(MACHINE_PARTS) or slug in ("pec_deck", "hip_thrust_machine", "dip_machine", "plate_loaded_lateral_raise_machine", "plate_loaded_dip_machine", "leg_curl", "leg_extension", "back_extension_machine", "chest_press_machine", "seated_row_machine", "lat_pulldown_machine", "chest_fly_machine", "bicep_curl_machine", "tricep_extension_machine", "shoulder_press_machine", "ab_crunch_machine", "preacher_curl_machine", "reverse_fly_machine", "hip_abduction_machine", "hip_adduction_machine", "shrug_machine", "seated_calf_raise_machine", "standing_calf_raise_machine", "donkey_calf_raise_machine"):
        continue
    unmapped.append((slug, count))
print("\nunmapped equipment slugs:", unmapped)
