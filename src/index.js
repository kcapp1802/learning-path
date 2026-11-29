function generateOtpCodes(count = 15) {
  const codes = new Set();
  while (codes.size < count) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    const num = 100000 + (arr[0] % 900000);
    codes.add(`LP-${num}`);
  }
  return Array.from(codes);
}

async function ensureOtpPool(env, minRemaining = 5, batchSize = 15) {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS cnt FROM backup_otp_codes`
  ).first();

  const remaining = Number(row?.cnt || 0);
  if (remaining >= minRemaining) return;

  const freshCodes = generateOtpCodes(batchSize);
  for (const code of freshCodes) {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO backup_otp_codes (code) VALUES (?)`
    )
      .bind(code)
      .run();
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // 1. Start real Google OAuth login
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

    // 2. Google OAuth callback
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

    // 3. Issue one-time backup OTP to Gmail, settle code immediately, and replenish early
    if (url.pathname === "/api/send-mobile-otp" && request.method === "POST") {
      try {
        const { google_sub, google_email, mobile_number } = await request.json();
        if (!google_email || !mobile_number) {
          return Response.json(
            { error: "Google email and mobile number are required" },
            { status: 400 }
          );
        }

        if (!env.RESEND_API_KEY || !env.SENDER_EMAIL) {
          return Response.json(
            {
              error:
                "Missing RESEND_API_KEY or SENDER_EMAIL in Cloudflare variables/secrets."
            },
            { status: 500 }
          );
        }

        await ensureOtpPool(env, 5, 15);

        const nextCodeRow = await env.DB.prepare(
          `SELECT id, code FROM backup_otp_codes ORDER BY id ASC LIMIT 1`
        ).first();

        if (!nextCodeRow) {
          return Response.json(
            { error: "Could not allocate a backup OTP code" },
            { status: 500 }
          );
        }

        await env.DB.prepare(`DELETE FROM backup_otp_codes WHERE id = ?`)
          .bind(nextCodeRow.id)
          .run();

        await ensureOtpPool(env, 5, 15);

        if (google_sub) {
          await env.DB.prepare(
            `INSERT INTO user_logins (google_sub, google_email, mobile_number, mobile_verified)
             VALUES (?, ?, ?, 0)
             ON CONFLICT(google_sub) DO UPDATE SET
               google_email = excluded.google_email,
               mobile_number = excluded.mobile_number,
               updated_at = CURRENT_TIMESTAMP`
          )
            .bind(String(google_sub), String(google_email), String(mobile_number))
            .run();
        }

        const mailRes = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${env.RESEND_API_KEY}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            from: env.SENDER_EMAIL,
            to: [google_email],
            subject: "Learning Path — One-Time Mobile Verification OTP",
            html: `<p>Your one-time OTP for mobile <strong>${mobile_number}</strong> is: <strong>${nextCodeRow.code}</strong></p><p>This backup code is single-use and has been removed from the active pool.</p>`
          })
        });

        const mailBody = await mailRes.json().catch(() => ({}));
        if (!mailRes.ok) {
          return Response.json(
            {
              error:
                mailBody.message ||
                "Email delivery failed. Verify your domain in Resend to send to any Gmail address."
            },
            { status: 502 }
          );
        }

        return Response.json({
          success: true,
          message: `One-time OTP sent to ${google_email}. Check inbox or Spam.`
        });
      } catch (err) {
        return Response.json(
          { error: "OTP dispatch error", details: err.message },
          { status: 500 }
        );
      }
    }

    // 4. Smart login check after Google + Mobile OTP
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
        const mobileNumber = String(body.mobile_number || "").trim();
        const otpCode = String(body.otp_code || "").trim();
        const deviceId = String(body.device_id || "").trim();
        const networkInfo = String(body.network_info || "unknown-network").trim();

        if (!googleSub || !googleEmail || !mobileNumber || !otpCode) {
          return Response.json(
            { error: "Google login, mobile number, and Gmail OTP are all required" },
            { status: 400 }
          );
        }

        const exactSameIpAndGoogle = await env.DB.prepare(
          `SELECT id, form_completed FROM user_logins WHERE google_sub = ? AND ip_address = ? LIMIT 1`
        )
          .bind(googleSub, clientIp)
          .first();

        if (exactSameIpAndGoogle && Number(exactSameIpAndGoogle.form_completed) === 1) {
          await env.DB.prepare(
            `UPDATE user_logins SET optional_email = ?, facebook_handle = ?, whatsapp_number = ?, mobile_number = ?, mobile_verified = 1, device_id = ?, network_info = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`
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
            message: "Matched your Google account and IP address. Skipping form and entering Step 4."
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
            mobile_number, mobile_verified, device_id, ip_address, network_info, form_completed
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 0)
          ON CONFLICT(google_sub) DO UPDATE SET
            google_email = excluded.google_email,
            google_name = excluded.google_name,
            optional_email = excluded.optional_email,
            facebook_handle = excluded.facebook_handle,
            whatsapp_number = excluded.whatsapp_number,
            mobile_number = excluded.mobile_number,
            mobile_verified = 1,
            device_id = excluded.device_id,
            ip_address = excluded.ip_address,
            network_info = excluded.network_info,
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
            message: "Previous record detected on a different IP/device. Please complete or confirm your form details."
          });
        }

        return Response.json({
          skipForm: false,
          mode: "first_time_new_user",
          message: "First-time login verified. Please fill out Form U3 before entering Step 4."
        });
      } catch (err) {
        return Response.json(
          { error: "Login check failed", details: err.message },
          { status: 500 }
        );
      }
    }

    // 5. Form U3 submission with anti-fraud check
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
