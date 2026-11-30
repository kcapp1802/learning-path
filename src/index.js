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

    // Start real Google OAuth login
    if (url.pathname === "/auth/google/start") {
      if (!env.GOOGLE_CLIENT_ID) {
        return new Response("GOOGLE_CLIENT_ID is not configured", { status: 500 });
      }
      const redirectUri = `${url.origin}/auth/google/callback`;
      const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      authUrl.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
      authUrl.searchParams.set("redirect_uri", redirectUri);
      authUrl.searchParams.set("response_type", "code");
      authUrl.searchParams.set("scope", "openid email profile");
      authUrl.searchParams.set("prompt", "select_account");
      return Response.redirect(authUrl.toString(), 302);
    }

    // Google OAuth callback
    if (url.pathname === "/auth/google/callback") {
      const code = url.searchParams.get("code");
      if (!code) {
        return new Response("Missing Google auth code", { status: 400 });
      }

      const redirectUri = `${url.origin}/auth/google/callback`;
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: env.GOOGLE_CLIENT_ID,
          client_secret: env.GOOGLE_CLIENT_SECRET,
          redirect_uri: redirectUri,
          grant_type: "authorization_code"
        })
      });

      const tokenData = await tokenRes.json();
      if (!tokenData.access_token) {
        return Response.json({ error: "Google token exchange failed" }, { status: 401 });
      }

      const profileRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
        headers: { Authorization: `Bearer ${tokenData.access_token}` }
      });
      const googleUser = await profileRes.json();

      const encoded = btoa(
        unescape(
          encodeURIComponent(
            JSON.stringify({
              sub: googleUser.sub,
              email: googleUser.email,
              name: googleUser.name || ""
            })
          )
        )
      );

      return Response.redirect(
        `${url.origin}/?google_auth=${encodeURIComponent(encoded)}`,
        302
      );
    }

    // Smart login check + permanent Google lock
    if (url.pathname === "/api/login-check" && request.method === "POST") {
      try {
        const body = await request.json();
        const clientIp =
          request.headers.get("CF-Connecting-IP") ||
          request.headers.get("X-Forwarded-For") ||
          "unknown-ip";

        const googleSub = String(body.google_sub || "").trim();
        const googleEmail = String(body.google_email || "").trim();
        const googleName = String(body.google_name || "").trim();
        const optionalEmail = body.optional_email ? String(body.optional_email).trim() : null;
        const facebookHandle = body.facebook_handle ? String(body.facebook_handle).trim() : null;
        const whatsappNumber = body.whatsapp_number ? String(body.whatsapp_number).trim() : null;
        const mobileNumber = body.mobile_number ? String(body.mobile_number).trim() : null;
        const deviceId = String(body.device_id || "").trim();
        const networkInfo = String(body.network_info || "unknown-network").trim();

        if (!googleSub || !googleEmail) {
          return Response.json(
            { error: "Google login is required" },
            { status: 400 }
          );
        }

        const existingForDeviceOrIp = await env.DB.prepare(
          `SELECT id, google_sub, google_email, google_locked, form_completed FROM user_logins WHERE ip_address = ? OR device_id = ? LIMIT 1`
        )
          .bind(clientIp, deviceId)
          .first();

        if (
          existingForDeviceOrIp &&
          Number(existingForDeviceOrIp.google_locked) === 1 &&
          existingForDeviceOrIp.google_sub !== googleSub
        ) {
          return Response.json(
            {
              error: "google_account_locked",
              message: `This device/IP is permanently bound to ${existingForDeviceOrIp.google_email} and cannot be changed to another Google account.`
            },
            { status: 409 }
          );
        }

        const exactSameIpAndGoogle = await env.DB.prepare(
          `SELECT id, form_completed FROM user_logins WHERE google_sub = ? AND ip_address = ? LIMIT 1`
        )
          .bind(googleSub, clientIp)
          .first();

        if (exactSameIpAndGoogle && Number(exactSameIpAndGoogle.form_completed) === 1) {
          await env.DB.prepare(
            `UPDATE user_logins SET optional_email = ?, facebook_handle = ?, whatsapp_number = ?, mobile_number = ?, device_id = ?, network_info = ?, google_locked = 1, updated_at = CURRENT_TIMESTAMP WHERE id = ?`
          )
            .bind(
              optionalEmail,
              facebookHandle,
              whatsappNumber,
              mobileNumber,
              deviceId,
              networkInfo,
              exactSameIpAndGoogle.id
            )
            .run();

          return Response.json({
            skipForm: true,
            mode: "returning_same_ip_google",
            message: "Matched your permanently saved Google account and IP address. Skipping form and entering Step 7 (Main Diagnosed)."
          });
        }

        const anyMatch = await env.DB.prepare(
          `SELECT id, google_sub, ip_address, device_id, network_info, form_completed FROM user_logins WHERE google_sub = ? OR ip_address = ? OR device_id = ? LIMIT 1`
        )
          .bind(googleSub, clientIp, deviceId)
          .first();

        await env.DB.prepare(
          `INSERT INTO user_logins (
            google_sub, google_email, google_name, optional_email, facebook_handle, whatsapp_number,
            mobile_number, device_id, ip_address, network_info, google_locked, form_completed
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0)
          ON CONFLICT(google_sub) DO UPDATE SET
            google_email = excluded.google_email,
            google_name = excluded.google_name,
            optional_email = excluded.optional_email,
            facebook_handle = excluded.facebook_handle,
            whatsapp_number = excluded.whatsapp_number,
            mobile_number = excluded.mobile_number,
            device_id = excluded.device_id,
            ip_address = excluded.ip_address,
            network_info = excluded.network_info,
            google_locked = 1,
            updated_at = CURRENT_TIMESTAMP`
        )
          .bind(
            googleSub,
            googleEmail,
            googleName,
            optionalEmail,
            facebookHandle,
            whatsappNumber,
            mobileNumber,
            deviceId,
            clientIp,
            networkInfo
          )
          .run();

        if (anyMatch && Number(anyMatch.form_completed) === 1) {
          return Response.json({
            skipForm: false,
            mode: "partial_match_verify",
            message: "Previous record detected on a different IP/device. Please complete Step 6 Terms & Conditions."
          });
        }

        return Response.json({
          skipForm: false,
          mode: "first_time_new_user",
          message: "Google login permanently saved. Accept Step 6 Terms & Conditions to continue."
        });
      } catch (err) {
        return Response.json(
          { error: "Login check failed", details: err.message },
          { status: 500 }
        );
      }
    }

    // System recognition check: if detected by device_id or IP, skip straight to Step 7
    if (url.pathname === "/api/system-check" && request.method === "POST") {
      try {
        const body = await request.json().catch(() => ({}));
        const clientIp =
          request.headers.get("CF-Connecting-IP") ||
          request.headers.get("X-Forwarded-For") ||
          "unknown-ip";
        const deviceId = String(body.device_id || "").trim();
        const networkInfo = String(body.network_info || "unknown-network").trim();
        const googleSub = body.google_sub ? String(body.google_sub).trim() : null;

        const knownLogin = googleSub
          ? await env.DB.prepare(
              `SELECT id, google_email, google_name, terms_accepted FROM user_logins WHERE google_sub = ? OR device_id = ? OR ip_address = ? LIMIT 1`
            )
              .bind(googleSub, deviceId, clientIp)
              .first()
          : await env.DB.prepare(
              `SELECT id, google_email, google_name, terms_accepted FROM user_logins WHERE device_id = ? OR ip_address = ? LIMIT 1`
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
            google_email: knownLogin?.google_email || null,
            google_name: knownLogin?.google_name || null,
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

    // Save Step 6 agreement & bind device/IP permanently so future visits go straight to Step 7
    if (url.pathname === "/api/step6-accept" && request.method === "POST") {
      try {
        const body = await request.json().catch(() => ({}));
        const clientIp =
          request.headers.get("CF-Connecting-IP") ||
          request.headers.get("X-Forwarded-For") ||
          "unknown-ip";
        const deviceId = String(body.device_id || "").trim();
        const networkInfo = String(body.network_info || "unknown-network").trim();
        const googleSub = body.google_sub ? String(body.google_sub).trim() : null;

        if (!deviceId) {
          return Response.json({ error: "Missing device_id" }, { status: 400 });
        }

        const existing = googleSub
          ? await env.DB.prepare(
              `SELECT id FROM user_logins WHERE google_sub = ? OR device_id = ? OR ip_address = ? LIMIT 1`
            )
              .bind(googleSub, deviceId, clientIp)
              .first()
          : await env.DB.prepare(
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

    // Public Chat: fetch recent messages
    if (url.pathname === "/api/public-chat" && request.method === "GET") {
      try {
        if (!env.DB) {
          return Response.json(
            { error: "D1 binding DB is missing", details: "Check wrangler.json d1_databases binding named DB." },
            { status: 500 }
          );
        }

        const rows = await env.DB.prepare(
          `SELECT id, sender_name, sender_email, message, created_at
           FROM public_chat_messages
           ORDER BY id DESC
           LIMIT 50`
        ).all();

        const messages = Array.isArray(rows?.results) ? rows.results.reverse() : [];
        return Response.json({ messages });
      } catch (err) {
        return Response.json(
          { error: "Failed to load public chat", details: err?.message || String(err) },
          { status: 500 }
        );
      }
    }

    // Public Chat: post a new message
    if (url.pathname === "/api/public-chat" && request.method === "POST") {
      try {
        if (!env.DB) {
          return Response.json(
            { error: "D1 binding DB is missing", details: "Check wrangler.json d1_databases binding named DB." },
            { status: 500 }
          );
        }

        const body = await request.json().catch(() => ({}));
        const message = String(body.message || "").trim();
        const deviceId = String(body.device_id || "").trim();
        const senderEmail = body.sender_email ? String(body.sender_email).trim() : null;
        let senderName = body.sender_name ? String(body.sender_name).trim() : "";

        if (!message) {
          return Response.json({ error: "Message cannot be empty" }, { status: 400 });
        }

        if (message.length > 500) {
          return Response.json({ error: "Message exceeds 500 characters" }, { status: 400 });
        }

        if (!senderName) {
          senderName = senderEmail
            ? senderEmail.split("@")[0]
            : deviceId
              ? `User-${deviceId.slice(0, 6)}`
              : "Guest";
        }

        const insertRes = await env.DB.prepare(
          `INSERT INTO public_chat_messages (sender_name, sender_email, device_id, message)
           VALUES (?, ?, ?, ?)`
        )
          .bind(senderName.slice(0, 60), senderEmail, deviceId || null, message)
          .run();

        const created = insertRes.meta?.last_row_id
          ? await env.DB.prepare(
              `SELECT id, sender_name, sender_email, message, created_at
               FROM public_chat_messages WHERE id = ? LIMIT 1`
            )
              .bind(insertRes.meta.last_row_id)
              .first()
          : {
              id: Date.now(),
              sender_name: senderName,
              sender_email: senderEmail,
              message,
              created_at: new Date().toISOString()
            };

        return Response.json({ success: true, message: created }, { status: 201 });
      } catch (err) {
        return Response.json(
          { error: "Failed to send public chat message", details: err?.message || String(err) },
          { status: 500 }
        );
      }
    }

    // Google-account-linked past chat history for Nugr
    if (url.pathname === "/api/nugr-history" && request.method === "GET") {
      try {
        if (!env.DB) {
          return Response.json({ error: "D1 binding DB is missing" }, { status: 500 });
        }

        const googleSub = String(url.searchParams.get("google_sub") || "").trim();
        const googleEmail = String(url.searchParams.get("google_email") || "").trim().toLowerCase();
        const deviceId = String(url.searchParams.get("device_id") || "").trim();

        const accountKey = googleSub
          ? `google:${googleSub}`
          : googleEmail
            ? `email:${googleEmail}`
            : deviceId
              ? `device:${deviceId}`
              : "guest:default";

        const rows = await env.DB.prepare(
          `SELECT id, account_key, google_sub, google_email, role, content, created_at
           FROM nugr_chat_history
           WHERE account_key = ?
           ORDER BY id ASC
           LIMIT 100`
        )
          .bind(accountKey)
          .all();

        return Response.json({
          accountKey,
          messages: Array.isArray(rows?.results) ? rows.results : []
        });
      } catch (err) {
        return Response.json(
          { error: "Failed to load past chat history", details: err?.message || String(err) },
          { status: 500 }
        );
      }
    }

    if (url.pathname === "/api/nugr-history" && request.method === "POST") {
      try {
        if (!env.DB) {
          return Response.json({ error: "D1 binding DB is missing" }, { status: 500 });
        }

        const body = await request.json().catch(() => ({}));
        const role = body.role === "assistant" ? "assistant" : "user";
        const content = String(body.content || "").trim();
        const googleSub = body.google_sub ? String(body.google_sub).trim() : null;
        const googleEmail = body.google_email ? String(body.google_email).trim().toLowerCase() : null;
        const deviceId = body.device_id ? String(body.device_id).trim() : null;

        if (!content) {
          return Response.json({ error: "Missing message content" }, { status: 400 });
        }

        const accountKey = googleSub
          ? `google:${googleSub}`
          : googleEmail
            ? `email:${googleEmail}`
            : deviceId
              ? `device:${deviceId}`
              : "guest:default";

        await env.DB.prepare(
          `INSERT INTO nugr_chat_history (account_key, google_sub, google_email, device_id, role, content)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
          .bind(accountKey, googleSub, googleEmail, deviceId, role, content.slice(0, 4000))
          .run();

        return Response.json({ success: true, accountKey });
      } catch (err) {
        return Response.json(
          { error: "Failed to save past chat history", details: err?.message || String(err) },
          { status: 500 }
        );
      }
    }

    // Live server & personal info context for Nugr AI (untouched)
    if (url.pathname === "/api/nugr-context" && request.method === "POST") {
      try {
        const body = await request.json().catch(() => ({}));
        const clientIp =
          request.headers.get("CF-Connecting-IP") ||
          request.headers.get("X-Forwarded-For") ||
          "unknown-ip";
        const deviceId = String(body.device_id || "").trim();
        const googleSub = body.google_sub ? String(body.google_sub).trim() : null;

        const loginRow = googleSub
          ? await env.DB.prepare(
              `SELECT google_email, google_name, optional_email, facebook_handle, whatsapp_number, mobile_number, device_id, ip_address, network_info, google_locked, terms_accepted, form_completed, created_at
               FROM user_logins WHERE google_sub = ? OR device_id = ? OR ip_address = ? LIMIT 1`
            )
              .bind(googleSub, deviceId, clientIp)
              .first()
          : await env.DB.prepare(
              `SELECT google_email, google_name, optional_email, facebook_handle, whatsapp_number, mobile_number, device_id, ip_address, network_info, google_locked, terms_accepted, form_completed, created_at
               FROM user_logins WHERE device_id = ? OR ip_address = ? LIMIT 1`
            )
              .bind(deviceId, clientIp)
              .first();

        const formRow = await env.DB.prepare(
          `SELECT sweet_name, institution_type, institution_category, school_section, college_section, father_name, mother_name, profile_parent_choice, subject_liking, finding_us, entered_age, dob, description, created_at
           FROM form_u3 WHERE device_id = ? OR ip_address = ? LIMIT 1`
        )
          .bind(deviceId, clientIp)
          .first();

        return Response.json({
          liveServer: {
            ipAddress: clientIp,
            deviceId,
            matchedLoginRecord: Boolean(loginRow),
            matchedFormRecord: Boolean(formRow)
          },
          personalInfo: {
            login: loginRow || null,
            profileForm: formRow || null
          }
        });
      } catch (err) {
        return Response.json(
          { error: "Failed to load Nugr live context", details: err.message },
          { status: 500 }
        );
      }
    }

    // Live Nugr AI chat on the Cloudflare Worker using @cf/google/gemma-4-26b-a4b-it + D1/browser context (untouched)
    if (url.pathname === "/api/nugr-chat" && request.method === "POST") {
      try {
        const body = await request.json().catch(() => ({}));
        const question = String(body.question || "").trim();
        const history = Array.isArray(body.history) ? body.history.slice(-8) : [];
        const clientIp =
          request.headers.get("CF-Connecting-IP") ||
          request.headers.get("X-Forwarded-For") ||
          "unknown-ip";
        const deviceId = String(body.device_id || "").trim();
        const googleSub = body.google_sub ? String(body.google_sub).trim() : null;
        const browserContext = body.browser_context || {};

        if (!question) {
          return Response.json({ error: "Missing question" }, { status: 400 });
        }

        if (!env.AI || typeof env.AI.run !== "function") {
          return Response.json(
            {
              error: "ai_binding_missing",
              message: "Workers AI binding (env.AI) is not attached to this Worker yet."
            },
            { status: 503 }
          );
        }

        const loginRow = googleSub
          ? await env.DB.prepare(
              `SELECT google_email, google_name, optional_email, facebook_handle, whatsapp_number, mobile_number, device_id, ip_address, network_info, google_locked, terms_accepted, form_completed, created_at
               FROM user_logins WHERE google_sub = ? OR device_id = ? OR ip_address = ? LIMIT 1`
            )
              .bind(googleSub, deviceId, clientIp)
              .first()
          : await env.DB.prepare(
              `SELECT google_email, google_name, optional_email, facebook_handle, whatsapp_number, mobile_number, device_id, ip_address, network_info, google_locked, terms_accepted, form_completed, created_at
               FROM user_logins WHERE device_id = ? OR ip_address = ? LIMIT 1`
            )
              .bind(deviceId, clientIp)
              .first();

        const formRow = await env.DB.prepare(
          `SELECT sweet_name, institution_type, institution_category, school_section, college_section, father_name, mother_name, profile_parent_choice, subject_liking, finding_us, entered_age, dob, description, created_at
           FROM form_u3 WHERE device_id = ? OR ip_address = ? LIMIT 1`
        )
          .bind(deviceId, clientIp)
          .first();

        const now = new Date();
        const istTime = now.toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
          weekday: "long",
          year: "numeric",
          month: "long",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: true
        });

        const liveContext = {
          currentStep: "Step 7 — Main Diagnosed",
          serverTimeUTC: now.toISOString(),
          serverTimeIST: istTime,
          ipAddress: clientIp,
          deviceId,
          browserContext,
          login: loginRow || null,
          profileForm: formRow || null
        };

        const messages = [
          {
            role: "system",
            content:
              `You are Nugr, a helpful and friendly conversational AI assistant inside Learning Path on Step 7 (Main Diagnosed). Always give a direct, clear answer to the user's message. Use Live Context when asked about the current date/time, IP, device, connection, or saved profile.\n\nLive Context:\n${JSON.stringify(liveContext)}`
          },
          ...history
            .filter(m => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
            .map(m => ({ role: m.role, content: m.content.slice(0, 800) })),
          {
            role: "user",
            content: question
          }
        ];

        const aiResp = await env.AI.run("@cf/google/gemma-4-26b-a4b-it", {
          messages,
          max_tokens: 1200,
          temperature: 0.7
        });

        const extractContent = val => {
          if (typeof val === "string") return val;
          if (Array.isArray(val)) {
            return val
              .map(part => {
                if (typeof part === "string") return part;
                if (part && typeof part === "object") {
                  return part.text || part.content || "";
                }
                return "";
              })
              .join("");
          }
          return "";
        };

        const choiceList = Array.isArray(aiResp?.choices) ? aiResp.choices : [];
        const choiceText = choiceList
          .map(c => {
            const msg = c?.message || {};
            return (
              extractContent(msg.content) ||
              extractContent(msg.reasoning_content) ||
              extractContent(msg.reasoning) ||
              extractContent(msg.text) ||
              extractContent(c?.text) ||
              ""
            );
          })
          .join("");

        const candidateText = Array.isArray(aiResp?.candidates)
          ? aiResp.candidates
              .map(cand =>
                Array.isArray(cand?.content?.parts)
                  ? cand.content.parts.map(p => p?.text || "").join("")
                  : cand?.content?.text || cand?.text || ""
              )
              .join("")
          : "";

        const outputText = Array.isArray(aiResp?.output)
          ? aiResp.output
              .map(item =>
                Array.isArray(item?.content)
                  ? item.content.map(c => c?.text || "").join("")
                  : item?.text || ""
              )
              .join("")
          : "";

        const replyText =
          typeof aiResp === "string"
            ? aiResp.trim()
            : String(
                choiceText ||
                  aiResp?.response ||
                  aiResp?.output_text ||
                  aiResp?.result?.response ||
                  candidateText ||
                  outputText ||
                  aiResp?.text ||
                  ""
              ).trim();

        if (!replyText) {
          return Response.json({
            reply: `I am here on Step 7! Current server time (IST): ${istTime}. Ask me another question if you need anything else.`,
            source: "workers-ai-fallback"
          });
        }

        return Response.json({
          reply: replyText,
          source: "workers-ai"
        });
      } catch (err) {
        return Response.json(
          {
            error: "workers_ai_error",
            message: err?.message || "Failed to generate reply from Workers AI."
          },
          { status: 500 }
        );
      }
    }

    // Form U3 submission with anti-fraud check
    if (url.pathname === "/api/form-u3" && request.method === "POST") {
      try {
        const data = await request.json();
        const clientIp =
          request.headers.get("CF-Connecting-IP") ||
          request.headers.get("X-Forwarded-For") ||
          "unknown-ip";

        const deviceId = String(data.device_id || "").trim();
        const networkInfo = String(data.network_info || "unknown-network").trim();
        const googleSub = data.google_sub ? String(data.google_sub).trim() : null;

        if (!deviceId) {
          return Response.json({ error: "Missing device_id" }, { status: 400 });
        }

        const existing = await env.DB.prepare(
          `SELECT id FROM form_u3 WHERE device_id = ? OR ip_address = ? LIMIT 1`
        )
          .bind(deviceId, clientIp)
          .first();

        if (existing) {
          return Response.json(
            {
              error: "duplicate_account",
              message:
                "An account is already registered on this device or IP address. Multiple accounts are not allowed."
            },
            { status: 409 }
          );
        }

        const requiredFields = [
          "sweet_name",
          "institution_type",
          "institution_category",
          "father_name",
          "mother_name",
          "profile_parent_choice",
          "subject_liking",
          "finding_us",
          "entered_age",
          "dob",
          "description"
        ];

        for (const field of requiredFields) {
          if (
            data[field] === undefined ||
            data[field] === null ||
            String(data[field]).trim() === ""
          ) {
            return Response.json({ error: `Missing field: ${field}` }, { status: 400 });
          }
        }

        const wordCount = String(data.description)
          .trim()
          .split(/\s+/)
          .filter(Boolean).length;
        if (wordCount > 200) {
          return Response.json(
            { error: "Description exceeds 200 words" },
            { status: 400 }
          );
        }

        const schoolSection =
          data.institution_type === "School"
            ? data.school_section
              ? String(data.school_section).trim()
              : null
            : null;

        const collegeSection =
          data.institution_type === "College"
            ? data.college_section
              ? String(data.college_section).trim()
              : null
            : null;

        const result = await env.DB.prepare(
          `INSERT INTO form_u3 (
            sweet_name,
            institution_type,
            institution_category,
            school_section,
            college_section,
            father_name,
            mother_name,
            profile_parent_choice,
            subject_liking,
            finding_us,
            entered_age,
            dob,
            description,
            device_id,
            ip_address,
            network_info
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            String(data.sweet_name).trim(),
            String(data.institution_type).trim(),
            String(data.institution_category).trim(),
            schoolSection,
            collegeSection,
            String(data.father_name).trim(),
            String(data.mother_name).trim(),
            String(data.profile_parent_choice).trim(),
            String(data.subject_liking).trim(),
            String(data.finding_us).trim(),
            Number(data.entered_age),
            String(data.dob).trim(),
            String(data.description).trim(),
            deviceId,
            clientIp,
            networkInfo
          )
          .run();

        if (googleSub) {
          await env.DB.prepare(
            `UPDATE user_logins SET form_completed = 1, updated_at = CURRENT_TIMESTAMP WHERE google_sub = ?`
          )
            .bind(googleSub)
            .run();
        }

        return Response.json(
          { success: true, id: result.meta?.last_row_id ?? null },
          { status: 201 }
        );
      } catch (err) {
        const msg = String(err.message || "");
        if (msg.includes("UNIQUE constraint failed")) {
          return Response.json(
            {
              error: "duplicate_account",
              message:
                "An account is already registered on this device or IP address."
            },
            { status: 409 }
          );
        }
        return Response.json(
          { error: "Failed to save to D1", details: err.message },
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
