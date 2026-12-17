import { safeRedirectPath } from "@/lib/auth/redirect";
import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabase/config";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const token_hash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = searchParams.get("next");
  const errorParam = searchParams.get("error");

  if (errorParam) {
    if (next === "/reset-password/new" || searchParams.get("error_code") === "otp_expired") {
      return NextResponse.redirect(`${origin}/reset-password/new?error=expired`);
    }
    return NextResponse.redirect(`${origin}/login?error=link`);
  }

  const cookieStore = await cookies();
  const target = safeRedirectPath(next, "/setup/business");
  const redirectResponse = NextResponse.redirect(`${origin}${target}`);

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          cookieStore.set(name, value, options);
          redirectResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  if (token_hash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash, type });
    if (!error) {
      return redirectResponse;
    }
    console.error("verifyOtp error:", error.message);
    if (next === "/reset-password/new" || type === "recovery") {
      return NextResponse.redirect(`${origin}/reset-password/new?error=expired`);
    }
    return NextResponse.redirect(`${origin}/login?error=link`);
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return redirectResponse;
    } else {
      console.error("exchangeCodeForSession error:", error.message);
      if (next === "/reset-password/new") {
        return NextResponse.redirect(`${origin}/reset-password/new?error=expired`);
      }
      return NextResponse.redirect(`${origin}/login?error=link`);
    }
  }

  // If no code in query params, serve a lightweight client-side recovery fallback
  // that extracts tokens from window.location.hash (implicit flow)
  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Authenticating…</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body style="font-family: system-ui, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #0b0f19; color: #f1f5f9;">
  <div style="text-align: center;">
    <div style="width: 24px; height: 24px; border: 2px solid #2563eb; border-top-color: transparent; border-radius: 50%; animation: spin 0.8s linear infinite; margin: 0 auto 16px;"></div>
    <p style="font-size: 14px; color: #94a3b8;">Verifying your credentials…</p>
  </div>
  <style>@keyframes spin { to { transform: rotate(360deg); } }</style>
  <script>
    (function() {
      var hash = window.location.hash || '';
      var search = window.location.search || '';
      var cleanHash = hash.replace(/^#/, '');
      var params = new URLSearchParams(cleanHash);
      var searchParams = new URLSearchParams(search);
      var next = searchParams.get('next') || params.get('next');
      var type = params.get('type') || searchParams.get('type');

      if (params.get('error') || searchParams.get('error')) {
        if (next === '/reset-password/new' || params.get('error_code') === 'otp_expired' || searchParams.get('error_code') === 'otp_expired') {
          window.location.replace('/reset-password/new?error=expired');
          return;
        }
      }

      if (type === 'recovery' || cleanHash.indexOf('type=recovery') !== -1) {
        window.location.replace('/reset-password/new' + hash);
      } else if (cleanHash.indexOf('access_token=') !== -1) {
        window.location.replace((next || '/dashboard') + hash);
      } else {
        window.location.replace('/login?error=link');
      }
    })();
  </script>
</body>
</html>`;

  return new NextResponse(html, {
    headers: { "Content-Type": "text/html" },
  });
}
