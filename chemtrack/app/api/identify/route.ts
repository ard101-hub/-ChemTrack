
import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const auth = req.headers.get("authorization");

    if (!auth?.startsWith("Bearer ") || auth.length < 20) {
      return NextResponse.json(
        { error: "Sign in before using image identification." },
        { status: 401 }
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseAnonKey) {
      return NextResponse.json(
        { error: "Server is missing Supabase configuration." },
        { status: 503 }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: auth } }
    });

    const { data: userData, error: authError } =
      await supabase.auth.getUser();

    if (authError || !userData.user) {
      return NextResponse.json(
        { error: "Your session is invalid or expired. Please sign in again." },
        { status: 401 }
      );
    }

    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        { error: "Server is missing GEMINI_API_KEY." },
        { status: 503 }
      );
    }

    const { imageBase64, mimeType } = await req.json();

    if (
      typeof imageBase64 !== "string" ||
      imageBase64.length > 12_000_000
    ) {
      return NextResponse.json(
        { error: "Image is missing or too large (maximum approximately 9 MB)." },
        { status: 400 }
      );
    }

    if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
      return NextResponse.json(
        { error: "Use a JPEG, PNG, or WebP image." },
        { status: 400 }
      );
    }

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": process.env.GEMINI_API_KEY
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{
              text: "You extract text from chemical reagent container labels. Never guess missing facts. Return only valid JSON with keys preferred_name, formula, cas_number, manufacturer, concentration, label_text, confidence, uncertainty_notes. Use null for unreadable or absent values. confidence must be low, medium, or high. Do not infer identity from bottle color or cap. If the label is ambiguous, say so in uncertainty_notes."
            }]
          },
          contents: [{
            role: "user",
            parts: [
              {
                text: "Read the visible chemical container label. Transcribe only what is supported by the image. Distinguish label text from inferred chemical identity."
              },
              {
                inlineData: {
                  mimeType,
                  data: imageBase64
                }
              }
            ]
          }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.1
          }
        })
      }
    );

    const result = await response.json();

    if (!response.ok) {
      console.error("Gemini API error:", response.status, result);
      return NextResponse.json(
        { error: "Gemini could not process the image. Check the API key and Gemini usage limits." },
        { status: response.status }
      );
    }

    const raw = result.candidates?.[0]?.content?.parts
      ?.map((part: { text?: string }) => part.text || "")
      .join("");

    if (!raw) {
      return NextResponse.json(
        { error: "Gemini returned an empty response. Try another image." },
        { status: 502 }
      );
    }

    const parsed = JSON.parse(raw);

    return NextResponse.json(parsed);

  } catch (error) {
    console.error("Label identification error:", error);

    return NextResponse.json(
      { error: "Could not identify the label. Try a sharper, well-lit close-up." },
      { status: 500 }
    );
  }
}
