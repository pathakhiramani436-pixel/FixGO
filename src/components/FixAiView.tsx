import React, { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  Send,
  Upload,
  AlertTriangle,
  Wrench,
  Languages,
  Plus,
  BookmarkPlus,
  Loader2,
  ArrowRight,
  Trash2,
} from 'lucide-react';
import { apiFetch, ApiError, uploadMediaFile } from '../lib/api.ts';
import type { AuthUser, FixAiMessage, ServiceCategory } from '../types/fixgo.ts';

interface FixAiViewProps {
  user: AuthUser;
  categories?: ServiceCategory[];
  onGoToMarketplace: (categoryId?: number) => void;
}

const LANGUAGES = [
  'English',
  'Hindi',
  'Tamil',
  'Telugu',
  'Kannada',
  'Malayalam',
  'Marathi',
  'Bengali',
  'Gujarati',
  'Spanish',
  'French',
];

interface FixAiConvSummary {
  id: number;
  title: string;
  language: string;
  updatedAt: string;
}

interface FixAiTemplateItem {
  id: number;
  title: string;
  category: string;
  checklist: string[];
  notes: string;
}

export function FixAiView({ user, categories = [], onGoToMarketplace }: FixAiViewProps) {
  const [conversations, setConversations] = useState<FixAiConvSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);
  const [messages, setMessages] = useState<FixAiMessage[]>([]);
  const [templates, setTemplates] = useState<FixAiTemplateItem[]>([]);

  const [prompt, setPrompt] = useState('');
  const [language, setLanguage] = useState(user.preferredLanguage || 'English');
  const [useMemory, setUseMemory] = useState(true);
  const [savedMessageIds, setSavedMessageIds] = useState<number[]>([]);
  const [attachedMedia, setAttachedMedia] = useState<{
    url: string;
    mimeType: string;
    base64Data: string;
    kind: 'image' | 'video' | 'document';
  } | null>(null);

  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      const [convRes, tplRes] = await Promise.all([
        apiFetch<{ conversations: FixAiConvSummary[] }>('/api/fixai/conversations'),
        apiFetch<{ templates: FixAiTemplateItem[] }>('/api/fixai/templates'),
      ]);
      setConversations(convRes.conversations);
      setTemplates(tplRes.templates);
    } catch (err) {
      console.error('FixAI history load error:', err);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const openConversation = async (id: number) => {
    setActiveConvId(id);
    setError(null);
    try {
      const res = await apiFetch<{ conversation: FixAiConvSummary; messages: FixAiMessage[] }>(
        `/api/fixai/conversations/${id}`
      );
      setMessages(res.messages);
      setLanguage(res.conversation.language || user.preferredLanguage || 'English');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load conversation.');
    }
  };

  const handleDeleteConversation = async (id: number) => {
    await apiFetch(`/api/fixai/conversations/${id}`, { method: 'DELETE' });
    if (activeConvId === id) {
      setActiveConvId(null);
      setMessages([]);
    }
    loadHistory();
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const uploaded = await uploadMediaFile(file);
      setAttachedMedia(uploaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Media upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || sending) return;
    setError(null);
    setSending(true);
    try {
      const res = await apiFetch<{
        conversationId: number;
        userMessage: FixAiMessage;
        assistantMessage: FixAiMessage;
      }>('/api/fixai/ask', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: activeConvId,
          prompt: prompt.trim(),
          language,
          useMemory,
          mediaUrl: attachedMedia?.url || null,
          mediaMimeType: attachedMedia?.mimeType || null,
          mediaBase64: attachedMedia?.base64Data || null,
        }),
      });
      setActiveConvId(res.conversationId);
      setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      setPrompt('');
      setAttachedMedia(null);
      loadHistory();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'FixAI could not reach the AI provider. Check server configuration.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleSaveSolution = async (msg: FixAiMessage) => {
    const sr = msg.structuredResponse;
    if (!sr) return;
    setTemplateNotice(null);
    try {
      await apiFetch('/api/solutions/save', {
        method: 'POST',
        body: JSON.stringify({
          sourceType: 'fixai_message',
          sourceId: msg.id,
          title: sr.assessment.slice(0, 140),
          summary: `${sr.assessment}\n\nSteps:\n${sr.steps
            .map((s) => `${s.stepNumber}. ${s.title}: ${s.instruction}`)
            .join('\n')}`,
          categoryName: 'FixAI Diagnostic',
        }),
      });
      setSavedMessageIds((prev) => [...prev, msg.id]);
      setTemplateNotice('Diagnostic saved to My Home -> Saved Solutions.');
    } catch (err) {
      setTemplateNotice(err instanceof ApiError ? err.message : 'Unable to save solution.');
    }
  };

  const handleSaveTemplate = async (msg: FixAiMessage) => {
    const sr = msg.structuredResponse;
    if (!sr) return;
    setTemplateNotice(null);
    try {
      await apiFetch('/api/fixai/templates', {
        method: 'POST',
        body: JSON.stringify({
          title: sr.assessment.slice(0, 80),
          category: 'FixAI Diagnostic',
          checklist: sr.steps.map((s) => `${s.title}: ${s.instruction}`),
          notes: sr.whenToCallPro,
        }),
      });
      setTemplateNotice('Saved as reusable FixGo Plus checklist template.');
      loadHistory();
    } catch (err) {
      setTemplateNotice(err instanceof ApiError ? err.message : 'Unable to save template.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sidebar: History & Templates */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bot className="w-5 h-5 text-sky-600" />
                <h1 className="font-display text-lg font-bold text-slate-900">FixAI Assistant</h1>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveConvId(null);
                  setMessages([]);
                  setError(null);
                }}
                className="min-h-[36px] px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> New Chat
              </button>
            </div>

            <div>
              <label htmlFor="fixai-lang" className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1">
                <Languages className="w-3.5 h-3.5 text-slate-500" />
                <span>Explanation Language</span>
              </label>
              <select
                id="fixai-lang"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-start gap-2 text-xs text-slate-700 pt-1">
              <input
                type="checkbox"
                checked={useMemory}
                onChange={(e) => setUseMemory(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-sky-600"
              />
              <span>
                Use My Home Appliances, Saved Solutions &amp; Past FixAI Diagnostics as context
              </span>
            </label>

            <div className="pt-2 border-t border-slate-100">
              <h2 className="text-xs font-semibold text-slate-500 mb-2">Recent Diagnostics</h2>
              {conversations.length === 0 ? (
                <p className="text-xs text-slate-500">No saved conversations yet.</p>
              ) : (
                <ul className="space-y-1.5 max-h-64 overflow-y-auto">
                  {conversations.map((c) => (
                    <li key={c.id} className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openConversation(c.id)}
                        className={`flex-1 min-w-0 text-left px-3 py-2 rounded-xl text-xs transition-colors ${
                          activeConvId === c.id
                            ? 'bg-sky-50 text-sky-900 font-semibold border border-sky-200'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <p className="truncate">{c.title}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">{c.language}</p>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete diagnostic ${c.title}`}
                        onClick={() => handleDeleteConversation(c.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* FixGo Plus Templates */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <h2 className="font-display text-sm font-bold text-slate-900">
              Reusable Solution Templates
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {user.isPlusActive
                ? 'Save FixAI repair checklists for repeat maintenance.'
                : 'Available with FixGo Plus (₹89/mo) for repeat maintenance templates.'}
            </p>
            {templates.length > 0 && (
              <ul className="mt-3 space-y-2">
                {templates.map((t) => (
                  <li key={t.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    <p className="font-semibold text-slate-900">{t.title}</p>
                    <p className="text-slate-500 mt-0.5">{t.checklist.length} steps</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        {/* Main Chat Area */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col min-h-[560px]">
          <div className="flex-1 space-y-5 overflow-y-auto pb-4">
            {messages.length === 0 ? (
              <div className="py-12 text-center max-w-lg mx-auto">
                <h2 className="font-display text-2xl font-bold text-slate-900">
                  Describe what needs fixing
                </h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Share symptoms, error codes, or upload a photo or short clip. FixAI gives you a
                  structured assessment, safety precautions, required tools, a conceptual repair
                  diagram, and clear guidance on when to call a professional Fixer.
                </p>
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'space-y-4'}>
                  {m.role === 'user' ? (
                    <div className="max-w-lg bg-slate-900 text-white rounded-2xl px-4 py-3 text-sm space-y-2">
                      {m.mediaUrl && (
                        m.mediaMimeType?.startsWith('video/') ? (
                          <video src={m.mediaUrl} controls className="max-h-48 rounded-xl" />
                        ) : (
                          <img
                            src={m.mediaUrl}
                            alt="Uploaded problem media"
                            referrerPolicy="no-referrer"
                            className="max-h-48 rounded-xl object-cover"
                          />
                        )
                      )}
                      <p>{m.promptText}</p>
                    </div>
                  ) : m.structuredResponse ? (
                    <div className="border border-slate-200 rounded-2xl p-5 bg-slate-50 space-y-4">
                      {/* Safety Warnings */}
                      {m.structuredResponse.safetyWarnings.length > 0 && (
                        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                          <div className="flex items-center gap-1.5 font-semibold">
                            <AlertTriangle className="w-4 h-4 text-amber-700" />
                            <span>
                              Safety Precautions · Risk level:{' '}
                              {m.structuredResponse.severity.replace('_', ' ')}
                            </span>
                          </div>
                          <ul className="list-disc pl-5 space-y-0.5">
                            {m.structuredResponse.safetyWarnings.map((w, i) => (
                              <li key={i}>{w}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      <div>
                        <h3 className="font-display text-base font-bold text-slate-900">
                          Problem Assessment
                        </h3>
                        <p className="mt-1 text-sm text-slate-700 leading-relaxed">
                          {m.structuredResponse.assessment}
                        </p>
                      </div>

                      {m.structuredResponse.possibleCauses &&
                        m.structuredResponse.possibleCauses.length > 0 && (
                          <div>
                            <h4 className="text-xs font-semibold text-slate-700 mb-1">
                              Likely Root Causes
                            </h4>
                            <ul className="list-disc pl-5 space-y-0.5 text-xs text-slate-700">
                              {m.structuredResponse.possibleCauses.map((cause, idx) => (
                                <li key={idx}>{cause}</li>
                              ))}
                            </ul>
                          </div>
                        )}

                      {m.structuredResponse.clarifyingQuestions &&
                        m.structuredResponse.clarifyingQuestions.length > 0 && (
                          <div>
                            <h4 className="text-xs font-semibold text-slate-700 mb-1.5">
                              Refine Diagnostic (click a follow-up question)
                            </h4>
                            <div className="flex flex-wrap gap-1.5">
                              {m.structuredResponse.clarifyingQuestions.map((cq, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => setPrompt(cq)}
                                  className="px-2.5 py-1 rounded-lg bg-white border border-sky-200 hover:border-sky-500 text-xs text-sky-800 text-left"
                                >
                                  {cq}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                      {m.structuredResponse.toolsNeeded.length > 0 && (
                        <div>
                          <h4 className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                            <Wrench className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Tools & Materials Needed</span>
                          </h4>
                          <p className="mt-1 text-sm text-slate-700">
                            {m.structuredResponse.toolsNeeded.join(' · ')}
                          </p>
                        </div>
                      )}

                      {m.structuredResponse.steps.length > 0 && (
                        <div>
                          <h4 className="text-xs font-semibold text-slate-700 mb-2">
                            Step-by-Step Safe Guidance
                          </h4>
                          <ol className="space-y-2">
                            {m.structuredResponse.steps.map((st) => (
                              <li
                                key={st.stepNumber}
                                className="p-3 bg-white rounded-xl border border-slate-200 text-sm"
                              >
                                <p className="font-semibold text-slate-900">
                                  <span className="font-mono text-emerald-700 mr-1.5 tabular-nums">
                                    {st.stepNumber}.
                                  </span>
                                  {st.title}
                                </p>
                                <p className="mt-0.5 text-slate-600 text-xs leading-relaxed">
                                  {st.instruction}
                                </p>
                              </li>
                            ))}
                          </ol>
                        </div>
                      )}

                      {m.structuredResponse.diagramNodes && m.structuredResponse.diagramNodes.length > 0 ? (
                        <div>
                          <h4 className="text-xs font-semibold text-slate-700 mb-1.5">
                            {m.structuredResponse.diagramTitle || 'Conceptual Inspection Schematic'}
                          </h4>
                          <div className="bg-white border border-slate-200 rounded-xl p-3 overflow-x-auto">
                            <svg
                              viewBox={`0 0 ${Math.max(540, m.structuredResponse.diagramNodes.length * 185)} 120`}
                              className="w-full min-w-[520px] h-28"
                              role="img"
                              aria-label={m.structuredResponse.diagramTitle || 'Repair diagnostic schematic'}
                            >
                              {m.structuredResponse.diagramNodes.map((node, idx, arr) => {
                                const x = 14 + idx * 182;
                                const stroke =
                                  node.kind === 'input'
                                    ? '#0284c7'
                                    : node.kind === 'inspect'
                                      ? '#d97706'
                                      : '#059669';
                                const fill =
                                  node.kind === 'input'
                                    ? '#f0f9ff'
                                    : node.kind === 'inspect'
                                      ? '#fffbeb'
                                      : '#ecfdf5';
                                return (
                                  <g key={`${node.label}-${idx}`}>
                                    <rect
                                      x={x}
                                      y={16}
                                      width={160}
                                      height={86}
                                      rx={12}
                                      fill={fill}
                                      stroke={stroke}
                                      strokeWidth={1.5}
                                    />
                                    <text
                                      x={x + 12}
                                      y={42}
                                      fontSize={12}
                                      fontWeight={700}
                                      fill="#0f172a"
                                    >
                                      {node.label.slice(0, 22)}
                                    </text>
                                    <text x={x + 12} y={64} fontSize={10} fill="#475569">
                                      {node.detail.slice(0, 26)}
                                    </text>
                                    <text x={x + 12} y={80} fontSize={10} fill="#475569">
                                      {node.detail.slice(26, 52)}
                                    </text>
                                    {idx < arr.length - 1 && (
                                      <line
                                        x1={x + 162}
                                        y1={59}
                                        x2={x + 180}
                                        y2={59}
                                        stroke="#64748b"
                                        strokeWidth={2}
                                      />
                                    )}
                                  </g>
                                );
                              })}
                            </svg>
                          </div>
                        </div>
                      ) : (
                        m.structuredResponse.diagramSvg && (
                          <div>
                            <h4 className="text-xs font-semibold text-slate-700 mb-1.5">
                              Conceptual Repair Diagram
                            </h4>
                            <div
                              className="bg-white border border-slate-200 rounded-xl p-3 overflow-x-auto"
                              dangerouslySetInnerHTML={{ __html: m.structuredResponse.diagramSvg }}
                            />
                          </div>
                        )
                      )}

                      {m.structuredResponse.translatedSummary &&
                        m.structuredResponse.targetLanguage !== 'English' && (
                          <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-sm text-sky-950">
                            <p className="text-xs font-semibold text-sky-800 mb-1">
                              {m.structuredResponse.targetLanguage} Translation
                            </p>
                            <p className="text-xs leading-relaxed">
                              {m.structuredResponse.translatedSummary}
                            </p>
                          </div>
                        )}

                      {m.structuredResponse.relatedCommunityPosts &&
                        m.structuredResponse.relatedCommunityPosts.length > 0 && (
                          <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-1.5">
                            <p className="text-xs font-semibold text-slate-800">
                              Related Community Solutions
                            </p>
                            <ul className="space-y-1 text-xs text-slate-600">
                              {m.structuredResponse.relatedCommunityPosts.map((rp) => (
                                <li key={rp.id} className="flex items-center justify-between gap-2">
                                  <span className="truncate font-medium text-slate-800">{rp.title}</span>
                                  <span className="text-[11px] uppercase text-emerald-700 shrink-0">
                                    {rp.postType}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                      <div className="pt-2 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <p className="text-xs text-slate-600 max-w-lg">
                          <span className="font-semibold text-slate-900">When to call a pro: </span>
                          {m.structuredResponse.whenToCallPro}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleSaveSolution(m)}
                            className={`min-h-[36px] px-3 py-1.5 border rounded-lg text-xs font-semibold inline-flex items-center gap-1 ${
                              savedMessageIds.includes(m.id)
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <BookmarkPlus className="w-3.5 h-3.5" />
                            <span>
                              {savedMessageIds.includes(m.id) ? 'Saved to Home' : 'Save Solution'}
                            </span>
                          </button>
                          {user.isPlusActive && (
                            <button
                              type="button"
                              onClick={() => handleSaveTemplate(m)}
                              className="min-h-[36px] px-3 py-1.5 border border-slate-300 bg-white rounded-lg text-xs font-semibold text-slate-700 inline-flex items-center gap-1"
                            >
                              <BookmarkPlus className="w-3.5 h-3.5" /> Save Template
                            </button>
                          )}
                          {(() => {
                            const matchedCat = m.structuredResponse.suggestedCategorySlug
                              ? categories.find(
                                  (c) => c.slug === m.structuredResponse!.suggestedCategorySlug
                                )
                              : undefined;
                            return (
                              <button
                                type="button"
                                onClick={() => onGoToMarketplace(matchedCat?.id)}
                                className="min-h-[36px] px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <span>
                                  {matchedCat ? `Find ${matchedCat.name} Fixer` : 'Hire a Fixer'}
                                </span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            );
                          })()}
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>
              ))
            )}

            {sending && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-600 flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-sky-600" />
                <span>FixAI is analyzing your issue and preparing safety steps...</span>
              </div>
            )}

            {templateNotice && (
              <p className="text-xs font-medium text-emerald-700">{templateNotice}</p>
            )}

            {error && (
              <div role="alert" className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
                {error}
              </div>
            )}
          </div>

          {/* Prompt Composer */}
          <form onSubmit={handleSubmit} className="pt-4 border-t border-slate-200 space-y-3">
            {attachedMedia && (
              <div className="flex items-center gap-3 p-2 bg-slate-50 rounded-xl border border-slate-200 text-xs">
                <span className="font-medium text-slate-700">
                  Attached {attachedMedia.kind} ({attachedMedia.mimeType})
                </span>
                <button
                  type="button"
                  onClick={() => setAttachedMedia(null)}
                  className="ml-auto text-red-600 font-semibold"
                >
                  Remove
                </button>
              </div>
            )}

            <div className="flex items-end gap-2">
              <label className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 cursor-pointer shrink-0">
                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                <input
                  type="file"
                  aria-label="Upload photo or video for FixAI"
                  accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                  onChange={handleUpload}
                  className="hidden"
                />
              </label>

              <textarea
                rows={2}
                aria-label="Describe your repair problem"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe the fault, noise, leak, or error code..."
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600"
              />

              <button
                type="submit"
                disabled={sending || uploading || !prompt.trim()}
                className="min-h-[44px] px-4 py-2.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-1.5 shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>Analyze</span>
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
