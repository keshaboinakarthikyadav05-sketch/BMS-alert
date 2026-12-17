/// <reference path="../pb_data/types.d.ts" />

/**
 * FirstShow PocketBase runtime hooks.
 * Keeps alert and notification payloads consistent even if modified via Admin UI.
 */
onRecordValidate((e) => {
  const name = e.record.collection().name;

  if (name === "alerts") {
    const title = String(e.record.get("movie_title") || "").trim();
    if (!title) {
      throw new BadRequestError("movie_title cannot be empty");
    }
    e.record.set("movie_title", title);
  }

  e.next();
}, "alerts");
