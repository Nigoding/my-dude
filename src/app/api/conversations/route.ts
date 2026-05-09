import { NextResponse } from "next/server";
import { getDemoUser } from "@/lib/demo-user";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await getDemoUser();
  const conversations = await prisma.conversation.findMany({
    where: { userId: user.id },
    orderBy: { updatedAt: "desc" },
    include: {
      messages: {
        orderBy: { createdAt: "desc" },
        take: 1
      }
    }
  });

  return NextResponse.json({ conversations });
}

export async function POST() {
  const user = await getDemoUser();
  const conversation = await prisma.conversation.create({
    data: {
      userId: user.id,
      title: "新的 Agent 对话"
    }
  });

  return NextResponse.json({ conversation });
}
