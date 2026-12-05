import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return {
      // /map stays static. A link to a point (?lat=&lon= from "Del", Stedsprofil,
      // the peak links or the MCP tool) is served by the dynamic /map/punkt
      // instead, which renders the point's height into the HTML. The browser
      // keeps the /map URL. beforeFiles, because /map is itself a page and would
      // win over an afterFiles rewrite.
      beforeFiles: [
        {
          source: "/map",
          has: [
            { type: "query", key: "lat" },
            { type: "query", key: "lon" },
          ],
          destination: "/map/punkt",
        },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  async redirects() {
    return [
      // /energi is now the category landing page; the energy MAP moved to /energikart.
      // For existing deep-links that include map coordinates (Stedsprofil, social
      // shares of pinned locations), redirect to the map. Bare /energi serves the
      // new category page.
      {
        source: "/energi",
        has: [{ type: "query", key: "lat" }],
        destination: "/energikart",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
