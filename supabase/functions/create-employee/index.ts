
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

Deno.serve(async (req) => {

  if (req.method === "OPTIONS") {
    return new Response(null, {
      headers: corsHeaders,
    });
  }

  if (req.method !== "POST") {
    return response({
      success: false,
      message: "Gecersiz istek",
    }, 405);
  }

  let createdUserId: string | null = null;

  try {

    // 1. SUPABASE BAGLANTI AYARLARI

    const supabaseUrl =
      Deno.env.get("SUPABASE_URL");

    const publishableKeys = JSON.parse(
      Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}"
    );

    const secretKeys = JSON.parse(
      Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"
    );

    const anonKey =
      publishableKeys.default ||
      Deno.env.get("SUPABASE_ANON_KEY");

    const serviceKey =
      secretKeys.default ||
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !anonKey || !serviceKey) {
      return response({
        success: false,
        message: "Sunucu ayarlari eksik",
      }, 500);
    }

    // 2. GIRIS YAPAN KULLANICIYI DOGRULA

    const authorization =
      req.headers.get("Authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return response({
        success: false,
        message: "Oturum bulunamadi",
      }, 401);
    }

    const token = authorization.slice(7);

    const userClient = createClient(
      supabaseUrl,
      anonKey,
      {
        global: {
          headers: {
            Authorization: authorization,
          },
        },
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    const {
      data: userData,
      error: authError,
    } = await userClient.auth.getUser(token);

    if (authError || !userData.user) {
      return response({
        success: false,
        message: "Gecersiz oturum",
      }, 401);
    }

    // 3. YONETICI YETKISINI KONTROL ET

    const {
      data: allowed,
      error: permissionError,
    } = await userClient.rpc(
      "can_manage_employees"
    );

    if (permissionError || allowed !== true) {
      return response({
        success: false,
        message: "Kullanici olusturma yetkiniz yok",
      }, 403);
    }

    // 4. YENI PERSONEL BILGILERI

    const body = await req.json();

    if (!body || typeof body !== "object") {
      return response({
        success: false,
        message: "Gecersiz personel bilgileri",
      }, 400);
    }

    const fullName =
      String(body.full_name || "").trim();

    const username =
      String(body.username || "")
        .trim().toLowerCase();

    const email =
      String(body.email || "")
        .trim().toLowerCase();

    const password =
      typeof body.password === "string"
        ? body.password : "";

    const phone =
      String(body.phone || "").trim();

    const roleCodes = body.role_codes;

    const permissions =
      body.permissions ?? {};

    const isActive =
      body.is_active ?? true;

    // 5. VERI KONTROLLERI

    if (
      fullName.length < 3 ||
      fullName.length > 150 ||
      !/^[a-z0-9_.-]{3,40}$/.test(username) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      password.trim().length < 6 ||
      password.length > 128 ||
      typeof isActive !== "boolean"
    ) {
      return response({
        success: false,
        message: "Personel bilgilerini kontrol edin",
      }, 400);
    }

    const validRoles = [
      "FLEET_WATCH",
      "COLLECTOR",
      "WEIGHBRIDGE",
      "WAREHOUSE",
      "PRODUCTION",
      "ACCOUNTING",
      "QUALITY",
    ];

    if (
      !Array.isArray(roleCodes) ||
      roleCodes.length === 0 ||
      !roleCodes.every(
        (role) => validRoles.includes(role)
      )
    ) {
      return response({
        success: false,
        message: "Gecersiz kullanici rolu",
      }, 400);
    }

    if (
      typeof permissions !== "object" ||
      permissions === null ||
      Array.isArray(permissions) ||
      !Object.values(permissions).every(
        (value) => typeof value === "boolean"
      )
    ) {
      return response({
        success: false,
        message: "Gecersiz yetki bilgileri",
      }, 400);
    }

    // 6. GUVENLI SUNUCU BAGLANTISI

    const adminClient = createClient(
      supabaseUrl,
      serviceKey,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    // 7. AUTH HESABI OLUSTUR

    const {
      data: newUser,
      error: createError,
    } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
      },
    });

    if (createError || !newUser.user) {
      return response({
        success: false,
        message:
          "Hesap olusturulamadi. E-posta adresini kontrol edin.",
      }, 400);
    }

    createdUserId = newUser.user.id;

    // 8. PROFIL VE YETKILERI OLUSTUR

    let configurationSucceeded = false;

    try {

      const { error: configError } =
        await userClient.rpc(
          "configure_employee",
          {
            p_user_id: createdUserId,
            p_full_name: fullName,
            p_username: username,
            p_phone: phone || null,
            p_is_active: isActive,
            p_role_codes: roleCodes,
            p_permissions: permissions,
          }
        );

      if (configError) {
        throw new Error(
          "Profil yapilandirmasi basarisiz"
        );
      }

      configurationSucceeded = true;

    } catch {

      // Profil kaydi basarisizsa hesabi kontrol et.

      const { data: profile, error: checkError } =
        await adminClient
          .from("profiles")
          .select("id")
          .eq("id", createdUserId)
          .maybeSingle();

      if (!checkError && !profile) {

        const { error: cleanupError } =
          await adminClient.auth.admin.deleteUser(
            createdUserId
          );

        if (cleanupError) {
          return response({
            success: false,
            message:
              "Hesap olusturuldu ancak temizlik yapilamadi. Yonetici kontrolu gerekli.",
            user_id: createdUserId,
          }, 500);
        }

      } else {

        return response({
          success: false,
          message:
            "Kayit durumu yonetici tarafindan kontrol edilmeli.",
          user_id: createdUserId,
        }, 500);

      }
    }

    if (!configurationSucceeded) {
      return response({
        success: false,
        message:
          "Personel profili olusturulamadi",
      }, 400);
    }

    // 9. BASARILI SONUC

    return response({
      success: true,
      message: "Personel hesabi olusturuldu",
      user_id: createdUserId,
      username,
      email_verification_required: false,
    }, 201);

  } catch {

    return response({
      success: false,
      message:
        "Sunucu hatasi. Yonetici kontrolu gerekli.",
    }, 500);

  }

});
