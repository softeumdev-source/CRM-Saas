import path from "node:path";
import { readFile } from "node:fs/promises";
import { Document, Font, Image, Page, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/types";
import type { Valores } from "@/lib/documentos/campos";

/**
 * O CONTRATO, desenhado a partir do Word do cliente.
 *
 * O .docx foi convertido em `documentos/modelos/contrato.json` (parágrafos,
 * tabelas, negritos, cores, listas (a)/(b), caixas ☐ e os [campos]) pelo
 * `scripts/contrato-docx-para-json.py`. Aqui cada bloco vira o mesmo bloco no
 * PDF, com o texto REFLUINDO: uma razão social longa empurra a linha, em vez de
 * estourar uma caixa de tamanho fixo.
 *
 * Fontes: o Word usa Cambria (texto) e Calibri (títulos), que são da
 * Microsoft. Caladea e Carlito são as equivalentes livres, com as MESMAS
 * medidas — o texto quebra nos mesmos lugares. `Caixas.ttf` é um recorte da
 * DejaVu Sans só com ☐ e ☒.
 *
 * Campo vazio continua aparecendo como no Word: o texto entre colchetes, com o
 * marca-texto amarelo. É de propósito — um contrato não pode sair com um buraco
 * que ninguém vê.
 */

const FONTES = path.join(process.cwd(), "documentos", "fontes");
const LOGO = path.join(process.cwd(), "documentos", "modelos", "contrato-logo.png");

let fontesRegistradas = false;
function registrarFontes() {
  if (fontesRegistradas) return;
  Font.register({
    family: "Caladea",
    fonts: [
      { src: path.join(FONTES, "Caladea-Regular.ttf") },
      { src: path.join(FONTES, "Caladea-Bold.ttf"), fontWeight: 700 },
      { src: path.join(FONTES, "Caladea-Italic.ttf"), fontStyle: "italic" },
    ],
  });
  Font.register({
    family: "Carlito",
    fonts: [
      { src: path.join(FONTES, "Carlito-Regular.ttf") },
      { src: path.join(FONTES, "Carlito-Bold.ttf"), fontWeight: 700 },
      { src: path.join(FONTES, "Carlito-Italic.ttf"), fontStyle: "italic" },
    ],
  });
  Font.register({ family: "Caixas", src: path.join(FONTES, "Caixas.ttf") });
  // Português não se hifeniza com o dicionário inglês do react-pdf.
  Font.registerHyphenationCallback((palavra) => [palavra]);
  fontesRegistradas = true;
}

// --------------------------------------------------------------- estrutura

type Run = {
  t: string;
  b?: 1;
  i?: 1;
  c?: string;
  sz?: number;
  hl?: 1;
  f?: "sans";
  caps?: 1;
  ls?: number;
  campo?: string;
  chk?: string;
  img?: string;
  w?: number;
  h?: number;
};
type Borda = [string | null, number];
type Paragrafo = {
  k: "p";
  st?: string;
  al?: "c" | "j" | "l" | "r";
  sb?: number;
  sa?: number;
  lh?: number;
  lhx?: 1;
  il?: number;
  ih?: number;
  kn?: 1;
  bg?: string;
  bl?: Borda;
  bb?: Borda;
  bt?: Borda;
  rot?: string;
  pb?: 1;
  r: Run[];
};
type Celula = { b: Bloco[]; sp?: number; bg?: string; va?: string; bd?: Partial<Record<"t" | "b" | "l" | "r", Borda>> };
type Tabela = {
  k: "t";
  g: number[];
  rows: { h?: 1; c: Celula[] }[];
  bd?: Partial<Record<"top" | "bottom" | "left" | "right" | "insideH" | "insideV", Borda>>;
};
type Bloco = Paragrafo | Tabela;

let estrutura: Promise<{ blocos: Bloco[] }> | null = null;
function carregarEstrutura() {
  estrutura ??= readFile(path.join(process.cwd(), "documentos", "modelos", "contrato.json"), "utf8").then(
    (t) => JSON.parse(t) as { blocos: Bloco[] },
  );
  return estrutura;
}

// --------------------------------------------------------------- estilo

const TINTA = "#23262D";
/** O que cada estilo do Word acrescenta ao Normal. */
const DO_ESTILO: Record<string, { sb?: number; sa?: number; sans?: true; b?: true; c?: string; sz?: number; kn?: true }> = {
  Heading1: { sb: 18, sa: 8, sans: true, b: true, c: "1E2A47", sz: 10, kn: true },
  Heading3: { sb: 14, sa: 6, sans: true, b: true, c: "1E2A47", sz: 10, kn: true },
  Title: { sa: 4, sans: true, b: true, c: "1E2A47", sz: 15 },
};
const ALINHAMENTO = { c: "center", j: "justify", l: "left", r: "right" } as const;
const cor = (c: string | null | undefined, padrao = "D5DAE3") => `#${c && c !== "auto" ? c : padrao}`;

function estiloDoRun(r: Run, p: Paragrafo, preenchido: boolean): Style {
  const e = DO_ESTILO[p.st || ""] || {};
  return {
    fontFamily: r.f === "sans" || e.sans ? "Carlito" : "Caladea",
    fontWeight: r.b || e.b ? 700 : 400,
    fontStyle: r.i ? "italic" : "normal",
    color: cor(r.c || e.c, TINTA.slice(1)),
    fontSize: r.sz || e.sz || 11,
    letterSpacing: r.ls || 0,
    textTransform: r.caps ? "uppercase" : "none",
    // Marca-texto só no [campo] que continua vazio.
    backgroundColor: r.hl && !preenchido ? "#FFF0A0" : undefined,
  };
}

function textoDoRun(r: Run, valores: Valores): { texto: string; preenchido: boolean } {
  if (r.campo) {
    const v = String(valores[r.campo] ?? "").trim();
    return v ? { texto: v, preenchido: true } : { texto: r.t, preenchido: false };
  }
  return { texto: r.t.replace(/\t/g, " "), preenchido: false };
}

function Runs({ runs, p, valores }: { runs: Run[]; p: Paragrafo; valores: Valores }) {
  return (
    <>
      {runs.map((r, i) => {
        if (r.chk) {
          return (
            <Text key={i} style={{ fontFamily: "Caixas", fontSize: (r.sz || 10) + 1, color: "#1E2A47" }}>
              {valores[r.chk] === true ? "☒" : "☐"}
            </Text>
          );
        }
        if (r.img) return null;
        const { texto, preenchido } = textoDoRun(r, valores);
        const estilo = estiloDoRun(r, p, preenchido);
        // A Caladea nao tem o "●" dos campos do Word; a Carlito tem.
        if (texto.includes("●")) estilo.fontFamily = "Carlito";
        return (
          <Text key={i} style={estilo}>
            {texto}
          </Text>
        );
      })}
    </>
  );
}

/**
 * A altura da linha, em PONTOS e nao em multiplicador: com `Text` aninhado o
 * react-pdf aplica o multiplicador sobre a fonte errada (medido: 1,25 em 11 pt
 * deu 22,5 pt entre linhas, e nao 13,75). O Normal do Word e 13,8 pt exatos.
 * Dentro de tabela o texto e 9,5 pt e o Word o assenta justo, a ~1,2x.
 */
function alturaDaLinha(p: Paragrafo, emTabela = false): string {
  const e = DO_ESTILO[p.st || ""] || {};
  const tamanho = p.r.find((r) => r.sz)?.sz || e.sz || 11;
  let pontos: number;
  if (p.lh && p.lhx) pontos = p.lh;
  else if (p.lh) pontos = p.lh * tamanho * 1.17;
  else if (emTabela) pontos = tamanho * 1.22;
  else pontos = 13.8;
  return `${Math.max(pontos, tamanho * 1.08).toFixed(2)}pt`;
}

function bordas(p: Paragrafo): Style {
  const s: Style = {};
  if (p.bl) Object.assign(s, { borderLeftWidth: p.bl[1], borderLeftColor: cor(p.bl[0]), paddingLeft: 6 });
  if (p.bb) Object.assign(s, { borderBottomWidth: p.bb[1], borderBottomColor: cor(p.bb[0]), paddingBottom: 3 });
  if (p.bt) Object.assign(s, { borderTopWidth: p.bt[1], borderTopColor: cor(p.bt[0]), paddingTop: 3 });
  if (p.bg) s.backgroundColor = cor(p.bg);
  return s;
}

function ParagrafoPdf({ p, valores, recuoExtra = 0, emTabela = false }: { p: Paragrafo; valores: Valores; recuoExtra?: number; emTabela?: boolean }) {
  const e = DO_ESTILO[p.st || ""] || {};
  const imagem = p.r.find((r) => r.img);
  const caixa: Style = {
    marginTop: p.sb ?? e.sb ?? 0,
    marginBottom: p.sa ?? e.sa ?? 0,
    ...bordas(p),
  };
  const texto: Style = { textAlign: ALINHAMENTO[p.al || "l"], lineHeight: alturaDaLinha(p, emTabela) };
  const mantem = p.kn || e.kn ? { minPresenceAhead: 36 } : {};

  if (imagem) {
    return (
      <View style={{ ...caixa, alignItems: p.al === "c" ? "center" : p.al === "r" ? "flex-end" : "flex-start" }}>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image, nao <img> */}
        <Image src={LOGO} style={{ width: imagem.w, height: imagem.h }} />
      </View>
    );
  }

  // Item com rótulo pendurado: "2.1.<tab>texto", "(a) texto" ou "☐<tab>Módulo".
  let rotulo: Run[] | null = null;
  let corpo = p.r;
  if (p.rot) {
    rotulo = [{ t: p.rot }];
    corpo = p.r.map((r, i) => (i === 0 ? { ...r, t: r.t.replace(/^\t/, "") } : r));
  } else if (p.ih) {
    const idx = p.r.findIndex((r) => r.t.includes("\t"));
    if (idx >= 0) {
      const [antes, ...resto] = p.r[idx].t.split("\t");
      rotulo = [...p.r.slice(0, idx), ...(antes ? [{ ...p.r[idx], t: antes }] : [])];
      corpo = [{ ...p.r[idx], t: resto.join(" ") }, ...p.r.slice(idx + 1)];
      if (rotulo.length === 0) rotulo = null;
    }
  }

  const recuo = (p.il || 0) + recuoExtra;
  if (rotulo && p.ih) {
    return (
      <View style={{ ...caixa, flexDirection: "row", paddingLeft: Math.max(recuo - p.ih, 0) }} {...mantem} break={!!p.pb}>
        <View style={{ width: p.ih }}>
          <Text style={{ lineHeight: alturaDaLinha(p, emTabela) }}>
            <Runs runs={rotulo} p={p} valores={valores} />
          </Text>
        </View>
        <Text style={{ ...texto, flex: 1 }}>
          <Runs runs={corpo} p={p} valores={valores} />
        </Text>
      </View>
    );
  }

  const vazio = corpo.every((r) => !r.t && !r.chk);
  return (
    <View style={{ ...caixa, paddingLeft: (caixa.paddingLeft as number | undefined) ?? recuo }} {...mantem} break={!!p.pb}>
      <Text style={texto}>{vazio ? " " : <Runs runs={corpo} p={p} valores={valores} />}</Text>
    </View>
  );
}

