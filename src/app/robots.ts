import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/email";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/host", "/trips", "/saved", "/api", "/auth", "/reset-password", "/verify-email"],
    },
    sitemap: `${appUrl()}/sitemap.xml`,
  };
}
