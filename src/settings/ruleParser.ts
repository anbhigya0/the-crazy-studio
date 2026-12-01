import { DEFAULT_SETTINGS, type ClipSettings, type InterpretedSettings, type SettingReason } from './clipSettings'

/**
 * Offline interpretation of a voice note in English, Hinglish (Roman) or Hindi (Devanagari).
 * Whisper writes Hinglish partly in Devanagari and partly in Latin script, so every rule
 * lists both spellings. Anything not matched keeps its default and can be changed by hand.
 */

type Rule = {
  field: keyof ClipSettings
  value: ClipSettings[keyof ClipSettings]
  /** Matched against one clause, lower-cased. */
  pattern: RegExp
}

// Word edges that also work for Devanagari (whose vowel signs are \p{M}, not \p{L}).
const START = String.raw`(?<![\p{L}\p{M}\p{N}])`
const END = String.raw`(?![\p{L}\p{M}\p{N}])`

// Shared word groups (Latin | Devanagari). Short words get both edges so "laga-na" is not read as "na" (ERROR_LOG W-009).
const NOT = String.raw`${START}(?:not|no|don'?t|do not|never|without|mat|nahi|nahin|nhi|na|मत|नहीं|नही|ना|बिना)${END}`
const REMOVE = String.raw`(?:remove|cut|delete|skip|drop|trim|hata|hatao|hatana|hata do|nikal|nikalo|nikal do|kaat|kaato|काट|काटो|हटा|हटाओ|हटाना|हटा दो|निकाल|निकालो|स्किप|रिमूव|कट)`
const KEEP = String.raw`(?:keep|show|include|visible|dikh|dikhe|dikhna|dikhao|rakh|rakho|rakhna|chahiye|दिख|दिखे|दिखना|दिखाओ|रख|रखो|रखना|चाहिए|शामिल)`
const QUESTION = String.raw`${START}(?:question|questions|ques|q|sawal|sawaal|prashn|prashna|क्वेश्चन|क्वेश्चंस|सवाल|प्रश्न)`
const SOLUTION = String.raw`(?:solution|solutions|answer|explanation|hal|samadhan|सॉल्यूशन|सोल्यूशन|सलूशन|उत्तर|आंसर|हल|समाधान|एक्सप्लेनेशन)`
const SUBS = String.raw`(?:subtitle|subtitles|caption|captions|सबटाइटल|सबटाइटल्स|कैप्शन|कैप्शंस)`
const PAUSE = String.raw`(?:pause|pauses|silence|gap|gaps|khali|chup|पॉज़|पॉज|पॉजेस|पॉज़ेस|खाली|चुप|साइलेंस|गैप)`
const INTRO = String.raw`(?:intro|introduction|starting|start wala|shuruat|shuru wala|इंट्रो|इंट्रोडक्शन|शुरुआत|शुरू वाला|शुरू का|स्टार्टिंग)`
const OUTRO = String.raw`(?:outro|ending|end wala|last wala|subscribe|bye|आउट्रो|एंडिंग|एंड वाला|लास्ट वाला|सब्सक्राइब|बाय)`
const TEACHER = String.raw`${START}(?:teacher|sir|mam|ma'?am|face|me|mujhe|main|chehra|टीचर|सर|मैम|फेस|चेहरा|मुझे|मैं)${END}`
const EACH = String.raw`(?:each|every|har|sab|sabhi|alag|separate|separately|individual|हर|सब|सभी|अलग|सेपरेट|इंडिविजुअल)`
const FULL = String.raw`(?:full|complete|whole|pura|poora|puri|poori|sampurn|पूरा|पूरी|पुरा|पुरी|संपूर्ण|कंप्लीट|फुल)`

const r = (s: string) => new RegExp(s, 'iu')