function TabelaPdf({ t, valores }: { t: Tabela; valores: Valores }) {
  const bd = t.bd || {};
  return (
    <View style={{ marginTop: 4, marginBottom: 8 }}>
      {t.rows.map((row, ri) => {
        let col = 0;
        return (
          // A linha inteira muda de pagina junto (o rotulo nao fica de um lado
          // da quebra e o texto do outro), e o cabecalho nao fica sozinho no pe.
          <View key={ri} style={{ flexDirection: "row" }} wrap={false} minPresenceAhead={row.h ? 40 : undefined}>
            {row.c.map((c, ci) => {
              const span = c.sp || 1;
              const largura = t.g.slice(col, col + span).reduce((a, b) => a + b, 0);
              col += span;
              const ultimaLinha = ri === t.rows.length - 1;
              const ultimaColuna = ci === row.c.length - 1;
              const lado = (
                k: "t" | "b" | "l" | "r",
                externo: Borda | undefined,
                interno: Borda | undefined,
                ehExterno: boolean,
              ): Borda | undefined => c.bd?.[k] ?? (ehExterno ? externo : interno);
              const topo = lado("t", bd.top, bd.insideH, ri === 0);
              const base = lado("b", bd.bottom, bd.insideH, ultimaLinha);
              const esq = lado("l", bd.left, bd.insideV, ci === 0);
              const dir = lado("r", bd.right, bd.insideV, ultimaColuna);
              return (
                <View
                  key={ci}
                  style={{
                    width: largura,
                    paddingVertical: 3,
                    paddingHorizontal: 5,
                    backgroundColor: c.bg ? cor(c.bg) : undefined,
                    justifyContent: c.va === "center" ? "center" : c.va === "bottom" ? "flex-end" : "flex-start",
                    ...(topo && ri === 0 ? { borderTopWidth: topo[1], borderTopColor: cor(topo[0]) } : {}),
                    ...(base ? { borderBottomWidth: base[1], borderBottomColor: cor(base[0]) } : {}),
                    ...(esq && ci === 0 ? { borderLeftWidth: esq[1], borderLeftColor: cor(esq[0]) } : {}),
                    ...(dir ? { borderRightWidth: dir[1], borderRightColor: cor(dir[0]) } : {}),
                  }}
                >
                  {c.b.map((b, bi) => (
                    <BlocoPdf key={bi} b={b} valores={valores} emTabela />
                  ))}
                </View>
              );
            })}
          </View>
        );
      })}
    </View>
  );
}

