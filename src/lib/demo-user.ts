import { prisma } from "./prisma";

export const DEMO_USER_EMAIL = "demo@local.agent";

export async function getDemoUser() {
  return prisma.user.upsert({
    where: { email: DEMO_USER_EMAIL },
    update: {},
    create: {
      email: DEMO_USER_EMAIL,
      name: "Demo User"
    }
  });
}
