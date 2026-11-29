import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export interface FixAiInput {
  prompt: string;
  language: string;
  isPlusUser: boolean;
  history: { role: 'user' | 'assistant'; text: string }[];
  memoryContext?: string;
  media?: {
    mimeType: string;
    base64Data: string;
  };
}

export interface FixAiStructuredOutput {
  assessment: string;
  severity: 'low' | 'moderate' | 'high_risk';
  possibleCauses: string[];
  clarifyingQuestions: string[];
  suggestedCategorySlug: string;
  safetyWarnings: string[];
  toolsNeeded: string[];
  steps: { stepNumber: number; title: string; instruction: string }[];
  whenToCallPro: string;
  translatedSummary: string;
  targetLanguage: string;
  diagramTitle: string;
  diagramNodes: { label: string; detail: string; kind: 'input' | 'inspect' | 'action' }[];
  diagramSvg: string;
}

function sanitizeSvg(rawSvg: string): string {
  if (!rawSvg || typeof rawSvg !== 'string') return '';
  let cleaned = rawSvg
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
  const svgStart = cleaned.indexOf('<svg');
  const svgEnd = cleaned.lastIndexOf('</svg>');
  if (svgStart === -1 || svgEnd === -1) return '';
  cleaned = cleaned.slice(svgStart, svgEnd + 6);
  return cleaned;
}

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildConceptualSvg(
  title: string,
  nodes: { label: string; detail: string; kind: 'input' | 'inspect' | 'action' }[]
): string {
  const safeNodes = nodes.slice(0, 4);
  if (safeNodes.length === 0) return '';
  const width = 560;
  const height = 210;
  const count = safeNodes.length;
  const gap = 16;
  const marginX = 20;
  const boxW = Math.floor((width - marginX * 2 - gap * (count - 1)) / count);
  const boxY = 58;
  const boxH = 124;

  const colors: Record<'input' | 'inspect' | 'action', { stroke: string; fill: string; badge: string }> = {
    input: { stroke: '#475569', fill: '#f8fafc', badge: 'ISOLATE / CHECK' },
    inspect: { stroke: '#0284c7', fill: '#f0f9ff', badge: 'INSPECT PART' },
    action: { stroke: '#059669', fill: '#ecfdf5', badge: 'SAFE ACTION' },
  };

  const parts: string[] = [
    `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escapeXml(title)}">`,
    `<rect x="0" y="0" width="${width}" height="${height}" rx="12" fill="#f8fafc" stroke="#e2e8f0" stroke-width="1"/>`,
    `<text x="20" y="34" font-family="system-ui, sans-serif" font-size="13" font-weight="700" fill="#0f172a">${escapeXml(title.slice(0, 62))}</text>`,
  ];

  safeNodes.forEach((node, idx) => {
    const x = marginX + idx * (boxW + gap);
    const theme = colors[node.kind] || colors.inspect;
    parts.push(
      `<rect x="${x}" y="${boxY}" width="${boxW}" height="${boxH}" rx="10" fill="${theme.fill}" stroke="${theme.stroke}" stroke-width="1.5"/>`
    );
    parts.push(
      `<text x="${x + 10}" y="${boxY + 20}" font-family="monospace" font-size="9" font-weight="700" fill="${theme.stroke}">${theme.badge}</text>`
    );
    parts.push(
      `<text x="${x + 10}" y="${boxY + 44}" font-family="system-ui, sans-serif" font-size="11.5" font-weight="700" fill="#0f172a">${escapeXml(node.label.slice(0, 20))}</text>`
    );
    const detailWords = node.detail.slice(0, 70).split(/\s+/);
    let line1 = '';
    let line2 = '';
    for (const w of detailWords) {
      if ((line1 + ' ' + w).trim().length <= 18) line1 = (line1 + ' ' + w).trim();
      else if ((line2 + ' ' + w).trim().length <= 18) line2 = (line2 + ' ' + w).trim();
    }
    parts.push(
      `<text x="${x + 10}" y="${boxY + 70}" font-family="system-ui, sans-serif" font-size="10" fill="#475569">${escapeXml(line1)}</text>`
    );
    if (line2) {
      parts.push(
        `<text x="${x + 10}" y="${boxY + 86}" font-family="system-ui, sans-serif" font-size="10" fill="#475569">${escapeXml(line2)}</text>`
      );
    }

    if (idx < count - 1) {
      const ax1 = x + boxW + 2;
      const ax2 = x + boxW + gap - 2;
      const ay = boxY + boxH / 2;
      parts.push(
        `<line x1="${ax1}" y1="${ay}" x2="${ax2}" y2="${ay}" stroke="#0f172a" stroke-width="1.5"/>`
      );
      parts.push(
        `<polygon points="${ax2},${ay} ${ax2 - 5},${ay - 3.5} ${ax2 - 5},${ay + 3.5}" fill="#0f172a"/>`
      );
    }
  });

  parts.push('</svg>');
  return sanitizeSvg(parts.join(''));
}

export async function runFixAiDiagnostic(input: FixAiInput): Promise<FixAiStructuredOutput> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'FixAI is waiting for a free GEMINI_API_KEY (from Google AI Studio — no Google Cloud billing required).'
    );
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const historyContext = input.history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'User' : 'FixAI'}: ${m.text}`)
    .join('\n');

  const depthNote = input.isPlusUser
    ? 'Provide thorough diagnostic detail and torque/clearance or part specification tips where safe.'
    : 'Provide clear, concise, practical guidance for safe consumer troubleshooting.';

  const systemInstruction = `You are FixAI, the practical repair diagnostic assistant for FixGo.
