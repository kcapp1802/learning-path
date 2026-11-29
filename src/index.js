export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/form-u3" && request.method === "POST") {
      try {
        const data = await request.json();
        const clientIp =
          request.headers.get("CF-Connecting-IP") ||
          request.headers.get("X-Forwarded-For") ||
          "unknown-ip";

        const deviceId = String(data.device_id || "").trim();
        const networkInfo = String(data.network_info || "unknown-network").trim();

        if (!deviceId) {
          return Response.json({ error: "Missing device_id" }, { status: 400 });
        }

        // Anti-fraud check: same device, same IP, or same network
        const existing = await env.DB.prepare(
          `SELECT id FROM form_u3 WHERE device_id = ? OR ip_address = ? OR network_info = ? LIMIT 1`
        )
          .bind(deviceId, clientIp, networkInfo)
          .first();

        if (existing) {
          return Response.json(
            {
              error: "duplicate_account",
              message:
                "An account is already registered on this device, IP address, or network. Multiple accounts are not allowed."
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

        const wordCount = String(data.description).trim().split(/\s+/).filter(Boolean).length;
        if (wordCount > 200) {
          return Response.json({ error: "Description exceeds 200 words" }, { status: 400 });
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
                "An account is already registered on this device, IP address, or network."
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