const RULES: Rule[] = [
  // Subtitles: "no" forms first, so "subtitles mat lagao" is not read as "add subtitles".
  { field: 'subtitles', value: false, pattern: r(`${NOT}.{0,20}${SUBS}|${SUBS}.{0,25}${NOT}`) },
  { field: 'subtitles', value: true, pattern: r(`${SUBS}`) },

  { field: 'splitEachQuestion', value: true, pattern: r(`${EACH}.{0,25}${QUESTION}|${QUESTION}.{0,25}${EACH}`) },
  { field: 'includeFullSolution', value: true, pattern: r(`${FULL}.{0,20}${SOLUTION}|${SOLUTION}.{0,20}${FULL}|${SOLUTION}.{0,25}(?:${KEEP}|cut mat|mat kaat|मत काट)`) },

  { field: 'removeIntro', value: false, pattern: r(`${INTRO}.{0,25}(?:${KEEP})|(?:keep|include|rakho|rakhna|रखो|रखना).{0,15}${INTRO}|${NOT}.{0,15}${REMOVE}.{0,25}${INTRO}|${INTRO}.{0,25}${NOT}.{0,10}${REMOVE}`) },
  { field: 'removeIntro', value: true, pattern: r(`${REMOVE}.{0,25}${INTRO}|${INTRO}.{0,25}${REMOVE}|${NOT}.{0,10}${INTRO}|${INTRO}.{0,15}${NOT}`) },

  { field: 'removeOutro', value: true, pattern: r(`${REMOVE}.{0,25}${OUTRO}|${OUTRO}.{0,25}${REMOVE}`) },

  { field: 'removeLongPauses', value: false, pattern: r(`${PAUSE}.{0,25}${NOT}.{0,10}${REMOVE}|${NOT}.{0,10}${REMOVE}.{0,20}${PAUSE}|${PAUSE}.{0,20}(?:rehne do|rahne do|रहने दो)`) },
  { field: 'removeLongPauses', value: true, pattern: r(`${REMOVE}.{0,30}${PAUSE}|${PAUSE}.{0,30}${REMOVE}`) },

  { field: 'keepTeacherVisible', value: false, pattern: r(`${TEACHER}.{0,20}${NOT}.{0,10}(?:dikh|show|visible|दिख)|(?:only|sirf|सिर्फ).{0,15}(?:board|slide|screen|बोर्ड|स्लाइड|स्क्रीन)`) },
  { field: 'keepTeacherVisible', value: true, pattern: r(`${TEACHER}.{0,25}(?:dikh|visible|show|frame|दिख)|(?:dikh|दिख).{0,10}${TEACHER}`) },

  { field: 'aspectRatio', value: '1:1', pattern: r(`\\b1\\s*[:x]\\s*1\\b|square|स्क्वायर|चौकोर`) },
  { field: 'aspectRatio', value: '16:9', pattern: r(`16\\s*[:x]\\s*9|horizontal|landscape|youtube video|हॉरिजॉन्टल|लैंडस्केप`) },
  { field: 'aspectRatio', value: '9:16', pattern: r(`9\\s*[:x]\\s*16|vertical|reel|reels|shorts|portrait|वर्टिकल|रील|रील्स|शॉर्ट्स`) },

  { field: 'quality', value: 'high', pattern: r(`(?:high|best|full hd|1080|hd|achhi|acchi|badhiya|हाई|बेस्ट|अच्छी|बढ़िया|एचडी).{0,15}(?:quality|क्वालिटी)`) },
  { field: 'quality', value: 'draft', pattern: r(`(?:low|draft|fast|quick|jaldi|लो|ड्राफ्ट|जल्दी|फास्ट).{0,15}(?:quality|क्वालिटी|export|render)`) }
]

/** Split into clauses so a "no" in one instruction does not flip the next one. */
export function splitClauses(text: string): string[] {
  return text
    .split(/[.?!।॥;\n]+|,\s*|\s+(?:and|also|then|aur|or|phir|fir|उसके बाद|और|फिर|तथा)\s+/iu)
    .map((s) => s.trim())
    .filter(Boolean)
}

// Number words that appear in duration instructions.
const NUMBER_WORDS: Record<string, number> = {
  half: 0.5, aadha: 0.5, adha: 0.5, आधा: 0.5,
  one: 1, ek: 1, एक: 1,
  'one and a half': 1.5, dedh: 1.5, derh: 1.5, डेढ़: 1.5, डेढ: 1.5,
  two: 2, do: 2, दो: 2,
  'two and a half': 2.5, dhai: 2.5, dhaai: 2.5, ढाई: 2.5,
  three: 3, teen: 3, तीन: 3,
  four: 4, char: 4, chaar: 4, चार: 4,
  five: 5, paanch: 5, panch: 5, पांच: 5, पाँच: 5,
  ten: 10, das: 10, दस: 10,
  fifteen: 15, pandrah: 15, पंद्रह: 15,
  twenty: 20, bees: 20, बीस: 20,
  thirty: 30, tees: 30, तीस: 30,
  forty: 40, chalis: 40, chaalis: 40, चालीस: 40,
  'forty five': 45, paintalis: 45, पैंतालीस: 45,
  fifty: 50, pachas: 50, pachaas: 50, पचास: 50,
  sixty: 60, saath: 60, साठ: 60,
  ninety: 90, nabbe: 90, नब्बे: 90
}