Assess household, appliance, electronics, plumbing, electrical, carpentry, HVAC, or vehicle repair issues safely and concisely.
Safety first:
- NEVER suggest unsafe live-mains electrical repairs, refrigerant venting, gas-line disassembly, or structural load-bearing cuts as DIY.
- List concrete safety warnings first (isolate breaker, close shutoff valve, wear eye protection).
- State clearly when a qualified professional Fixer on FixGo should take over.
- ${depthNote}
- Provide 2 to 4 concise possibleCauses, 1 to 3 helpful clarifyingQuestions the user can answer to narrow the diagnosis, and set suggestedCategorySlug to the single best matching FixGo slug from: plumbing, electrical, appliances, electronics, carpentry, ac-cooling, painting, general-repair, furniture, gardening, vehicle.
- For diagramTitle and diagramNodes, provide 3 to 4 sequential schematic nodes (kind: "input" | "inspect" | "action") with short label (<= 20 chars) and detail (<= 36 chars) showing the exact component flow for this issue.
- If target language is not English, translate the practical summary into ${input.language} inside translatedSummary. If English, return empty string for translatedSummary.`;

  const parts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
  > = [];

  if (input.media?.base64Data && input.media?.mimeType) {
    parts.push({
      inlineData: {
        mimeType: input.media.mimeType,
        data: input.media.base64Data,
      },
    });
  }

  const memoryBlock = input.memoryContext?.trim()
    ? `User-approved personal FixGo memory & equipment context:\n${input.memoryContext.trim()}\n\n`
    : '';

  parts.push({
    text: `${memoryBlock}${historyContext ? `Previous conversation context:\n${historyContext}\n\n` : ''}Current problem description: ${input.prompt}\nRequested translation language: ${input.language}`,
  });

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);

  let response;
  const maxAttempts = 2;
  try {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: { parts },
          config: {
            abortSignal: controller.signal,
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                assessment: { type: Type.STRING },
                severity: { type: Type.STRING },
                possibleCauses: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                clarifyingQuestions: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                suggestedCategorySlug: { type: Type.STRING },
                safetyWarnings: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                toolsNeeded: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                steps: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      stepNumber: { type: Type.INTEGER },
                      title: { type: Type.STRING },
                      instruction: { type: Type.STRING },
                    },
                    required: ['stepNumber', 'title', 'instruction'],
                  },
                },
                whenToCallPro: { type: Type.STRING },
                translatedSummary: { type: Type.STRING },
                targetLanguage: { type: Type.STRING },
                diagramTitle: { type: Type.STRING },
                diagramNodes: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      label: { type: Type.STRING },
                      detail: { type: Type.STRING },
                      kind: { type: Type.STRING },
                    },
                    required: ['label', 'detail', 'kind'],
                  },
                },
              },
              required: [
                'assessment',
                'severity',
                'possibleCauses',
                'clarifyingQuestions',
                'suggestedCategorySlug',
                'safetyWarnings',
                'toolsNeeded',
                'steps',
                'whenToCallPro',
                'translatedSummary',
                'targetLanguage',
                'diagramTitle',
                'diagramNodes',
              ],
            },
          },
        });
        break;
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        const isTransient =
          !controller.signal.aborted &&
          (msg.includes('503') || msg.includes('429') || msg.includes('UNAVAILABLE') || msg.includes('high demand'));
        if (isTransient && attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }
        throw err;
      }
    }
  } catch (err) {
    if (controller.signal.aborted) {
      const timeoutErr = new Error(
        'FixAI timed out waiting for the AI provider. Please try again in a moment.'
      );
      (timeoutErr as Error & { statusCode?: number }).statusCode = 504;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }

  const rawText = (response?.text ?? '').trim();
  if (!rawText) {
    throw new Error('FixAI returned an empty response from the AI provider.');
  }

  const parsed = JSON.parse(rawText) as Omit<FixAiStructuredOutput, 'diagramSvg'> & {
    diagramTitle?: string;
    diagramNodes?: { label: string; detail: string; kind: 'input' | 'inspect' | 'action' }[];
  };
  const severity =
    parsed.severity === 'high_risk' || parsed.severity === 'moderate' ? parsed.severity : 'low';

  const diagramTitle = parsed.diagramTitle || 'Conceptual Repair Flow';
  const diagramNodes = Array.isArray(parsed.diagramNodes)
    ? parsed.diagramNodes.slice(0, 4).map((n) => ({
        label: n.label || '',
        detail: n.detail || '',
        kind: (n.kind === 'input' || n.kind === 'action' ? n.kind : 'inspect') as
          | 'input'
          | 'inspect'
          | 'action',
      }))
    : [];

  const diagramSvg = buildConceptualSvg(diagramTitle, diagramNodes);

  return {
    assessment: parsed.assessment || 'Unable to determine clear assessment.',
    severity,
    possibleCauses: Array.isArray(parsed.possibleCauses) ? parsed.possibleCauses : [],
    clarifyingQuestions: Array.isArray(parsed.clarifyingQuestions) ? parsed.clarifyingQuestions : [],
    suggestedCategorySlug: parsed.suggestedCategorySlug || 'general-repair',
    safetyWarnings: Array.isArray(parsed.safetyWarnings) ? parsed.safetyWarnings : [],
    toolsNeeded: Array.isArray(parsed.toolsNeeded) ? parsed.toolsNeeded : [],
    steps: Array.isArray(parsed.steps) ? parsed.steps : [],
    whenToCallPro:
      parsed.whenToCallPro ||
      'Book a verified Fixer if the issue involves mains electricity, gas, sealed compressors, or persists after basic checks.',
    translatedSummary: parsed.translatedSummary || '',
    targetLanguage: input.language,
    diagramTitle,
    diagramNodes,
    diagramSvg,
  };
}
