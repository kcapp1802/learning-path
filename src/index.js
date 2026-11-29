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

    // Live server & personal info context for Nugr AI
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

    // Live Nugr AI chat on the Cloudflare Worker using @cf/google/gemma-4-26b-a4b-it + D1/browser context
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
        const serverTimeIst = now.toLocaleString("en-IN", {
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
          serverTimeUtc: now.toISOString(),
          serverTimeIst,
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
              `You are Nugr, a helpful conversational AI assistant inside Learning Path on Step 7 (Main Diagnosed). Always give a direct, helpful text response. Answer general questions, chat naturally, help with steps/problems, and use Live Context when asked about time/date, IP, device, connection, or saved profile.\n\nLive Context:\n${JSON.stringify(liveContext)}`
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

        function extractContentValue(val) {
          if (!val) return "";
          if (typeof val === "string") return val;
          if (Array.isArray(val)) {
            return val.map(part => extractContentValue(part)).join("");
          }
          if (typeof val === "object") {
            return String(
              val.text ||
                val.content ||
                val.value ||
                val.reasoning_content ||
                val.reasoning ||
                ""
            );
          }
          return "";
        }

        const firstChoice = Array.isArray(aiResp?.choices) ? aiResp.choices[0] : null;
        const choiceMsg = firstChoice?.message || {};
        const choiceText = [
          extractContentValue(choiceMsg.content),
          extractContentValue(firstChoice?.text),
          extractContentValue(choiceMsg.reasoning_content),
          extractContentValue(choiceMsg.reasoning)
        ]
          .filter(Boolean)
          .join("\n")
          .trim();

        const candidateText = Array.isArray(aiResp?.candidates)
          ? aiResp.candidates
              .map(cand =>
                Array.isArray(cand?.content?.parts)
                  ? cand.content.parts.map(p => p?.text || "").join("")
                  : extractContentValue(cand?.content || cand?.text)
              )
              .join("")
              .trim()
          : "";

        const outputText = Array.isArray(aiResp?.output)
          ? aiResp.output
              .map(item =>
                Array.isArray(item?.content)
                  ? item.content.map(c => c?.text || "").join("")
                  : extractContentValue(item?.text || item?.content)
              )
              .join("")
              .trim()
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
          return Response.json(
            {
              error: "empty_ai_response",
              message: "Nugr didn't get text back from the model on that try. Please send your message again."
            },
            { status: 502 }
          );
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

    // Public Chat: fetch messages (kept for 3 hours) + active top highlights (30 seconds)
    if (url.pathname === "/api/public-chat" && request.method === "GET") {
      try {
        const nowSec = Math.floor(Date.now() / 1000);

        // Clean up expired highlights and expired 3-hour messages
        await env.DB.prepare(`DELETE FROM public_chat_highlights WHERE expires_at_epoch <= ?`)
          .bind(nowSec)
          .run();
        await env.DB.prepare(
          `DELETE FROM public_chat_reactions WHERE message_id IN (SELECT id FROM public_chat_messages WHERE expires_at_epoch <= ?)`
        )
          .bind(nowSec)
          .run();
        await env.DB.prepare(`DELETE FROM public_chat_messages WHERE expires_at_epoch <= ?`)
          .bind(nowSec)
          .run();

        const msgRows = await env.DB.prepare(
          `SELECT id, sender_name, sender_sub, device_id, message_text, created_at_epoch, expires_at_epoch
           FROM public_chat_messages
           WHERE expires_at_epoch > ?
           ORDER BY id ASC
           LIMIT 200`
        )
          .bind(nowSec)
          .all();

        const messages = msgRows?.results || [];
        const reactionsByMsg = {};

        if (messages.length > 0) {
          const ids = messages.map(m => Number(m.id)).filter(n => Number.isFinite(n));
          const placeholders = ids.map(() => "?").join(",");
          const reactRows = await env.DB.prepare(
            `SELECT message_id, reaction_key, reaction_count
             FROM public_chat_reactions
             WHERE message_id IN (${placeholders})`
          )
            .bind(...ids)
            .all();

          for (const r of reactRows?.results || []) {
            const mId = String(r.message_id);
            if (!reactionsByMsg[mId]) reactionsByMsg[mId] = {};
            reactionsByMsg[mId][r.reaction_key] = Number(r.reaction_count || 0);
          }
        }

        const highlightRows = await env.DB.prepare(
          `SELECT id, message_id, sender_name, highlight_text, chase_mode, created_at_epoch, expires_at_epoch
           FROM public_chat_highlights
           WHERE expires_at_epoch > ?
           ORDER BY id DESC
           LIMIT 5`
        )
          .bind(nowSec)
          .all();

        const enrichedMessages = messages.map(m => ({
          id: m.id,
          sender_name: m.sender_name,
          message_text: m.message_text,
          created_at_epoch: m.created_at_epoch,
          expires_at_epoch: m.expires_at_epoch,
          remaining_seconds: Math.max(0, Number(m.expires_at_epoch) - nowSec),
          reactions: reactionsByMsg[String(m.id)] || {}
        }));

        const highlights = (highlightRows?.results || []).map(h => ({
          id: h.id,
          message_id: h.message_id,
          sender_name: h.sender_name,
          highlight_text: h.highlight_text,
          chase_mode: Number(h.chase_mode) === 1,
          created_at_epoch: h.created_at_epoch,
          expires_at_epoch: h.expires_at_epoch,
          remaining_seconds: Math.max(0, Number(h.expires_at_epoch) - nowSec)
        }));

        return Response.json({
          server_now_epoch: nowSec,
          messages: enrichedMessages,
          highlights
        });
      } catch (err) {
        return Response.json(
          { error: "public_chat_load_failed", message: err?.message || "Failed to load public chat." },
          { status: 500 }
        );
      }
    }

    // Public Chat: send a message saved for 3 hours (10,800 seconds)
    if (url.pathname === "/api/public-chat/send" && request.method === "POST") {
      try {
        const body = await request.json().catch(() => ({}));
        const messageText = String(body.message_text || "").trim();
        const senderName = String(body.sender_name || "Learner").trim().slice(0, 40) || "Learner";
        const senderSub = body.sender_sub ? String(body.sender_sub).trim().slice(0, 120) : null;
        const deviceId = String(body.device_id || "").trim().slice(0, 120);

        if (!messageText) {
          return Response.json({ error: "empty_message", message: "Please enter a message." }, { status: 400 });
        }

        if (messageText.length > 600) {
          return Response.json(
            { error: "message_too_long", message: "Message must be 600 characters or fewer." },
            { status: 400 }
          );
        }

        const nowSec = Math.floor(Date.now() / 1000);
        const expiresAtSec = nowSec + 3 * 60 * 60; // 3 hours

        const ins = await env.DB.prepare(
          `INSERT INTO public_chat_messages (
            sender_name, sender_sub, device_id, message_text, created_at_epoch, expires_at_epoch
          ) VALUES (?, ?, ?, ?, ?, ?)`
        )
          .bind(senderName, senderSub, deviceId, messageText, nowSec, expiresAtSec)
          .run();

        return Response.json(
          {
            success: true,
            message: {
              id: ins.meta?.last_row_id ?? null,
              sender_name: senderName,
              message_text: messageText,
              created_at_epoch: nowSec,
              expires_at_epoch: expiresAtSec,
              remaining_seconds: 10800,
              reactions: {}
            }
          },
          { status: 201 }
        );
      } catch (err) {
        return Response.json(
          { error: "public_chat_send_failed", message: err?.message || "Failed to send message." },
          { status: 500 }
        );
      }
    }

    // Public Chat: add/increment unlimited reactions on a message
    if (url.pathname === "/api/public-chat/react" && request.method === "POST") {
      try {
        const body = await request.json().catch(() => ({}));
        const messageId = Number(body.message_id);
        const reactionKey = String(body.reaction || "").trim().slice(0, 24);

        if (!Number.isInteger(messageId) || messageId <= 0 || !reactionKey) {
          return Response.json(
            { error: "invalid_reaction", message: "Valid message_id and reaction are required." },
            { status: 400 }
          );
        }

        const nowSec = Math.floor(Date.now() / 1000);
        const msg = await env.DB.prepare(
          `SELECT id FROM public_chat_messages WHERE id = ? AND expires_at_epoch > ? LIMIT 1`
        )
          .bind(messageId, nowSec)
          .first();

        if (!msg) {
          return Response.json(
            { error: "message_not_found", message: "Message not found or expired." },
            { status: 404 }
          );
        }

        await env.DB.prepare(
          `INSERT INTO public_chat_reactions (message_id, reaction_key, reaction_count)
           VALUES (?, ?, 1)
           ON CONFLICT(message_id, reaction_key) DO UPDATE SET
             reaction_count = reaction_count + 1`
        )
          .bind(messageId, reactionKey)
          .run();

        const reactRows = await env.DB.prepare(
          `SELECT reaction_key, reaction_count FROM public_chat_reactions WHERE message_id = ?`
        )
          .bind(messageId)
          .all();

        const reactions = {};
        for (const r of reactRows?.results || []) {
          reactions[r.reaction_key] = Number(r.reaction_count || 0);
        }

        return Response.json({
          success: true,
          message_id: messageId,
          reactions
        });
      } catch (err) {
        return Response.json(
          { error: "public_chat_react_failed", message: err?.message || "Failed to add reaction." },
          { status: 500 }
        );
      }
    }

    // Public Chat: trigger 30-second top highlight / chasing giggled banner
    if (url.pathname === "/api/public-chat/highlight" && request.method === "POST") {
      try {
        const body = await request.json().catch(() => ({}));
        const messageId = body.message_id ? Number(body.message_id) : null;
        const senderName = String(body.sender_name || "Learner").trim().slice(0, 40) || "Learner";
        let highlightText = String(body.highlight_text || "").trim().slice(0, 240);
        const chaseMode = body.chase_mode === false ? 0 : 1;

        const nowSec = Math.floor(Date.now() / 1000);
        const expiresAtSec = nowSec + 30; // stays on top for 30 seconds, then auto-removes

        if (!highlightText && messageId && Number.isInteger(messageId) && messageId > 0) {
          const foundMsg = await env.DB.prepare(
            `SELECT sender_name, message_text FROM public_chat_messages WHERE id = ? LIMIT 1`
          )
            .bind(messageId)
            .first();
          if (foundMsg) {
            highlightText = `${foundMsg.sender_name}: ${foundMsg.message_text}`.slice(0, 240);
          }
        }

        if (!highlightText) {
          highlightText = `${senderName} is giggling & highlighting the chat!`;
        }

        const ins = await env.DB.prepare(
          `INSERT INTO public_chat_highlights (
            message_id, sender_name, highlight_text, chase_mode, created_at_epoch, expires_at_epoch
          ) VALUES (?, ?, ?, ?, ?, ?)`
        )
          .bind(
            Number.isInteger(messageId) && messageId > 0 ? messageId : null,
            senderName,
            highlightText,
            chaseMode,
            nowSec,
            expiresAtSec
          )
          .run();

        return Response.json(
          {
            success: true,
            highlight: {
              id: ins.meta?.last_row_id ?? null,
              message_id: Number.isInteger(messageId) && messageId > 0 ? messageId : null,
              sender_name: senderName,
              highlight_text: highlightText,
              chase_mode: Boolean(chaseMode),
              created_at_epoch: nowSec,
              expires_at_epoch: expiresAtSec,
              remaining_seconds: 30
            }
          },
          { status: 201 }
        );
      } catch (err) {
        return Response.json(
          { error: "public_chat_highlight_failed", message: err?.message || "Failed to highlight message." },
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
