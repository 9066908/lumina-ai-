const PLACEHOLDER_KEYS = new Set(["", "your_gemini_api_key_here", "YOUR_GEMINI_API_KEY"]);
const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const MAX_MESSAGE_LENGTH = 4000;
const MAX_HISTORY_MESSAGES = 20;
const REQUEST_TIMEOUT_MS = 25000;

const BASE_SYSTEM_INSTRUCTION = [
  "You are Ravi AI, a helpful, intelligent, accurate, and friendly AI assistant.",
  "Provide clear, well-structured responses using clean Markdown (headings, bullet lists, bold text, and fenced code blocks with language tags) when helpful.",
  "Be concise for simple questions and thorough for complex ones."
].join(" ");

function buildSystemInstruction() {
  const now = new Date();
  const formattedUtc = now.toUTCString();
  const isoDate = now.toISOString().slice(0, 10);
  return `${BASE_SYSTEM_INSTRUCTION} Current real-time date (UTC): ${isoDate} (${formattedUtc}). When asked for today's date, current year, or current leaders/news/events, use this real-time date and Google Search grounding to give up-to-date answers.`;
}

function getApiKey() {
  const key = (process.env.GEMINI_API_KEY || "").trim();
  return PLACEHOLDER_KEYS.has(key) ? "" : key;
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") {
    return req.body;
  }
  if (typeof req.body === "string") {
    return JSON.parse(req.body || "{}");
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  return raw ? JSON.parse(raw) : {};
}

function buildContents(history, message) {
  const contents = [];
  if (Array.isArray(history)) {
    const recent = history.slice(-MAX_HISTORY_MESSAGES);
    for (const item of recent) {
      if (!item || typeof item !== "object") continue;
      const role = item.role === "assistant" || item.role === "model" ? "model" : item.role === "user" ? "user" : null;
      const text = typeof item.content === "string" ? item.content.trim() : "";
      if (!role || !text) continue;
      contents.push({
        role,
        parts: [{ text: text.slice(0, MAX_MESSAGE_LENGTH) }],
      });
    }
  }
  contents.push({
    role: "user",
    parts: [{ text: message }],
  });
  return contents;
}

function mapGeminiError(status, data) {
  const apiMessage = data?.error?.message || "";
  const lower = apiMessage.toLowerCase();

  if (status === 401 || status === 403 || lower.includes("api key") || lower.includes("permission")) {
    return {
      status: 401,
      error: "Invalid or unauthorized Gemini API key. Please check GEMINI_API_KEY in your environment variables.",
    };
  }
  if (status === 429 || lower.includes("quota") || lower.includes("rate limit")) {
    return {
      status: 429,
      error: "Gemini API rate limit or quota reached. Please wait a moment and try again.",
    };
  }
  if (status === 404 || lower.includes("not found")) {
    return {
      status: 400,
      error: "The configured Gemini model was not found. Check GEMINI_MODEL in your environment variables.",
    };
  }
  if (status === 400) {
    return {
      status: 400,
      error: "The request could not be processed by Gemini. Please try rephrasing your message.",
    };
  }
  return {
    status: 502,
    error: "The AI service is temporarily unavailable. Please try again in a moment.",
  };
}

module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  const apiKey = getApiKey();
  if (!apiKey) {
    return res.status(503).json({
      error: "GEMINI_API_KEY is not configured on the server. Add it in your Vercel Project Settings under Environment Variables.",
    });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    return res.status(400).json({ error: "Invalid JSON request body." });
  }

  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!message) {
    return res.status(400).json({ error: "Please enter a message before sending." });
  }
  if (message.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({
      error: `Message is too long (maximum ${MAX_MESSAGE_LENGTH} characters).`,
    });
  }

  const model = (process.env.GEMINI_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const basePayload = {
    systemInstruction: {
      parts: [{ text: buildSystemInstruction() }],
    },
    contents: buildContents(body?.history, message),
    generationConfig: {
      temperature: 0.7,
      topP: 0.95,
      maxOutputTokens: 2048,
    },
  };

  const groundedPayload = {
    ...basePayload,
    tools: [{ google_search: {} }],
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  async function postGemini(payload) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));
    return { response, data };
  }

  try {
    let { response, data } = await postGemini(groundedPayload);

    // Fallback without Google Search tool if the model/key rejects or rate-limits tool grounding
    if (!response.ok && (response.status === 400 || response.status === 403 || response.status === 429)) {
      ({ response, data } = await postGemini(basePayload));
    }

    if (!response.ok) {
      const mapped = mapGeminiError(response.status, data);
      return res.status(mapped.status).json({ error: mapped.error });
    }

    const candidate = data?.candidates?.[0];
    if (data?.promptFeedback?.blockReason || candidate?.finishReason === "SAFETY") {
      return res.status(200).json({
        reply: "I couldn't answer that request due to safety guidelines. Please try rephrasing your question.",
        model,
      });
    }

    const parts = candidate?.content?.parts;
    const reply = Array.isArray(parts)
      ? parts.map((p) => (typeof p?.text === "string" ? p.text : "")).join("").trim()
      : "";

    if (!reply) {
      return res.status(200).json({
        reply: "I received an empty response from the AI. Please try asking again.",
        model,
      });
    }

    return res.status(200).json({ reply, model });
  } catch (err) {
    if (err?.name === "AbortError") {
      return res.status(504).json({
        error: "The AI took too long to respond. Please try again with a shorter prompt.",
      });
    }
    console.error("Gemini API error:", err);
    return res.status(502).json({
      error: "Unable to reach the Gemini API right now. Please try again shortly.",
    });
  } finally {
    clearTimeout(timeout);
  }
};
