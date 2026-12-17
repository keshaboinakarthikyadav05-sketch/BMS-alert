/// <reference path="../pb_data/types.d.ts" />

/**
 * Initial FirstShow schema migration for PocketBase (v0.23+ / v0.40.6 JSVM).
 * Creates/updates:
 * - users (built-in auth collection hardened to owner-only read/update)
 * - alerts (user-owned movie booking alert rules)
 * - notifications (deduplicated user-owned booking alerts)
 * - user_settings (one settings record per user)
 * - monitor_runs (server/worker-only check audit log)
 * - provider_statuses (server/worker-only BookMyShow & District health status)
 */
migrate((app) => {
  // 1. Harden built-in users auth collection
  const users = app.findCollectionByNameOrId("users");
  users.listRule = "id = @request.auth.id";
  users.viewRule = "id = @request.auth.id";
  // Account registration goes through the backend API so validation & initial settings stay consistent
  users.createRule = null;
  users.updateRule = "id = @request.auth.id";
  users.deleteRule = "id = @request.auth.id";
  app.save(users);

  // 2. Alerts collection
  const alerts = new Collection({
    type: "base",
    name: "alerts",
    listRule: "@request.auth.id != '' && user = @request.auth.id",
    viewRule: "@request.auth.id != '' && user = @request.auth.id",
    createRule: "@request.auth.id != '' && @request.body.user = @request.auth.id",
    updateRule:
      "@request.auth.id != '' && user = @request.auth.id && (@request.body.user:isset = false || @request.body.user = @request.auth.id)",
    deleteRule: "@request.auth.id != '' && user = @request.auth.id",
    indexes: [
      "CREATE INDEX idx_alerts_user ON alerts (user)",
      "CREATE INDEX idx_alerts_status_date ON alerts (status, target_date)",
    ],
    fields: [
      {
        name: "user",
        type: "relation",
        required: true,
        collectionId: users.id,
        cascadeDelete: true,
        maxSelect: 1,
      },
      {
        name: "name",
        type: "text",
        required: true,
        max: 200,
      },
      {
        name: "movie_id",
        type: "text",
        required: false,
        max: 120,
      },
      {
        name: "movie_title",
        type: "text",
        required: true,
        max: 200,
      },
      {
        name: "provider_selection",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["bookmyshow", "district", "both"],
      },
      {
        name: "city_id",
        type: "text",
        required: true,
        max: 64,
      },
      {
        name: "city_name",
        type: "text",
        required: true,
        max: 100,
      },
      {
        name: "theatre_id",
        type: "text",
        required: false,
        max: 120,
      },
      {
        name: "theatre_name",
        type: "text",
        required: true,
        max: 200,
      },
      {
        name: "date_type",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["premiere", "opening_day", "custom"],
      },
      {
        name: "target_date",
        type: "text",
        required: true,
        pattern: "^\\d{4}-\\d{2}-\\d{2}$",
        max: 10,
      },
      {
        name: "time_window",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["any", "morning", "afternoon", "evening", "night"],
      },
      {
        name: "languages",
        type: "json",
        required: false,
        maxSize: 16384,
      },
      {
        name: "formats",
        type: "json",
        required: false,
        maxSize: 16384,
      },
      {
        name: "channels",
        type: "json",
        required: false,
        maxSize: 16384,
      },
      {
        name: "status",
        type: "select",
        required: true,
        maxSelect: 1,
        values: [
          "watching",
          "show_found",
          "notified",
          "paused",
          "expired",
          "needs_attention",
        ],
      },
      {
        name: "status_reason",
        type: "text",
        required: false,
        max: 1000,
      },
      {
        name: "last_checked_at",
        type: "text",
        required: false,
        max: 64,
      },
      {
        name: "last_successful_check_at",
        type: "text",
        required: false,
        max: 64,
      },
      {
        name: "last_error",
        type: "text",
        required: false,
        max: 2000,
      },
      {
        name: "matched_shows",
        type: "json",
        required: false,
        maxSize: 524288,
      },
      {
        name: "notified_show_keys",
        type: "json",
        required: false,
        maxSize: 131072,
      },
      {
        name: "created",
        type: "autodate",
        onCreate: true,
        onUpdate: false,
      },
      {
        name: "updated",
        type: "autodate",
        onCreate: true,
        onUpdate: true,
      },
    ],
  });
  app.save(alerts);

  // 3. Notifications collection (server-created when real providers confirm shows)
  const notifications = new Collection({
    type: "base",
    name: "notifications",
    listRule: "@request.auth.id != '' && user = @request.auth.id",
    viewRule: "@request.auth.id != '' && user = @request.auth.id",
    createRule: null,
    updateRule:
      "@request.auth.id != '' && user = @request.auth.id && (@request.body.user:isset = false || @request.body.user = @request.auth.id)",
    deleteRule: "@request.auth.id != '' && user = @request.auth.id",
    indexes: [
      "CREATE UNIQUE INDEX idx_notifications_dedupe_key ON notifications (dedupe_key)",
      "CREATE INDEX idx_notifications_user_created ON notifications (user, created)",
    ],
    fields: [
      {
        name: "user",
        type: "relation",
        required: true,
        collectionId: users.id,
        cascadeDelete: true,
        maxSelect: 1,
      },
      {
        name: "alert",
        type: "relation",
        required: true,
        collectionId: alerts.id,
        cascadeDelete: true,
        maxSelect: 1,
      },
      {
        name: "alert_name",
        type: "text",
        required: true,
        max: 200,
      },
      {
        name: "movie_title",
        type: "text",
        required: true,
        max: 200,
      },
      {
        name: "provider",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["bookmyshow", "district"],
      },
      {
        name: "city_name",
        type: "text",
        required: true,
        max: 100,
      },
      {
        name: "theatre_name",
        type: "text",
        required: true,
        max: 200,
      },
      {
        name: "show_date",
        type: "text",
        required: true,
        pattern: "^\\d{4}-\\d{2}-\\d{2}$",
        max: 10,
      },
      {
        name: "showtimes",
        type: "json",
        required: true,
        maxSize: 32768,
      },
      {
        name: "formats",
        type: "json",
        required: false,
        maxSize: 16384,
      },
      {
        name: "languages",
        type: "json",
        required: false,
        maxSize: 16384,
      },
      {
        name: "booking_url",
        type: "url",
        required: true,
      },
      {
        name: "dedupe_key",
        type: "text",
        required: true,
        max: 500,
      },
      {
        name: "show_keys",
        type: "json",
        required: true,
        maxSize: 65536,
      },
      {
        name: "channels_delivered",
        type: "json",
        required: false,
        maxSize: 8192,
      },
      {
        name: "read",
        type: "bool",
        required: false,
      },
      {
        name: "created",
        type: "autodate",
        onCreate: true,
        onUpdate: false,
      },
      {
        name: "updated",
        type: "autodate",
        onCreate: true,
        onUpdate: true,
      },
    ],
  });
  app.save(notifications);

  // 4. User Settings collection (1:1 with user)
  const userSettings = new Collection({
    type: "base",
    name: "user_settings",
    listRule: "@request.auth.id != '' && user = @request.auth.id",
    viewRule: "@request.auth.id != '' && user = @request.auth.id",
    createRule: "@request.auth.id != '' && @request.body.user = @request.auth.id",
    updateRule:
      "@request.auth.id != '' && user = @request.auth.id && (@request.body.user:isset = false || @request.body.user = @request.auth.id)",
    deleteRule: "@request.auth.id != '' && user = @request.auth.id",
    indexes: [
      "CREATE UNIQUE INDEX idx_user_settings_user ON user_settings (user)",
    ],
    fields: [
      {
        name: "user",
        type: "relation",
        required: true,
        collectionId: users.id,
        cascadeDelete: true,
        maxSelect: 1,
      },
      {
        name: "name",
        type: "text",
        required: false,
        max: 120,
      },
      {
        name: "email",
        type: "text",
        required: false,
        max: 200,
      },
      {
        name: "preferred_city_id",
        type: "text",
        required: true,
        max: 64,
      },
      {
        name: "default_channels",
        type: "json",
        required: false,
        maxSize: 8192,
      },
      {
        name: "quiet_hours",
        type: "json",
        required: false,
        maxSize: 8192,
      },
      {
        name: "auto_check_enabled",
        type: "bool",
        required: false,
      },
      {
        name: "created",
        type: "autodate",
        onCreate: true,
        onUpdate: false,
      },
      {
        name: "updated",
        type: "autodate",
        onCreate: true,
        onUpdate: true,
      },
    ],
  });
  app.save(userSettings);

  // 5. Server-only Monitoring Runs collection
  const monitorRuns = new Collection({
    type: "base",
    name: "monitor_runs",
    listRule: null,
    viewRule: null,
    createRule: null,
    updateRule: null,
    deleteRule: null,
    indexes: [
      "CREATE UNIQUE INDEX idx_monitor_runs_run_key ON monitor_runs (run_key)",
      "CREATE INDEX idx_monitor_runs_started ON monitor_runs (started_at)",
    ],
    fields: [
      {
        name: "run_key",
        type: "text",
        required: true,
        max: 120,
      },
      {
        name: "source",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["worker", "api"],
      },
      {
        name: "status",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["running", "completed", "failed", "skipped"],
      },
      {
        name: "checked_count",
        type: "number",
        required: false,
        min: 0,
      },
      {
        name: "notifications_created",
        type: "number",
        required: false,
        min: 0,
      },
      {
        name: "providers_connected",
        type: "bool",
        required: false,
      },
      {
        name: "provider_snapshot",
        type: "json",
        required: false,
        maxSize: 32768,
      },
      {
        name: "error_summary",
        type: "text",
        required: false,
        max: 2000,
      },
      {
        name: "started_at",
        type: "text",
        required: true,
        max: 64,
      },
      {
        name: "finished_at",
        type: "text",
        required: false,
        max: 64,
      },
      {
        name: "created",
        type: "autodate",
        onCreate: true,
        onUpdate: false,
      },
      {
        name: "updated",
        type: "autodate",
        onCreate: true,
        onUpdate: true,
      },
    ],
  });
  app.save(monitorRuns);

  // 6. Server-only Provider Statuses collection
  const providerStatuses = new Collection({
    type: "base",
    name: "provider_statuses",
    listRule: null,
    viewRule: null,
    createRule: null,
    updateRule: null,
    deleteRule: null,
    indexes: [
      "CREATE UNIQUE INDEX idx_provider_statuses_provider ON provider_statuses (provider)",
    ],
    fields: [
      {
        name: "provider",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["bookmyshow", "district"],
      },
      {
        name: "status",
        type: "select",
        required: true,
        maxSelect: 1,
        values: ["connected", "not_connected", "temporarily_unavailable"],
      },
      {
        name: "configured",
        type: "bool",
        required: false,
      },
      {
        name: "message",
        type: "text",
        required: false,
        max: 1000,
      },
      {
        name: "missing_config",
        type: "json",
        required: false,
        maxSize: 8192,
      },
      {
        name: "last_checked_at",
        type: "text",
        required: false,
        max: 64,
      },
      {
        name: "last_successful_check_at",
        type: "text",
        required: false,
        max: 64,
      },
      {
        name: "last_error",
        type: "text",
        required: false,
        max: 2000,
      },
      {
        name: "created",
        type: "autodate",
        onCreate: true,
        onUpdate: false,
      },
      {
        name: "updated",
        type: "autodate",
        onCreate: true,
        onUpdate: true,
      },
    ],
  });
  app.save(providerStatuses);
}, (app) => {
  for (const name of [
    "provider_statuses",
    "monitor_runs",
    "user_settings",
    "notifications",
    "alerts",
  ]) {
    try {
      const col = app.findCollectionByNameOrId(name);
      app.delete(col);
    } catch {
      // Ignore if already deleted
    }
  }

  try {
    const users = app.findCollectionByNameOrId("users");
    users.createRule = "";
    app.save(users);
  } catch {
    // Ignore
  }
});
