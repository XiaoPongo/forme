/**
 * FORME TEST FIXTURE — RepDB source mock (NOT a production asset).
 *
 * Loaded via page.addInitScript so it patches window.fetch BEFORE any app
 * code runs, in the page context. This is deliberately NOT Playwright route
 * interception: requests forwarded through the service worker's fetch handler
 * (and SW script fetches) are not interceptable by Playwright routes, while
 * the catalogue adapter and the media-cache workflow both call window.fetch
 * in the page — patching it is deterministic and network-free.
 *
 * The catalogue resolves to a 3-exercise fixture; every RepDB image URL
 * resolves to a 1×1 PNG. The <img> elements themselves still go through the
 * service worker (unpatched) — on the first view they may hit the real
 * network or fail; after the app caches the mocked asset, the SW media route
 * serves it, which is exactly what the offline assertions exercise.
 */
(function () {
  "use strict";

  var CATALOGUE_URL = "https://exercise-dataset.com/exercises.json";
  var IMAGES_PREFIX = "https://raw.githubusercontent.com/RepDB/exercise-dataset/";

  var PNG_1PX =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

  var ENVELOPE = {
    name: "RepDB Exercise Dataset (e2e fixture)",
    homepage: "https://exercise-dataset.com",
    license: "RepDB Free Tier License (v1.0)",
    schema_version: 3,
    count: 10,
    exercises: [
      {
        id: "ab-wheel-rollout",
        name_en: "Ab Wheel Rollout",
        description_en: "A core anti-extension exercise.",
        category: "strength",
        mechanic: "compound",
        difficulty: "intermediate",
        body_part: "waist",
        equipment: "ab_wheel",
        primary_muscles: ["rectus_abdominis"],
        secondary_muscles: ["obliques"],
        instructions_en: ["Kneel and hold the wheel.", "Roll forward under control."],
        images: {
          flat: {
            start: "images/flat/ab-wheel-rollout-start.webp",
            peak: "images/flat/ab-wheel-rollout-peak.webp",
          },
        },
      },
      {
        id: "air-squat",
        name_en: "Air Squat",
        description_en: "The foundational bodyweight squat.",
        category: "strength",
        mechanic: "compound",
        difficulty: "beginner",
        body_part: "upper_legs",
        primary_muscles: ["quads"],
        instructions_en: ["Stand with feet shoulder-width apart.", "Squat until thighs are parallel."],
        images: {
          flat: {
            start: "images/flat/air-squat-start.webp",
            peak: "images/flat/air-squat-peak.webp",
          },
        },
      },
      {
        id: "burpee",
        name_en: "Burpee",
        description_en: "A full-body conditioning movement.",
        category: "cardio",
        body_part: "full body",
        instructions_en: ["Squat, kick out, drop, jump up."],
      },
      {
        id: "push-up",
        name_en: "Push-up",
        description_en: "The foundational horizontal push.",
        category: "strength",
        mechanic: "compound",
        difficulty: "beginner",
        body_part: "chest",
        primary_muscles: ["pectoralis_major"],
        instructions_en: ["Hands under shoulders, body straight.", "Lower until elbows are level, press up."],
        images: { flat: { start: "images/flat/push-up-start.webp", peak: "images/flat/push-up-peak.webp" } },
      },
      {
        id: "superman-hold",
        name_en: "Superman Hold",
        description_en: "A prone posterior-chain hold.",
        category: "strength",
        mechanic: "isolation",
        difficulty: "beginner",
        body_part: "back",
        primary_muscles: ["erector_spinae", "gluteus_maximus"],
        instructions_en: ["Lie face down, arms forward.", "Lift chest and legs, hold."],
      },
      {
        id: "glute-bridge",
        name_en: "Glute Bridge",
        description_en: "A hip-dominant floor movement.",
        category: "strength",
        mechanic: "compound",
        difficulty: "beginner",
        body_part: "upper legs",
        primary_muscles: ["gluteus_maximus", "hamstrings"],
        instructions_en: ["Lie on your back, knees bent.", "Drive the hips up and squeeze."],
        images: { flat: { start: "images/flat/glute-bridge-start.webp", peak: "images/flat/glute-bridge-peak.webp" } },
      },
      {
        id: "reverse-lunge",
        name_en: "Reverse Lunge",
        description_en: "A unilateral lower-body movement.",
        category: "strength",
        mechanic: "compound",
        difficulty: "beginner",
        body_part: "upper legs",
        primary_muscles: ["quadriceps", "gluteus_maximus"],
        instructions_en: ["Step back and lower.", "Return to standing."],
      },
      {
        id: "plank",
        name_en: "Plank",
        description_en: "An anti-extension core hold.",
        category: "strength",
        mechanic: "isolation",
        difficulty: "beginner",
        body_part: "core",
        primary_muscles: ["transverse_abdominis"],
        instructions_en: ["Forearms down, body in a line.", "Hold without sagging."],
      },
      {
        id: "walking",
        name_en: "Walking",
        description_en: "Brisk walking.",
        category: "cardio",
        body_part: "full body",
        instructions_en: ["Walk briskly, easy pace you can talk at."],
      },
      {
        id: "dead-bug",
        name_en: "Dead Bug",
        description_en: "A core stability drill.",
        category: "strength",
        mechanic: "isolation",
        difficulty: "beginner",
        body_part: "core",
        primary_muscles: ["transverse_abdominis"],
        instructions_en: ["Lie on your back, arms up.", "Extend opposite arm and leg slowly."],
      },
    ],
  };

  var imageBytes = Uint8Array.from(atob(PNG_1PX), function (c) {
    return c.charCodeAt(0);
  });

  var originalFetch = window.fetch.bind(window);

  window.fetch = function (input, init) {
    var url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input && typeof input.url === "string"
            ? input.url
            : "";
    if (url === CATALOGUE_URL) {
      return Promise.resolve(
        new Response(JSON.stringify(ENVELOPE), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    }
    if (url.startsWith(IMAGES_PREFIX) && url.includes("/images/")) {
      return Promise.resolve(
        new Response(imageBytes, {
          status: 200,
          headers: { "Content-Type": "image/png" },
        }),
      );
    }
    return originalFetch(input, init);
  };
})();