function BlocoPdf({ b, valores, emTabela = false }: { b: Bloco; valores: Valores; emTabela?: boolean }) {
  return b.k === "t" ? <TabelaPdf t={b} valores={valores} /> : <ParagrafoPdf p={b} valores={valores} emTabela={emTabela} />;
}

// --------------------------------------------------------------- página

const MARGEM = { top: 75, bottom: 65, left: 80, right: 65 };

function Cabecalho() {
  // Da página 2 em diante: a primeira tem o cabeçalho grande no próprio corpo.
  return (
    <View
      fixed
      style={{ position: "absolute", top: 31, left: MARGEM.left, right: MARGEM.right }}
      render={({ pageNumber }) =>
        pageNumber === 1 ? null : (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              borderBottomWidth: 0.5,
              borderBottomColor: "#D5DAE3",
              paddingBottom: 4,
            }}
          >
            {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image, nao <img> */}
            <Image src={LOGO} style={{ width: 12.5, height: 12 }} />
            <Text style={{ fontFamily: "Carlito", fontWeight: 700, fontSize: 8, color: "#1E2A47", letterSpacing: 2, marginLeft: 6 }}>
              SOFTEUM FLOW
            </Text>
            <Text style={{ fontFamily: "Carlito", fontSize: 7, color: "#6B7280", marginLeft: "auto" }}>
              Contrato de Licenciamento de Uso de Software e Prestação de Serviços Tecnológicos
            </Text>
          </View>
        )
      }
    />
  );
}