const MAX_WORDS = String.raw`(?:max|maximum|at most|upto|up to|under|within|less than|not more than|jyada|zyada|zada|se kam|tak|ज्यादा|ज़्यादा|से कम|तक|मैक्सिमम|मैक्स|अंदर)`
const UNIT = String.raw`(?:seconds?|secs?|s|minutes?|mins?|m|second|sekand|minute|minat|सेकंड|सेकेंड|सेकण्ड|मिनट|मिनिट)`

/** "maximum 60 seconds", "ek minute se zyada nahi", "डेढ़ मिनट तक" → seconds. */
export function parseMaxDuration(clause: string): number | null {
  const lower = clause.toLowerCase()
  if (!new RegExp(MAX_WORDS, 'iu').test(lower)) return null
  const numWord = Object.keys(NUMBER_WORDS)
    .sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/ /g, '\\s+'))
    .join('|')
  const m = new RegExp(String.raw`(\d+(?:[.,]\d+)?|${numWord})\s*-?\s*(${UNIT})(?![\p{L}])`, 'iu').exec(lower)
  if (!m) return null
  const raw = m[1].replace(',', '.')
  const n = /^\d/.test(raw) ? Number(raw) : NUMBER_WORDS[raw.replace(/\s+/g, ' ')]
  if (!Number.isFinite(n)) return null
  const isMinutes = /^(m|min|mins|minute|minutes|minat|मिनट|मिनिट)$/iu.test(m[2])
  const sec = Math.round(isMinutes ? n * 60 : n)
  return sec >= 10 && sec <= 600 ? sec : null
}

/** "sirf question 3 aur 5", "only questions 2, 4 and 7" → [3, 5] / [2, 4, 7]. Works on the whole text. */
export function parseOnlyQuestions(text: string): number[] | null {
  const m = new RegExp(String.raw`(?:only|sirf|keval|bas|सिर्फ|केवल|बस)\s+${QUESTION}\s*(?:number|no\.?|नंबर)?\s*([\d\s,&]+(?:(?:and|aur|और|or)\s*\d+)*)`, 'iu').exec(text)
  if (!m) return null
  const nums = [...m[1].matchAll(/\d+/g)].map((x) => Number(x[0])).filter((n) => n >= 1 && n <= 200)
  return nums.length ? [...new Set(nums)].sort((a, b) => a - b) : null
}

export function interpretWithRules(instruction: string): InterpretedSettings {
  const settings: ClipSettings = { ...DEFAULT_SETTINGS, otherInstructions: [] }
  const reasons: SettingReason[] = []
  const decided = new Set<string>()

  for (const clause of splitClauses(instruction)) {
    let used = false
    for (const rule of RULES) {
      // First matching rule for a field in a clause wins (negative forms are listed first).
      const key = `${rule.field}|${clause}`
      if (decided.has(key)) continue
      if (rule.pattern.test(clause)) {
        ;(settings as Record<string, unknown>)[rule.field] = rule.value
        reasons.push({ field: rule.field, value: rule.value, evidence: clause })
        decided.add(key)
        used = true
      }
    }
    const max = parseMaxDuration(clause)
    if (max !== null) {
      settings.maxClipSec = max
      reasons.push({ field: 'maxClipSec', value: max, evidence: clause })
      used = true
    }
    if (!used && clause.split(/\s+/).length >= 3) settings.otherInstructions.push(clause)
  }

  const only = parseOnlyQuestions(instruction)
  if (only) {
    settings.onlyQuestions = only
    reasons.push({ field: 'onlyQuestions', value: only, evidence: instruction.slice(0, 120) })
    settings.otherInstructions = settings.otherInstructions.filter((c) => parseOnlyQuestions(c) === null)
  }

  // A pause threshold mentioned together with pauses ("2 second se lambe pause hatao").
  for (const r2 of reasons.filter((x) => x.field === 'removeLongPauses' && x.value === true)) {
    const m = /(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|s|सेकंड|सेकेंड)/iu.exec(r2.evidence)
    if (m) {
      const t = Number(m[1])
      if (t >= 0.5 && t <= 10) {
        settings.pauseThresholdSec = t
        reasons.push({ field: 'pauseThresholdSec', value: t, evidence: r2.evidence })
        // That number was a pause length, not a clip length.
        if (settings.maxClipSec === Math.round(t)) settings.maxClipSec = null
      }
    }
  }

  return { settings, reasons, source: 'rules', instruction }
}
