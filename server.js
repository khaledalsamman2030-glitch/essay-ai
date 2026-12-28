import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import OpenAI from "openai";
import dotenv from "dotenv";
dotenv.config();

if (!process.env.OPENAI_API_KEY) {
  console.error("Missing OPENAI_API_KEY. Put it in .env, never in the public HTML.");
  process.exit(1);
}
const app = express();
const ai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
app.use(helmet());
app.use(express.json({ limit: "25kb" }));
app.use(express.static("public"));
app.use("/api/", rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: true, legacyHeaders: false }));

const str = (v, n) => typeof v === "string" ? v.trim().slice(0, n) : "";
app.post("/api/essay", async (req, res) => {
  try {
    const b = req.body || {};
    const level = ["A1", "A2", "B1"].includes(b.level) ? b.level : "A2";
    const language = b.language === "en" ? "English" : "Arabic";
    let prompt;
    if (b.mode === "generate") {
      const topic = str(b.topic, 160), idea = str(b.idea, 1500);
      const count = [60, 80, 100, 120].includes(Number(b.wordCount)) ? Number(b.wordCount) : 80;
      if (!topic || !idea) return res.status(400).json({ error: "Topic and idea are required." });
      prompt = `Write a school English essay about: ${topic}.
Student ideas (preserve these; do not invent personal facts): ${idea}
CEFR level: ${level}. Length: exactly ${count} words in essay body, title excluded.
Use common, age-appropriate vocabulary and clear sentences. Ensure correct grammar, spelling, tense consistency and punctuation. Include an opening, connected details and a short conclusion. Return title, essay, and a word-count line. Never promise a grade.`;
    } else if (b.mode === "correct") {
      const essay = str(b.essay, 4500);
      const focus = ["all", "grammar", "spelling", "simple"].includes(b.focus) ? b.focus : "all";
      if (!essay) return res.status(400).json({ error: "Essay is required." });
      prompt = `Act as a supportive English tutor for a secondary-school learner. Target CEFR level: ${level}. Review focus: ${focus}.
Preserve the student's meaning, facts, topic, and approximate level. Do not make the writing unnecessarily advanced or invent details. Check grammar, verb tenses, spelling, capitalization, punctuation, sentence completeness and clarity. Treat repeated/extra whitespace as irrelevant, but word order, spelling, capitalization, punctuation, missing and extra words matter.
Respond in ${language}. Include: (1) corrected English version, (2) concise list of important corrections with reasons, (3) word count excluding title, (4) one practice tip. Do not assign or guarantee a school grade.
Student text:
${essay}`;
    } else return res.status(400).json({ error: "Unsupported mode." });

    const response = await ai.responses.create({
      model: process.env.OPENAI_MODEL || "gpt-6-luna",
      input: [
        { role: "system", content: "You are a careful, supportive English writing tutor. Be accurate, concise, age-appropriate, and do not guarantee grades." },
        { role: "user", content: prompt }
      ],
      max_output_tokens: 1300
    });
    const result = response.output_text?.trim();
    if (!result) return res.status(502).json({ error: "Empty model response." });
    res.json({ result });
  } catch (e) {
    console.error("OpenAI request error:", e?.status || "", e?.message || e);
    res.status(500).json({ error: "AI request failed. Please try again later." });
  }
});
app.listen(Number(process.env.PORT || 3000), () => console.log("Essay AI: http://localhost:3000"));
