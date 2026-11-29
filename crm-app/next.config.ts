import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Os modelos dos documentos (PDFs, contrato.json, fontes) sao lidos do disco
  // em tempo de execucao; sem isto a Vercel nao os leva para a funcao.
  outputFileTracingIncludes: {
    "/api/documentos/*": ["./documentos/**/*"],
    "/api/propostas/gerar": ["./documentos/**/*"],
  },
  turbopack: {
    resolveAlias: {
      canvas: { browser: "" },
    },
  },
  webpack: (config) => {
    config.resolve.alias.canvas = false;
    return config;
  },
};

export default nextConfig;
