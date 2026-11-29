import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Send,
  Paperclip,
  FileText,
  CheckCheck,
  Check,
  Loader2,
  VolumeX,
  Volume2,
  Ban,
  Flag,
} from 'lucide-react';
import { apiFetch, ApiError, uploadMediaFile } from '../lib/api.ts';
import type { AuthUser, ChatMessage, ConversationItem } from '../types/fixgo.ts';

interface MessagesViewProps {
  user: AuthUser;
  conversations: ConversationItem[];
  activeConversationId: number | null;
  onSelectConversation: (id: number) => void;
  onRefreshConversations: () => void;
  incomingWsEvent: { type: string; payload: unknown; seq: number } | null;
}

export function MessagesView({
  user,
  conversations,
  activeConversationId,
  onSelectConversation,
  onRefreshConversations,
  incomingWsEvent,
}: MessagesViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [body, setBody] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [chatNotice, setChatNotice] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadMessages = useCallback(async (convId: number) => {
    setLoadingMsgs(true);
    try {
      const res = await apiFetch<{ messages: ChatMessage[] }>(
        `/api/conversations/${convId}/messages`
      );
      setMessages(res.messages);
      await apiFetch(`/api/conversations/${convId}/read`, { method: 'POST' });
      onRefreshConversations();
    } finally {
      setLoadingMsgs(false);
    }
  }, [onRefreshConversations]);

  useEffect(() => {
    if (activeConversationId) {
      loadMessages(activeConversationId);
    } else if (conversations.length > 0) {
      onSelectConversation(conversations[0].id);
    }
  }, [activeConversationId, conversations.length]);

  useEffect(() => {
    if (!incomingWsEvent || !activeConversationId) return;
    if (incomingWsEvent.type === 'message:new') {
      const msg = incomingWsEvent.payload as ChatMessage;
      if (msg.conversationId === activeConversationId) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        if (msg.senderId !== user.id) {
          apiFetch(`/api/conversations/${activeConversationId}/read`, { method: 'POST' }).then(() =>
            onRefreshConversations()
          );
        }
      }
    } else if (incomingWsEvent.type === 'message:read') {
      const info = incomingWsEvent.payload as { conversationId: number; readerId: number };
      if (info.conversationId === activeConversationId && info.readerId !== user.id) {
        setMessages((prev) =>
          prev.map((m) => (m.senderId === user.id ? { ...m, isRead: true } : m))
        );
      }
    }
  }, [incomingWsEvent, activeConversationId, user.id, onRefreshConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const activeConv = conversations.find((c) => c.id === activeConversationId) || null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConversationId || (!body.trim() && !attachmentUrl) || sending) return;
    setSending(true);
    setChatNotice(null);
    try {
      const res = await apiFetch<{ message: ChatMessage }>(
        `/api/conversations/${activeConversationId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            body: body.trim(),
            attachmentUrl,
          }),
        }
      );
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setBody('');
      setAttachmentUrl(null);
      onRefreshConversations();
    } catch (err) {
      setChatNotice(err instanceof ApiError ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleToggleMute = async () => {
    if (!activeConv) return;
    const res = await apiFetch<{ muted: boolean }>(`/api/conversations/${activeConv.id}/mute`, {
      method: 'POST',
    });
    setChatNotice(res.muted ? 'Conversation notifications muted.' : 'Conversation notifications unmuted.');
    onRefreshConversations();
  };

  const handleToggleBlock = async () => {
    if (!activeConv?.counterpartUserId) return;
    const res = await apiFetch<{ blocked: boolean }>(`/api/users/${activeConv.counterpartUserId}/block`, {
      method: 'POST',
    });
    setChatNotice(res.blocked ? `${activeConv.counterpartName} blocked.` : `${activeConv.counterpartName} unblocked.`);
    onRefreshConversations();
  };

  const handleReportConversation = async () => {
    if (!activeConv?.counterpartUserId) return;
    await apiFetch('/api/reports', {
      method: 'POST',
      body: JSON.stringify({
        targetType: 'user',
        targetId: activeConv.counterpartUserId,
        reason: 'Chat participant reported by user',
        details: `Reported from conversation #${activeConv.id}`,
      }),
    });
    setChatNotice('Conversation reported for administrator review.');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[560px]">
        {/* Conversation list */}
        <aside className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 flex flex-col">
          <div className="p-4 border-b border-slate-200">
            <h1 className="font-display text-lg font-bold text-slate-900">Messages</h1>
          </div>

          {conversations.length === 0 ? (
            <div className="p-6 text-sm text-slate-500">
              No conversations yet. Message a fixer from any Marketplace profile or booking.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 overflow-y-auto flex-1">
              {conversations.map((c) => {
                const selected = c.id === activeConversationId;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => onSelectConversation(c.id)}
                      className={`w-full text-left p-4 transition-colors ${
                        selected ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-slate-900 truncate">
                          {c.counterpartName}
                        </span>
                        {c.unreadCount > 0 && (
                          <span className="text-xs font-mono font-bold text-sky-700 tabular-nums">
                            {c.unreadCount} new
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-500 truncate">
                        {c.lastMessage?.body ||
                          (c.lastMessage?.attachmentUrl ? 'Image attachment' : 'Booking conversation')}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        {/* Active Chat Thread */}
        <section className="md:col-span-8 flex flex-col">
          {activeConv ? (
            <>
              <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    {activeConv.counterpartName}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {activeConv.bookingId ? `Booking #${activeConv.bookingId}` : 'Direct inquiry'}
                    {activeConv.mutedByMe ? ' · Muted' : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    className="min-h-[34px] px-2.5 py-1 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                  >
                    {activeConv.mutedByMe ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                    <span>{activeConv.mutedByMe ? 'Unmute' : 'Mute'}</span>
                  </button>
                  {activeConv.counterpartUserId && (
                    <>
                      <button
                        type="button"
                        onClick={handleToggleBlock}
                        className="min-h-[34px] px-2.5 py-1 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>{activeConv.counterpartBlocked ? 'Unblock' : 'Block'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleReportConversation}
                        className="min-h-[34px] px-2.5 py-1 border border-slate-200 rounded-lg text-xs font-semibold text-slate-500 hover:text-red-600 inline-flex items-center gap-1"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span>Report</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
              {chatNotice && (
                <div className="px-4 py-2 bg-sky-50 border-b border-sky-200 text-xs text-sky-900">
                  {chatNotice}
                </div>
              )}

              <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-[420px] bg-slate-50">
                {loadingMsgs ? (
                  <p className="text-xs text-slate-500">Loading messages...</p>
                ) : messages.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Start the conversation with {activeConv.counterpartName}.
                  </p>
                ) : (
                  messages.map((m) => {
                    const mine = m.senderId === user.id;
                    return (
                      <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-sm rounded-2xl px-3.5 py-2.5 text-sm space-y-1.5 ${
                            mine
                              ? 'bg-emerald-600 text-white'
                              : 'bg-white border border-slate-200 text-slate-900'
                          }`}
                        >
                          {m.attachmentUrl && (
                            m.attachmentUrl.toLowerCase().endsWith('.pdf') ? (
                              <a
                                href={m.attachmentUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                                  mine
                                    ? 'border-emerald-400 bg-emerald-700 text-white'
                                    : 'border-slate-200 bg-slate-50 text-sky-700'
                                }`}
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span>Open PDF Document</span>
                              </a>
                            ) : (
                              <img
                                src={m.attachmentUrl}
                                alt="Chat attachment"
                                referrerPolicy="no-referrer"
                                className="max-h-44 rounded-xl object-cover"
                              />
                            )
                          )}
                          {m.body && <p>{m.body}</p>}
                          <div
                            className={`flex items-center justify-end gap-1 text-[10px] tabular-nums ${
                              mine ? 'text-emerald-100' : 'text-slate-400'
                            }`}
                          >
                            <span>
                              {new Date(m.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {mine &&
                              (m.isRead ? (
                                <CheckCheck className="w-3.5 h-3.5" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              ))}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              {activeConv.counterpartBlocked ? (
                <div className="p-4 border-t border-slate-200 bg-amber-50 text-xs text-amber-900 text-center">
                  Messaging is disabled because one participant has blocked the other.
                </div>
              ) : (
                <form onSubmit={handleSend} className="p-3.5 border-t border-slate-200 bg-white space-y-2">
                  {attachmentUrl && (
                    <div className="flex items-center justify-between text-xs text-slate-600 px-2">
                      <span>
                        {attachmentUrl.toLowerCase().endsWith('.pdf')
                          ? 'PDF attachment ready'
                          : 'Image ready to send'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAttachmentUrl(null)}
                        className="text-red-600 font-semibold"
                      >
                        Remove
                      </button>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <label className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-50 cursor-pointer shrink-0">
                      {uploading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Paperclip className="w-4 h-4" />
                      )}
                      <input
                        type="file"
                        aria-label="Attach image or PDF to message"
                        accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setUploading(true);
                          try {
                            const up = await uploadMediaFile(file);
                            setAttachmentUrl(up.url);
                          } finally {
                            setUploading(false);
                          }
                        }}
                        className="hidden"
                      />
                    </label>
                    <input
                      type="text"
                      aria-label="Message text"
                      value={body}
                      onChange={(e) => setBody(e.target.value)}
                      placeholder="Type a message..."
                      className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={sending || (!body.trim() && !attachmentUrl)}
                      className="min-h-[42px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-1.5"
                    >
                      <Send className="w-4 h-4" />
                      <span>Send</span>
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-500">
              Select a conversation to view messages.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
