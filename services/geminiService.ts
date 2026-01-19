import { GoogleGenAI, Type } from "@google/genai";
import { ExtractedCandidate } from "../types";

const localExtract = (rawText: string, id: string): ExtractedCandidate => {
  const text = rawText.replace(/\r\n/g, "\n");
  const firstLine = (text.split('\n').find(l => l.trim().length > 0) || '').trim();

  let name = "Unknown Candidate";
  const nameMatch = /(?:Name:\s*)?([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)/.exec(firstLine) || /Name:\s*(.+)/i.exec(text);
  if (nameMatch && nameMatch[1]) name = nameMatch[1].trim();

  let experienceYears = 0;
  const expMatch = /([0-9]{1,2})\s*\+?\s*(?:years|yrs|year)/i.exec(text);
  if (expMatch && expMatch[1]) experienceYears = Number(expMatch[1]);

  let education = "Bachelor";
  const eduMap = ["PhD", "Doctorate", "Master", "Bachelor", "B\.Sc", "Bachelors", "Associate", "High School"];
  const foundEdu = eduMap.find(e => new RegExp(e, 'i').test(text));
  if (foundEdu) {
    if (/PhD|Doctorate/i.test(foundEdu)) education = "PhD";
    else if (/Master/i.test(foundEdu)) education = "Master";
    else if (/Bachelor|B\.Sc|Bachelors/i.test(foundEdu)) education = "Bachelor";
    else if (/Associate/i.test(foundEdu)) education = "Associate";
    else if (/High School/i.test(foundEdu)) education = "High School";
  }

  let skillsFound: string[] = [];
  const skillsMatch = /Skills?:\s*([^\n]+)/i.exec(text) || /Skills\s*\n([\s\S]{0,200})/i.exec(text);
  if (skillsMatch && skillsMatch[1]) {
    skillsFound = skillsMatch[1].split(/[;,\n]/).map(s => s.trim()).filter(Boolean);
  } else {
    const tokens = ['React','TypeScript','JavaScript','Node','GraphQL','Next.js','Tailwind','AWS','Docker','Kubernetes'];
    skillsFound = tokens.filter(t => new RegExp(`\\b${t.replace('.', '\\.') }\\b`, 'i').test(text));
  }

  let certificationsFound: string[] = [];
  const certMatch = /Certs?:\s*([^\n]+)/i.exec(text) || /Certifications?:\s*([^\n]+)/i.exec(text);
  if (certMatch && certMatch[1]) certificationsFound = certMatch[1].split(/[;,\n]/).map(s => s.trim()).filter(Boolean);

  return {
    id,
    name,
    experienceYears,
    education,
    skillsFound,
    certificationsFound,
    usedFallback: true
  };
};

export const extractCandidateData = async (rawText: string, id: string): Promise<ExtractedCandidate> => {
  let apiKey: string | undefined;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      apiKey = window.localStorage.getItem('SMART_RANK_API_KEY') || undefined;
    }
  } catch (e) {
  }
  if (!apiKey) {
    apiKey = (typeof import.meta !== 'undefined' && (import.meta as any).env && (import.meta as any).env.VITE_API_KEY) || process.env.API_KEY;
  }
  if (!apiKey) {
    return localExtract(rawText, id);
  }

  const ai = new GoogleGenAI({ apiKey });

  let response: any;
  try {
    response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `Extract professional details from the following resume text. \n    Standardize the 'education' field to exactly one of: "High School", "Associate", "Bachelor", "Master", or "PhD".\n    Return ONLY JSON.\n    \n    Resume Text: ${rawText}`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING, description: "Full name of the candidate" },
          experienceYears: { type: Type.NUMBER, description: "Total years of professional experience as a number" },
          education: { type: Type.STRING, description: "Highest standardized degree: High School, Associate, Bachelor, Master, or PhD" },
          skillsFound: { 
            type: Type.ARRAY, 
            items: { type: Type.STRING },
            description: "List of technical and soft skills identified"
          },
          certificationsFound: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: "List of professional certifications identified"
          }
        },
        required: ["name", "experienceYears", "education", "skillsFound", "certificationsFound"]
      }
    }
    });
  } catch (err: any) {
    try {
      const msg = err?.message || JSON.stringify(err);
      const body = err?.body || err?.response || '';
      const isInvalidKey = /API key not valid|API_KEY_INVALID|INVALID_ARGUMENT/i.test(msg + ' ' + body);
      console.warn('Gemini call failed, falling back to local extractor:', msg);
      if (isInvalidKey) {
        return localExtract(rawText, id);
      }
    } catch (e) {
    }
    throw err;
  }

  let text = (response as any).text || '{}';
  if (text.startsWith('```')) {
    text = text.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
  }

  try {
    const data = JSON.parse(text);
    return {
      ...data,
      id,
      name: data.name || "Unknown Candidate",
      experienceYears: Number(data.experienceYears) || 0,
      skillsFound: Array.isArray(data.skillsFound) ? data.skillsFound : [],
      certificationsFound: Array.isArray(data.certificationsFound) ? data.certificationsFound : [],
      usedFallback: false
    };
  } catch (e) {
    console.error("Failed to parse Gemini response as JSON", text);
    throw new Error("Invalid response format from AI. Please try again.");
  }
};

export const validateApiKey = async (key: string): Promise<boolean> => {
  if (!key) return false;
  try {
    const ai = new GoogleGenAI({ apiKey: key });
    const res = await ai.models.generateContent({
      model: 'gemini-3-small',
      contents: 'Hello',
      config: { responseMimeType: 'text/plain' }
    } as any);
    return !!res;
  } catch (e: any) {
    return false;
  }
};