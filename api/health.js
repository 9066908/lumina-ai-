const PLACEHOLDER_KEYS = new Set(["", "your_gemini_api_key_here", "YOUR_GEMINI_API_KEY"]);
const DEFAULT_MODEL = "gemini-3.5-flash-lite";

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const rawKey = (process.env.GEMINI_API_KEY || "").trim();
  const configured = Boolean(rawKey && !PLACEHOLDER_KEYS.has(rawKey));
  const model = (process.env.GEMINI_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;

  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({
    ok: true,
    configured,
    model,
  });
};
