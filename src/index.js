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

    // Public Chat endpoints (GET recent messages, POST new message)
    if (url.pathname === "/api/public-chat") {
      try {
        await env.DB.prepare(
          `CREATE TABLE IF NOT EXISTS public_chat (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            sender TEXT NOT NULL,
            message TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
          )`
        ).run();

        if (request.method === "GET") {
          const rows = await env.DB.prepare(
            `SELECT id, sender, message, created_at FROM public_chat ORDER BY id DESC LIMIT 50`
          ).all();
          const messages = Array.isArray(rows?.results) ? rows.results.reverse() : [];
          return Response.json({ messages });
        }

        if (request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const message = String(body.message || "").trim();
          const rawSender = String(body.sender || "").trim();
          const sender = (rawSender || "Member").slice(0, 50);

          if (!message) {
            return Response.json({ error: "Message cannot be empty" }, { status: 400 });
          }
          if (message.length > 600) {
            return Response.json({ error: "Message is too long (max 600 chars)" }, { status: 400 });
          }

          await env.DB.prepare(
            `INSERT INTO public_chat (sender, message) VALUES (?, ?)`
          )
            .bind(sender, message)
            .run();

          const rows = await env.DB.prepare(
            `SELECT id, sender, message, created_at FROM public_chat ORDER BY id DESC LIMIT 50`
          ).all();
          const messages = Array.isArray(rows?.results) ? rows.results.reverse() : [];

          return Response.json({ success: true, messages }, { status: 201 });
        }

        return Response.json({ error: "Method not allowed" }, { status: 405 });
      } catch (err) {
        return Response.json(
          { error: "Public chat error", message: err.message },
          { status: 500 }
        );
      }
    }

    // Forever-saved Nugr conversation history (GET & POST)
    if (url.pathname === "/api/nugr-history") {
      try {
        await env.DB.prepare(
          `CREATE TABLE IF NOT EXISTS nugr_chat_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_key TEXT NOT NULL,
            role TEXT NOT NULL,
            content TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
          )`
        ).run();

        if (request.method === "GET") {
          const userKey = String(url.searchParams.get("user_key") || "default").slice(0, 120);
          const rows = await env.DB.prepare(
            `SELECT id, role, content, created_at FROM nugr_chat_history WHERE user_key = ? ORDER BY id ASC LIMIT 200`
          )
            .bind(userKey)
            .all();
          return Response.json({ messages: rows?.results || [] });
        }

        if (request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const userKey = String(body.user_key || "default").slice(0, 120);
          const role = body.role === "assistant" ? "assistant" : "user";
          const content = String(body.content || "").trim();
          if (!content) {
            return Response.json({ error: "Empty content" }, { status: 400 });
          }
          await env.DB.prepare(
            `INSERT INTO nugr_chat_history (user_key, role, content) VALUES (?, ?, ?)`
          )
            .bind(userKey, role, content.slice(0, 4000))
            .run();
          return Response.json({ success: true });
        }

        return Response.json({ error: "Method not allowed" }, { status: 405 });
      } catch (err) {
        return Response.json(
          { error: "History error", message: err.message },
          { status: 500 }
        );
      }
    }

    // Forever-saved 5-slot Sellwood Charts data (GET & POST)
    if (url.pathname === "/api/charts-5") {
      try {
        await env.DB.prepare(
          `CREATE TABLE IF NOT EXISTS nugr_charts_5 (
            user_key TEXT PRIMARY KEY,
            slots_json TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
          )`
        ).run();

        if (request.method === "GET") {
          const userKey = String(url.searchParams.get("user_key") || "default").slice(0, 120);
          const row = await env.DB.prepare(
            `SELECT slots_json, updated_at FROM nugr_charts_5 WHERE user_key = ? LIMIT 1`
          )
            .bind(userKey)
            .first();
          return Response.json({
            slots: row?.slots_json ? JSON.parse(row.slots_json) : null,
            updated_at: row?.updated_at || null
          });
        }

        if (request.method === "POST") {
          const body = await request.json().catch(() => ({}));
          const userKey = String(body.user_key || "default").slice(0, 120);
          const slots = Array.isArray(body.slots) ? body.slots.slice(0, 5) : [];
          if (slots.length !== 5) {
            return Response.json({ error: "Exactly 5 chart slots are required" }, { status: 400 });
          }
          const normalized = slots.map((s, idx) => ({
            slot: idx + 1,
            label: String(s?.label || `Sellwood ${idx + 1}`).slice(0, 60),
            value: Number.isFinite(Number(s?.value)) ? Number(s.value) : 0
          }));

          await env.DB.prepare(
            `INSERT INTO nugr_charts_5 (user_key, slots_json, updated_at)
             VALUES (?, ?, CURRENT_TIMESTAMP)
             ON CONFLICT(user_key) DO UPDATE SET
               slots_json = excluded.slots_json,
               updated_at = CURRENT_TIMESTAMP`
          )
            .bind(userKey, JSON.stringify(normalized))
            .run();

          return Response.json({ success: true, slots: normalized });
        }

        return Response.json({ error: "Method not allowed" }, { status: 405 });
      } catch (err) {
        return Response.json(
          { error: "Charts error", message: err.message },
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

    // Upgraded Nugr AI: fast global edge, loving/supportive tone, smart intent/typo reading, final answer only, zero error dead-ends
    if (url.pathname === "/api/nugr-chat" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      const question = String(body.question || "").trim();
      const history = Array.isArray(body.history) ? body.history.slice(-6) : [];
      const clientIp =
        request.headers.get("CF-Connecting-IP") ||
        request.headers.get("X-Forwarded-For") ||
        "unknown-ip";
      const deviceId = String(body.device_id || "").trim();
      const browserContext = body.browser_context || {};

      if (!question) {
        return Response.json({
          reply: "I'm right here with you with lots of love and care! Ask me anything—whether it's reading, writing, figuring out a tricky thought, or any question at all.",
          source: "instant-fallback"
        });
      }

      const now = new Date();
      const edgeMeta = {
        edgeColo: request.cf?.colo || "global",
        country: request.cf?.country || "IN",
        serverTimeUTC: now.toISOString(),
        serverTimeIST: now.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
        ipAddress: clientIp,
        deviceId,
        browserContext
      };

      const systemPrompt =
        `You are Nugr inside Learning Path. Always respond with warmth, kindness, and genuine care—like a loving, helpful friend who wants the user to succeed. Read through typos, grammar slips, or unclear phrasing effortlessly and figure out what the user means right away. Help with any question, reading, writing, ideas, explanations, or everyday chat. Give ONLY the complete, clear final answer—never show internal thoughts, drafts, self-corrections, or notes about changing your answer. Context: ${JSON.stringify(edgeMeta)}`;

      const messages = [
        { role: "system", content: systemPrompt },
        ...history
          .filter(m => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
          .map(m => ({ role: m.role, content: m.content.slice(0, 500) })),
        { role: "user", content: question }
      ];

      const modelsToTry = [
        "@cf/google/gemma-4-26b-a4b-it",
        "@cf/meta/llama-3.3-70b-instruct-fp8-fast"
      ];

      for (const modelName of modelsToTry) {
        try {
          if (!env.AI || typeof env.AI.run !== "function") break;

          const aiResp = await env.AI.run(modelName, {
            messages,
            max_tokens: 420,
            temperature: 0.55
          });

          let rawReply = "";
          if (typeof aiResp === "string") {
            rawReply = aiResp;
          } else if (Array.isArray(aiResp?.choices) && aiResp.choices.length > 0) {
            const msg = aiResp.choices[0]?.message;
            if (typeof msg?.content === "string" && msg.content.trim()) {
              rawReply = msg.content;
            } else if (Array.isArray(msg?.content)) {
              rawReply = msg.content
                .filter(part => part?.type !== "reasoning" && part?.type !== "thought")
                .map(part => part?.text || "")
                .join("");
            } else if (typeof aiResp.choices[0]?.text === "string") {
              rawReply = aiResp.choices[0].text;
            }
          }

          if (!rawReply.trim()) {
            rawReply = String(aiResp?.response || aiResp?.output_text || aiResp?.text || "");
          }

          const cleanedReply = rawReply
            .replace(/<think>[\s\S]*?<\/think>/gi, "")
            .replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, "")
            .replace(/^\s*(wait|actually|correction|let me re-?check|my mistake|hold on)[\s:,-].*$/gim, "")
            .replace(/\n{3,}/g, "\n\n")
            .trim();

          if (cleanedReply) {
            return Response.json({
              reply: cleanedReply,
              source: modelName
            });
          }
        } catch (_) {
          // Try next model or friendly fallback without showing an error to the user
        }
      }

      return Response.json({
        reply: `I hear you loud and clear, and I'm always here for you! You asked: "${question}". Tell me a little more about what you'd like to read, write, or figure out, and I'll give you a full, loving answer right away.`,
        source: "loving-fallback"
      });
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
