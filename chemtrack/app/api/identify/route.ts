import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const auth = req.headers.get("authorization");
    if (!auth?.startsWith("Bearer ") || auth.length < 20) {
      return NextResponse.json({ error: "Sign in before using image identification." }, { status: 401 });
    }
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseAnonKey) {
      return NextResponse.json({ error: "Server is missing Supabase configuration." }, { status: 503 });
    }
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: auth } }
    });
    const { data: userData, error: authError } = await supabase.auth.getUser();
    if (authError || !userData.user) {
      return NextResponse.json({ error: "Your session is invalid or expired. Please sign in again." }, { status: 401 });
    }
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json({ error: "Server is missing OPENAI_API_KEY." }, { status: 503 });
    }
    const { imageBase64, mimeType } = await req.json();
    if (typeof imageBase64 !== "string" || imageBase64.length > 12_000_000) {
      return NextResponse.json({ error: "Image is missing or too large (maximum approximately 9 MB)." }, { status: 400 });
    }
    if (!["image/jpeg","image/png","image/webp"].includes(mimeType)) {
      return NextResponse.json({ error: "Use a JPEG, PNG, or WebP image." }, { status: 400 });
    }
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const response = await client.chat.completions.create({
      model: process.env.OPENAI_VISION_MODEL || "gpt-4.1-mini",
      response_format: { type: "json_object" },
      messages: [{
        role: "system",
        content: "You extract text from chemical reagent container labels. Never guess missing facts. Return JSON with keys preferred_name, formula, cas_number, manufacturer, concentration, label_text, confidence, uncertainty_notes. Use null for unreadable or absent values. confidence must be low, medium, or high. Do not infer identity from bottle color or cap. If the label is ambiguous, say so in uncertainty_notes."
      },{
        role: "user",
        content: [
          { type: "text", text: "Read the visible chemical container label. Transcribe only what is supported by the image. Distinguish label text from inferred chemical identity." },
          { type: "image_url", image_url: { url: `data:${mimeType};base64,${imageBase64}`, detail: "high" } }
        ]
      }]
    });
    const raw = response.choices[0]?.message?.content || "{}";
    const parsed = JSON.parse(raw);
    return NextResponse.json(parsed);
  } catch (error) {
    console.error("Label identification error", error);
    return NextResponse.json({ error: "Could not identify the label. Try a sharper, well-lit close-up." }, { status: 500 });
  }
}