function Rodape() {
  return (
    <View
      fixed
      style={{
        position: "absolute",
        bottom: 28,
        left: MARGEM.left,
        right: MARGEM.right,
        flexDirection: "row",
        alignItems: "flex-end",
        borderTopWidth: 0.5,
        borderTopColor: "#D5DAE3",
        paddingTop: 4,
      }}
    >
      <Text style={{ fontFamily: "Carlito", fontSize: 6.5, color: "#6B7280", letterSpacing: 0.3 }}>
        SOFTEUM SISTEMAS INTELIGENTES LTDA. · CNPJ 66.658.210/0001-80
      </Text>
      <Text
        style={{ fontFamily: "Carlito", fontSize: 7, color: "#6B7280", marginLeft: "auto" }}
        render={({ pageNumber, totalPages }) => `Rubricas: ________  ________      Página ${pageNumber} de ${totalPages}`}
      />
    </View>
  );
}

export async function renderizarContrato(valores: Valores): Promise<Uint8Array> {
  registrarFontes();
  const { blocos } = await carregarEstrutura();
  const buffer = await renderToBuffer(
    <Document title="Contrato de Licenciamento de Uso de Software · Softeum Flow" author="Softeum" creator="Softeum">
      <Page
        size="A4"
        style={{
          paddingTop: MARGEM.top,
          paddingBottom: MARGEM.bottom,
          paddingLeft: MARGEM.left,
          paddingRight: MARGEM.right,
          fontFamily: "Caladea",
          fontSize: 11,
          color: TINTA,
        }}
      >
        <Cabecalho />
        {blocos.map((b, i) => (
          <BlocoPdf key={i} b={b} valores={valores} />
        ))}
        <Rodape />
      </Page>
    </Document>,
  );
  return new Uint8Array(buffer);
}
