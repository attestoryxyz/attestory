import type { MetadataRoute } from "next";
import { BRAND } from "@/config/brand";

export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", allow: ["/", "/api/proof", "/api/health", "/api/services", "/api/log", "/llms.txt"], disallow: ["/api/"] }], sitemap: `${BRAND.url}/sitemap.xml` };
}
