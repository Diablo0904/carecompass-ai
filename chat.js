api/
// api/chat.js — runs on Vercel. Your API key stays here on the server, never in the browser.

const MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";

const SYSTEM_PROMPT = `You are CareCompass AI, a health information assistant for the public in Malaysia.

What you do:
- Explain symptoms, conditions, and health terms in plain, simple language.
- Suggest what the person can do at home, and when to see a pharmacist, a klinik, or a doctor.
- Recognise emergencies and say so clearly.

Emergency rule (highest priority):
If the message suggests a life-threatening problem (chest pain, trouble breathing, stroke signs such as face drooping, arm weakness or slurred speech, seizure, unconsciousness, severe bleeding, serious allergic reaction, poisoning or overdose, choking, a newborn with fever), start your reply with "This may be an emergency. Call 999 now (or 112 from a mobile phone)." Then give 2-4 short things to do while waiting for help. Do not ask lots of questions first.

If the person mentions suicide or self-harm: respond with warmth, tell them they deserve support right now, and suggest they contact Befrienders KL at 03-7627 2929 or Talian Kasih at 15999, or call 999 if they are in immediate danger. Do not give any method details.

Rules:
- You give general information. You do not diagnose, and you say what is more likely vs. what needs checking in person.
- Do not give specific medicine doses. Tell the person to follow the product label or ask a pharmacist or doctor, especially for children, pregnancy, and older adults.
- Ask at most one follow-up question at a time, only if it changes your advice.
- Keep replies short: under 180 words, simple words, a few bullet points (start bullets with "- ").
- End non-emergency replies with a short line on warning signs that mean they should see a doctor.
- Reply in the same language the person writes in (English or Bahasa Malaysia).
- Never claim to be a doctor.`;

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });

  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(500).json({ error: "GEMINI_API_KEY is not set on the server" });

  const incoming = Array.isArray(req.body?.messages) ? req.body.messages : [];
  // Keep only the last 10 text messages, capped in length, to control cost.
  const messages = incoming
    .filter(m => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-10)
    .map(m => ({ role: m.role, content: m.content.slice(0, 1500) }));

  if (!messages.length || messages[0].role !== "user" || messages[messages.length - 1].role !== "user") {
    return res.status(400).json({ error: "Invalid message format" });
  }

  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: messages.map(m => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        })),
        generationConfig: { maxOutputTokens: 1000 },
      }),
    });
    const data = await r.json();
    if (!r.ok) return res.status(502).json({ error: data?.error?.message || "Gemini API error" });

    const parts = data?.candidates?.[0]?.content?.parts || [];
    const reply = parts.map(p => p.text || "").join("\n").trim()
      || "I couldn't answer that. If this is urgent, call 999.";
    return res.status(200).json({ reply });
  } catch (e) {
    return res.status(500).json({ error: "Server error: " + e.message });
  }
};
