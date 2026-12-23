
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


    const gate = await userClient.rpc("can_manage_employees");
    if (gate.error || gate.data !== true) return response({success:false},403);
    const {id,password} = await req.json();
    if (typeof id !== "string" || id === userData.user.id ||
        typeof password !== "string" || password.trim().length < 12 ||
        new TextEncoder().encode(password).length > 72) return response({success:false},400);
    const {data,error} = await userClient.rpc("get_managed_users");
    if (error || !Array.isArray(data)) return response({success:false},403);
    const target = data.find(row => row.user_id === id);
    if (!target?.email || /@portal\.alakuzu\.invalid$/i.test(target.email) ||
        !Array.isArray(target.role_codes) || target.role_codes.includes("ADMIN"))
      return response({success:false},403);
    const admin = createClient(supabaseUrl,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
    const result = await admin.auth.admin.updateUserById(id,{password});
    if (result.error || result.data.user?.id !== id) return response({success:false},422);
    console.info("employee_password_reset",{actor:userData.user.id,target:id});
    return response({success:true});
  } catch {
    return response({success:false},500);
  }
});
