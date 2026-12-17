import { authenticate } from "../shopify.server";
import prisma from "../db.server";

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);

  const stored = await prisma.session.findMany({
    where: { shop: session.shop },
    select: {
      id: true,
      isOnline: true,
      expires: true,
      refreshToken: true,
      refreshTokenExpires: true,
    },
  });

  return Response.json({
    shop: session.shop,
    sessions: stored.map(s => ({
      isOnline: s.isOnline,
      expires: s.expires,
      hasRefreshToken: !!s.refreshToken,
      refreshTokenExpires: s.refreshTokenExpires,
    })),
  });
};
