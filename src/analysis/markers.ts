/**
 * Spoken cues that a new question starts, that an answer is given, or that the class is ending.
 * Whisper writes Hinglish in a mix of Latin and Devanagari, so every cue has both spellings.
 */

const B = String.raw`(?<![\p{L}\p{M}\p{N}])` // word start (works for Devanagari)
const E = String.raw`(?![\p{L}\p{M}\p{N}])` // word end

const QWORD = String.raw`(?:question|questions|ques|q\.?|qs|sawal|sawaal|savaal|savaal|prashn|prashna|क्वेश्चन|क्वेश्चंस|क्वेशन|सवाल|प्रश्न|प्रशन)`

/** Cardinal and ordinal number words (English, Roman Hindi, Devanagari) → number. */
export const NUMBER_WORDS: Record<string, number> = {
  one: 1, first: 1, ek: 1, pehla: 1, pahla: 1, pehli: 1, pehle: 1, एक: 1, पहला: 1, पहली: 1, पहले: 1,
  two: 2, second: 2, do: 2, dusra: 2, doosra: 2, dusri: 2, दो: 2, दूसरा: 2, दूसरी: 2, दूसरे: 2,
  three: 3, third: 3, teen: 3, teesra: 3, tisra: 3, तीन: 3, तीसरा: 3, तीसरी: 3, तीसरे: 3,
  four: 4, fourth: 4, char: 4, chaar: 4, chautha: 4, चार: 4, चौथा: 4, चौथी: 4, चौथे: 4,
  five: 5, fifth: 5, paanch: 5, panch: 5, paanchva: 5, पांच: 5, पाँच: 5, पांचवा: 5, पाँचवाँ: 5, पांचवां: 5,
  six: 6, sixth: 6, chhe: 6, chah: 6, छह: 6, छः: 6, छठा: 6, छठी: 6,
  seven: 7, seventh: 7, saat: 7, सात: 7, सातवां: 7, सातवाँ: 7,
  eight: 8, eighth: 8, aath: 8, आठ: 8, आठवां: 8, आठवाँ: 8,
  nine: 9, ninth: 9, nau: 9, नौ: 9, नौवां: 9, नौवाँ: 9,
  ten: 10, tenth: 10, das: 10, दस: 10, दसवां: 10, दसवाँ: 10,
  eleven: 11, gyarah: 11, ग्यारह: 11, twelve: 12, barah: 12, बारह: 12,
  thirteen: 13, terah: 13, तेरह: 13, fourteen: 14, chaudah: 14, चौदह: 14,
  fifteen: 15, pandrah: 15, पंद्रह: 15, twenty: 20, bees: 20, बीस: 20
}

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'pehla', 'pahla', 'pehli', 'pehle', 'dusra', 'doosra', 'dusri', 'teesra', 'tisra', 'chautha', 'paanchva', 'पहला', 'पहली', 'पहले', 'दूसरा', 'दूसरी', 'दूसरे', 'तीसरा', 'तीसरी', 'तीसरे', 'चौथा', 'चौथी', 'चौथे', 'पांचवा', 'पाँचवाँ', 'पांचवां', 'छठा', 'छठी', 'सातवां', 'सातवाँ', 'आठवां', 'आठवाँ', 'नौवां', 'नौवाँ', 'दसवां', 'दसवाँ']

const byLength = (xs: string[]) => [...xs].sort((a, b) => b.length - a.length).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
const NUM = `(?:\\d{1,3}|${byLength(Object.keys(NUMBER_WORDS)).join('|')})`
const ORD = `(?:${byLength(ORDINALS).join('|')})`
const NEXT = String.raw`(?:next|agla|agli|agle|aagla|अगला|अगली|अगले|now the next|ab agla|अब अगला)`

export type MarkerKind = 'numbered' | 'ordinal' | 'next'

export interface MarkerPattern {
  kind: MarkerKind
  re: RegExp
  /** Base confidence that a match really starts a new question. */
  confidence: number
}

export const QUESTION_MARKERS: MarkerPattern[] = [
  // "question number 3", "Q 3", "सवाल नंबर तीन", "प्रश्न संख्या 3", "question three"
  { kind: 'numbered', confidence: 0.9, re: new RegExp(String.raw`${B}${QWORD}\s*(?:number|num|no\.?|nambar|नंबर|नम्बर|संख्या|सं\.?)?\s*[:#-]?\s*(${NUM})${E}`, 'giu') },
  // "first question", "दूसरा सवाल", "teesra question"
  { kind: 'ordinal', confidence: 0.85, re: new RegExp(String.raw`${B}(${ORD})\s+${QWORD}${E}`, 'giu') },
  // "next question", "agla sawal", "अगला प्रश्न"
  { kind: 'next', confidence: 0.75, re: new RegExp(String.raw`${B}${NEXT}\s+${QWORD}${E}`, 'giu') }
]

/** "the answer is", "सही उत्तर", "answer hoga", "option C" */
export const ANSWER_MARKER = new RegExp(
  String.raw`${B}(?:(?:the|so the|so)\s+answer\s+(?:is|will be)|answer\s+(?:is|hai|hoga|hogi|aayega|aaega|बनेगा)|correct\s+(?:answer|option)|right\s+answer|sahi\s+(?:answer|jawab|uttar|option)|सही\s+(?:उत्तर|जवाब|आंसर|ऑप्शन)|उत्तर\s+(?:है|होगा|होगी|आएगा)|आंसर\s+(?:है|होगा|आएगा)|जवाब\s+(?:है|होगा)|option\s+[abcd](?![\p{L}])|ऑप्शन\s+[abcdएबीसीडी])`,
  'iu'
)

/** End of class: "that's all for today", "subscribe", "milte hain", "धन्यवाद". */
export const OUTRO_MARKER = new RegExp(
  String.raw`${B}(?:that\s+is\s+all|that'?s\s+all|that\s+will\s+be\s+all|see\s+you|thank\s+you\s+(?:for\s+watching|students|everyone|all)|thanks\s+for\s+watching|subscribe|like\s+(?:and|&)\s+share|bye|milte\s+hain|milenge|फिर\s+मिलते|मिलते\s+हैं|मिलेंगे|धन्यवाद|सब्सक्राइब|बाय|आज\s+के\s+लिए\s+(?:इतना|बस)|aaj\s+ke\s+liye\s+(?:itna|bas))`,
  'iu'
)

export function numberFrom(token: string | undefined): number | null {
  if (!token) return null
  if (/^\d+$/.test(token)) return Number(token)
  return NUMBER_WORDS[token.toLowerCase()] ?? null
}
