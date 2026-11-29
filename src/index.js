export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Serve speed/ping check requests cleanly
    if (url.pathname === "/" && (url.searchParams.has("ping") || url.searchParams.has("speedtest"))) {
      return new Response("OK", {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store"
        }
      });
    }

    // 1. System recognition check: if detected by device_id or IP, skip straight to Step 7
    if (url.pathname === "/api/system-check" && request.method === "POST") {
      try {
        const body = await request.json().catch(() => ({}));
        const clientIp =
          request.headers.get("CF-Connecting-IP") ||
          request.headers.get("X-Forwarded-For") ||
          "unknown-ip";
        const deviceId = String(body.device_id || "").trim();
        const networkInfo = String(body.network_info || "unknown-network").trim();

        const knownLogin = await env.DB.prepare(
          `SELECT id, terms_accepted FROM user_logins WHERE device_id = ? OR ip_address = ? LIMIT 1`
        )
          .bind(deviceId, clientIp)
          .first();

        const knownForm = await env.DB.prepare(
          `SELECT id FROM form_u3 WHERE device_id = ? OR ip_address = ? LIMIT 1`
        )
          .bind(deviceId, clientIp)
          .first();

        if (knownLogin || knownForm) {
          return Response.json({
            recognized: true,
            goToStep7: true,
            message: "System recognized your device/connection. Jumping directly to Step 7 (Main Diagnosed)."
          });
        }

        return Response.json({
          recognized: false,
          goToStep7: false,
          network_info: networkInfo,
          message: "New device/connection detected. Please complete Step 6 Terms & Conditions."
        });
      } catch (err) {
        return Response.json(
          { error: "System check failed", details: err.message },
          { status: 500 }
        );
      }
    }

    // 2. Save Step 6 agreement & bind device/IP permanently so future visits go straight to Step 7
    if (url.pathname === "/api/step6-accept" && request.method === "POST") {
      try {
        const body = await request.json().catch(() => ({}));
        const clientIp =
          request.headers.get("CF-Connecting-IP") ||
          request.headers.get("X-Forwarded-For") ||
          "unknown-ip";
        const deviceId = String(body.device_id || "").trim();
        const networkInfo = String(body.network_info || "unknown-network").trim();

        if (!deviceId) {
          return Response.json({ error: "Missing device_id" }, { status: 400 });
        }

        const existing = await env.DB.prepare(
          `SELECT id FROM user_logins WHERE device_id = ? OR ip_address = ? LIMIT 1`
        )
          .bind(deviceId, clientIp)
          .first();

        if (existing) {
          await env.DB.prepare(
            `UPDATE user_logins
             SET google_locked = 1, terms_accepted = 1, terms_accepted_at = CURRENT_TIMESTAMP, network_info = ?, updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`
          )
            .bind(networkInfo, existing.id)
            .run();
        } else {
          const syntheticSub = `sys:${deviceId}`;
          const syntheticEmail = `${deviceId.slice(0, 12)}@system.learningpath.local`;
          await env.DB.prepare(
            `INSERT INTO user_logins (
              google_sub, google_email, google_name, device_id, ip_address, network_info,
              google_locked, terms_accepted, terms_accepted_at, form_completed
            ) VALUES (?, ?, 'System Verified User', ?, ?, ?, 1, 1, CURRENT_TIMESTAMP, 1)`
          )
            .bind(syntheticSub, syntheticEmail, deviceId, clientIp, networkInfo)
            .run();
        }

        return Response.json({
          success: true,
          goToStep7: true,
          message: "Step 6 accepted. Entering Step 7 (Main Diagnosed)."
        });
      } catch (err) {
        return Response.json(
          { error: "Failed to save Step 6 acceptance", details: err.message },
          { status: 500 }
        );
      }
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response("Not found", { status: 404 });
  }
};
