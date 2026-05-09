import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { AgentEvent } from "@/lib/agent/types";
import { runCraftAgent, encodeEvent } from "@/lib/agent/craft-agent";
import { toolDefinitions } from "@/lib/agent/tool-registry";
import { getDemoUser } from "@/lib/demo-user";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const messageSchema = z.object({
  content: z.string().min(1).max(12000)
});

type RouteContext = {
  params: {
    id: string;
  };
};

function safeJson(value: unknown) {
  if (value === undefined) return null;
  return JSON.parse(JSON.stringify(value));
}

async function persistAgentEvent(runId: string, event: AgentEvent) {
  if (event.type === "tool_started") {
    await prisma.toolCall.upsert({
      where: { id: event.toolCallId },
      update: {
        toolName: event.toolName,
        input: safeJson(event.input) ?? {},
        status: "running",
        startedAt: new Date()
      },
      create: {
        id: event.toolCallId,
        runId,
        toolName: event.toolName,
        input: safeJson(event.input) ?? {},
        status: "running",
        startedAt: new Date()
      }
    });
  }

  if (event.type === "tool_completed") {
    await prisma.toolCall.updateMany({
      where: {
        id: event.toolCallId,
        runId
      },
      data: {
        status: event.status,
        output: safeJson(event.output),
        completedAt: new Date()
      }
    });
  }
}

export async function GET(_request: NextRequest, { params }: RouteContext) {
  const user = await getDemoUser();
  const conversation = await prisma.conversation.findFirst({
    where: {
      id: params.id,
      userId: user.id
    }
  });

  if (!conversation) {
    return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  }

  const messages = await prisma.message.findMany({
    where: { conversationId: params.id },
    orderBy: { createdAt: "asc" }
  });

  return NextResponse.json({ messages });
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  const user = await getDemoUser();
  const body = messageSchema.safeParse(await request.json());

  if (!body.success) {
    return NextResponse.json({ error: "Message content is required." }, { status: 400 });
  }

  const conversation = await prisma.conversation.findFirst({
    where: {
      id: params.id,
      userId: user.id
    }
  });

  if (!conversation) {
    return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  }

  const userMessage = await prisma.message.create({
    data: {
      conversationId: params.id,
      role: "user",
      content: body.data.content
    }
  });

  const run = await prisma.agentRun.create({
    data: {
      conversationId: params.id,
      status: "running",
      startedAt: new Date()
    }
  });

  await prisma.conversation.update({
    where: { id: params.id },
    data: {
      title: conversation.title === "新的 Agent 对话" ? body.data.content.slice(0, 36) : conversation.title
    }
  });

  const stream = new ReadableStream({
    async start(controller) {
      let finalContent = "";

      try {
        const messages = await prisma.message.findMany({
          where: { conversationId: params.id },
          orderBy: { createdAt: "asc" },
          take: 30
        });

        for await (const event of runCraftAgent({
          userId: user.id,
          conversationId: params.id,
          runId: run.id,
          messages,
          tools: toolDefinitions
        })) {
          await persistAgentEvent(run.id, event);

          if (event.type === "run_completed") {
            finalContent = event.content;
          }

          controller.enqueue(encodeEvent(event));
        }

        await prisma.message.create({
          data: {
            conversationId: params.id,
            role: "assistant",
            content: finalContent
          }
        });

        await prisma.agentRun.update({
          where: { id: run.id },
          data: {
            status: "completed",
            completedAt: new Date()
          }
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown agent error.";

        await prisma.agentRun.update({
          where: { id: run.id },
          data: {
            status: "failed",
            error: message,
            completedAt: new Date()
          }
        });

        controller.enqueue(encodeEvent({ type: "run_failed", error: message }));
      } finally {
        controller.close();
      }
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no"
    }
  });
}
