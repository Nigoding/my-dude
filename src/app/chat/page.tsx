"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";

type Conversation = {
  id: string;
  title: string | null;
  updatedAt: string;
  messages?: Message[];
};

type Message = {
  id: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  createdAt: string;
};

type RunEvent =
  | { type: "run_started"; runId: string }
  | { type: "text_delta"; text: string }
  | { type: "tool_started"; toolCallId: string; toolName: string; input: unknown }
  | {
      type: "tool_completed";
      toolCallId: string;
      toolName: string;
      status: string;
      output: unknown;
    }
  | { type: "run_completed"; content: string }
  | { type: "run_failed"; error: string };

type ToolTimelineItem = {
  id: string;
  name: string;
  status: "running" | "completed" | "failed";
  input?: unknown;
  output?: unknown;
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function safeJson(value: unknown) {
  return JSON.stringify(value, null, 2);
}

export default function ChatPage() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [toolTimeline, setToolTimeline] = useState<ToolTimelineItem[]>([]);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const activeConversation = useMemo(
    () => conversations.find((conversation) => conversation.id === activeConversationId),
    [activeConversationId, conversations]
  );

  const loadConversations = useCallback(async (selectFirst = false) => {
    const response = await fetch("/api/conversations", { cache: "no-store" });
    const data = (await response.json()) as { conversations: Conversation[] };

    setConversations(data.conversations);

    if (selectFirst) {
      setActiveConversationId((current) => current ?? data.conversations[0]?.id ?? null);
    }
  }, []);

  const loadMessages = useCallback(async (conversationId: string) => {
    const response = await fetch(`/api/conversations/${conversationId}/messages`, {
      cache: "no-store"
    });

    if (!response.ok) return;

    const data = (await response.json()) as { messages: Message[] };
    setMessages(data.messages);
    setToolTimeline([]);
  }, []);

  useEffect(() => {
    void loadConversations(true);
  }, [loadConversations]);

  useEffect(() => {
    if (!activeConversationId) return;
    void loadMessages(activeConversationId);
  }, [activeConversationId, loadMessages]);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth"
    });
  }, [messages]);

  async function createConversation() {
    const response = await fetch("/api/conversations", {
      method: "POST"
    });
    const data = (await response.json()) as { conversation: Conversation };

    setConversations((current) => [data.conversation, ...current]);
    setActiveConversationId(data.conversation.id);
    setMessages([]);
    setToolTimeline([]);
  }

  async function submitMessage(event: FormEvent) {
    event.preventDefault();

    const content = input.trim();
    if (!content || isRunning) return;

    let conversationId = activeConversationId;

    if (!conversationId) {
      const response = await fetch("/api/conversations", { method: "POST" });
      const data = (await response.json()) as { conversation: Conversation };
      conversationId = data.conversation.id;
      setActiveConversationId(conversationId);
      setConversations((current) => [data.conversation, ...current]);
    }

    const optimisticUserMessage: Message = {
      id: `local-user-${Date.now()}`,
      role: "user",
      content,
      createdAt: new Date().toISOString()
    };
    const assistantMessageId = `local-assistant-${Date.now()}`;

    setMessages((current) => [
      ...current,
      optimisticUserMessage,
      {
        id: assistantMessageId,
        role: "assistant",
        content: "",
        createdAt: new Date().toISOString()
      }
    ]);
    setInput("");
    setIsRunning(true);
    setToolTimeline([]);

    try {
      const response = await fetch(`/api/conversations/${conversationId}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ content })
      });

      if (!response.ok || !response.body) {
        throw new Error("Agent request failed.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) continue;
          handleRunEvent(JSON.parse(line) as RunEvent, assistantMessageId);
        }
      }

      await loadConversations();
    } catch (error) {
      const message = error instanceof Error ? error.message : "请求失败";
      setMessages((current) =>
        current.map((item) =>
          item.id === assistantMessageId ? { ...item, content: `运行失败：${message}` } : item
        )
      );
    } finally {
      setIsRunning(false);
    }
  }

  function handleRunEvent(event: RunEvent, assistantMessageId: string) {
    if (event.type === "text_delta") {
      setMessages((current) =>
        current.map((message) =>
          message.id === assistantMessageId
            ? { ...message, content: `${message.content}${event.text}` }
            : message
        )
      );
      return;
    }

    if (event.type === "tool_started") {
      setToolTimeline((current) => [
        ...current,
        {
          id: event.toolCallId,
          name: event.toolName,
          status: "running",
          input: event.input
        }
      ]);
      return;
    }

    if (event.type === "tool_completed") {
      setToolTimeline((current) =>
        current.map((tool) =>
          tool.id === event.toolCallId
            ? {
                ...tool,
                status: event.status === "completed" ? "completed" : "failed",
                output: event.output
              }
            : tool
        )
      );
      return;
    }

    if (event.type === "run_failed") {
      setMessages((current) =>
        current.map((message) =>
          message.id === assistantMessageId
            ? { ...message, content: `运行失败：${event.error}` }
            : message
        )
      );
    }
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="brand">
            <strong>Agent Platform</strong>
            <span>Craft Agent + PI MVP</span>
          </div>
          <button className="icon-button" onClick={createConversation} title="新建对话">
            +
          </button>
        </div>

        <div className="conversation-list">
          {conversations.length === 0 ? (
            <div className="empty-state">还没有对话，点击右上角新建。</div>
          ) : null}

          {conversations.map((conversation) => (
            <button
              className={`conversation-item ${
                conversation.id === activeConversationId ? "active" : ""
              }`}
              key={conversation.id}
              onClick={() => setActiveConversationId(conversation.id)}
            >
              <strong>{conversation.title || "新的 Agent 对话"}</strong>
              <span>{formatDate(conversation.updatedAt)}</span>
            </button>
          ))}
        </div>
      </aside>

      <section className="chat-main">
        <div className="chat-header">
          <div>
            <strong>{activeConversation?.title || "新的 Agent 对话"}</strong>
            <span>Craft Agent 负责对话编排，PI 负责工具执行</span>
          </div>
        </div>

        <div className="messages" ref={scrollRef}>
          {messages.length === 0 ? (
            <div className="message assistant">
              <div className="message-label">assistant</div>
              <div className="bubble">
                输入一个任务开始。比如：“帮我分析当前项目文档，并给出 MVP 功能清单。”
              </div>
            </div>
          ) : null}

          {messages.map((message) => (
            <article className={`message ${message.role}`} key={message.id}>
              <div className="message-label">{message.role}</div>
              <div className="bubble">{message.content || (isRunning ? "正在生成..." : "")}</div>
            </article>
          ))}
        </div>

        <form className="composer" onSubmit={submitMessage}>
          <textarea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                void submitMessage(event);
              }
            }}
            placeholder="给 Craft Agent 一个任务，按 Ctrl/⌘ + Enter 发送"
            disabled={isRunning}
          />
          <button className="primary-button" disabled={isRunning || !input.trim()} type="submit">
            {isRunning ? "运行中" : "发送"}
          </button>
        </form>
      </section>

      <aside className="inspector">
        <div className="inspector-header">
          <strong>Tool Timeline</strong>
          <span className="status">{isRunning ? "running" : "idle"}</span>
        </div>
        <div className="inspector-body">
          {toolTimeline.length === 0 ? (
            <div className="empty-state">触发文件、文档、项目或代码分析时会显示 PI 工具调用。</div>
          ) : null}

          {toolTimeline.map((tool) => (
            <section className="tool-card" key={tool.id}>
              <header>
                <span className="tool-name">{tool.name}</span>
                <span className={`status ${tool.status}`}>{tool.status}</span>
              </header>
              <pre>{safeJson({ input: tool.input, output: tool.output })}</pre>
            </section>
          ))}
        </div>
      </aside>
    </main>
  );
}
