// Busca vagas novas de IA na Gupy, filtra pelo config.json (3 frentes: implantação, automação, dev),
// analisa as novas com a API do Claude (nota + carta), guarda em vagas.json e gera VAGAS-NOVAS.md.
// Uso: node buscar-vagas.mjs               (busca + análise IA + notificação)
//      node buscar-vagas.mjs --silencioso  (sem notificação)
//      node buscar-vagas.mjs --sem-ia      (sem análise IA)
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(fs.readFileSync(path.join(DIR, "config.json"), "utf8"));
const DB = path.join(DIR, "vagas.json");
const db = fs.existsSync(DB) ? JSON.parse(fs.readFileSync(DB, "utf8")) : {};
const salvar = () => fs.writeFileSync(DB, JSON.stringify(db, null, 2));

const norm = (s) => (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const palavras = (s) => norm(s).split(/[^a-z0-9.()]+/).filter(Boolean);
const temTermo = (titulo, lista) => {
  const t = norm(titulo), ws = new Set(palavras(titulo));
  return lista.some((x) => {
    const n = norm(x);
    return n.includes(" ") ? t.includes(n) : ws.has(n);
  });
};
const NOMES_FRENTE = { implantacao: "Implantação", automacao: "Automação", dev: "Dev IA", outra: "Outra" };

async function buscarGupy(termo, local) {
  let url = `https://portal.gupy.io/job-search/term=${encodeURIComponent(termo)}`;
  if (local) url += `&state=${encodeURIComponent(local.estado)}&city=${encodeURIComponent(local.cidade)}`;
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s);
  if (!m) throw new Error("formato da página mudou");
  const lista = JSON.parse(m[1]).props?.pageProps?.initialJobList?.data || [];
  return lista.map((j) => ({
    id: `gupy-${j.id}`,
    fonte: "Gupy",
    titulo: (j.name || "").trim(),
    empresa: j.careerPageName,
    modelo: { remote: "Remoto", hybrid: "Híbrido", "on-site": "Presencial" }[j.workplaceType] || j.workplaceType || "Não informado",
    cidade: [j.city, j.state].filter(Boolean).join(" - "),
    publicada: j.publishedDate,
    prazo: j.applicationDeadline,
    url: j.jobUrl,
    descricao: (j.description || "").slice(0, 8000),
  }));
}

function frenteDoTitulo(titulo) {
  for (const f of ["implantacao", "automacao", "dev"]) if (temTermo(titulo, cfg.frentes[f])) return f;
  return "outra";
}

const MENCIONA_IA = /intelig[eê]ncia artificial|\bia\b|automa[cç][aã]o|automatiza|llm|chatgpt|claude|copilot|gpt|machine learning|agentes?\b/i;

// local = vaga da busca na cidade (config.buscaLocal): aceita título de TI/dev se a descrição citar IA ou automação
function avaliar(v, local = false) {
  const tituloIA = temTermo(v.titulo, cfg.tituloPrecisaTerUm);
  if (!tituloIA && !(local && temTermo(v.titulo, cfg.buscaLocal.tituloTI) && MENCIONA_IA.test(v.descricao))) return null;
  if (temTermo(v.titulo, cfg.excluirSempre)) return null;
  const frente = tituloIA ? frenteDoTitulo(v.titulo) : "outra";
  if (temTermo(v.titulo, cfg.termosDeNivelPleno) && !cfg.plenoSoNasFrentes.includes(frente)) return null;
  const dias = (Date.now() - new Date(v.publicada)) / 864e5;
  if (dias > cfg.diasMaximosDesdePublicacao) return null;
  if (v.modelo === "Remoto") { if (!cfg.aceitarRemoto) return null; }
  else if (cfg.aceitarHibridoPresencialEm.length &&
    !cfg.aceitarHibridoPresencialEm.some((c) => norm(v.cidade).includes(norm(c)))) return null;
  let nota = 1;
  if (temTermo(v.titulo, cfg.bonusSeTituloTiver)) nota += 2;
  if (/claude|anthropic|llm|mcp|agente|genai|generativa/.test(norm(v.titulo + " " + v.descricao))) nota += 1;
  if (v.modelo === "Remoto") nota += 1;
  return { nota, frente };
}

// 1) Busca: termos de IA no Brasil todo + termos de TI/dev só na cidade (buscaLocal)
const novas = [];
const buscas = [
  ...cfg.termosDeBusca.map((termo) => ({ termo })),
  ...(cfg.buscaLocal?.ativa ? cfg.buscaLocal.termos.map((termo) => ({ termo, local: cfg.buscaLocal })) : []),
];
for (const { termo, local } of buscas) {
  try {
    for (const v of await buscarGupy(termo, local)) {
      if (db[v.id]) continue;
      const r = avaliar(v, !!local);
      if (!r) continue;
      db[v.id] = { ...v, ...r, status: "nova", encontradaEm: new Date().toISOString() };
      novas.push(db[v.id]);
    }
  } catch (e) {
    console.error(`[Gupy] "${termo}"${local ? ` (${local.cidade})` : ""}: ${e.message}`);
  }
  await new Promise((r) => setTimeout(r, 1500)); // educado com o servidor
}
for (const v of Object.values(db)) if (!v.frente) v.frente = frenteDoTitulo(v.titulo);
salvar();
console.log(`${novas.length} vaga(s) nova(s).`);
for (const v of novas) console.log(`  + [${v.id}] ${v.titulo} — ${v.empresa} (${v.modelo})`);

// 2) Análise com IA das pendentes ainda não analisadas
if (cfg.analiseIA?.ativa && !process.argv.includes("--sem-ia")) {
  const fila = Object.values(db).filter((v) => v.status === "nova" && !v.analise)
    .sort((a, b) => new Date(b.publicada) - new Date(a.publicada))
    .slice(0, cfg.analiseIA.maxVagasPorRodada ?? 15);
  if (fila.length) {
    try {
      const { analisarVagas, salvarCarta } = await import("./analisar-vagas.mjs");
      console.log(`Analisando ${fila.length} vaga(s) com IA...`);
      await analisarVagas(fila, {
        modelo: cfg.analiseIA.modelo, esforco: cfg.analiseIA.esforco,
        aoAnalisar: (v) => { salvarCarta(v); salvar(); },
      });
    } catch (e) {
      console.error(`[IA] análise indisponível: ${e.message}`);
    }
  }
}

// 3) Relatório
const pendentes = Object.values(db).filter((v) => v.status === "nova").sort((a, b) =>
  (b.analise?.nota ?? -1) - (a.analise?.nota ?? -1) || b.nota - a.nota || new Date(b.publicada) - new Date(a.publicada));
const celula = (s) => String(s ?? "").replace(/\|/g, "/").replace(/\n/g, " ");
const linhas = [
  `# Vagas pendentes (${pendentes.length}) — atualizado ${new Date().toLocaleString("pt-BR")}`,
  "",
  "Para se candidatar, diga ao Claude: **\"candidata nas vagas gupy-XXXX, gupy-YYYY\"** · Para descartar: **\"descarta gupy-XXXX\"**",
  "Nota IA = análise do Claude comparando a vaga com o seu currículo (carta pronta em `cartas/<id>.md`).",
  "",
  "| Nota IA | Recom. | ID | Vaga | Empresa | Frente | Modelo | Local | Publicada | Por quê |",
  "|---|---|---|---|---|---|---|---|---|---|",
  ...pendentes.map((v) => {
    const a = v.analise;
    return `| ${a ? `**${a.nota}**/10` : "—"} | ${a ? { candidatar: "✅", talvez: "🤔", pular: "⛔" }[a.recomendacao] ?? "" : ""} | \`${v.id}\` | [${celula(v.titulo)}](${v.url}) | ${celula(v.empresa)} | ${NOMES_FRENTE[a?.frente ?? v.frente] ?? ""} | ${v.modelo} | ${celula(v.cidade) || "-"} | ${new Date(v.publicada).toLocaleDateString("pt-BR")} | ${celula(a?.resumo)} |`;
  }),
];
fs.writeFileSync(path.join(DIR, "VAGAS-NOVAS.md"), linhas.join("\n") + "\n");
console.log(`${pendentes.length} pendente(s) no relatório.`);

// 4) Notificação no Windows
if (novas.length && !process.argv.includes("--silencioso")) {
  const boas = novas.filter((v) => (v.analise?.nota ?? 0) >= 7);
  const msg = (boas.length
    ? `${boas.length} vaga(s) com nota alta: ${boas.slice(0, 3).map((v) => `${v.titulo} (${v.analise.nota}/10)`).join("; ")}`
    : `${novas.length} vaga(s) nova(s) de IA: ${novas.slice(0, 3).map((v) => v.titulo).join("; ")}`).replace(/'/g, "");
  const ps = `Add-Type -AssemblyName System.Windows.Forms; $n=New-Object System.Windows.Forms.NotifyIcon; ` +
    `$n.Icon=[System.Drawing.SystemIcons]::Information; $n.Visible=$true; ` +
    `$n.ShowBalloonTip(15000,'Vagas de IA','${msg.slice(0, 250)}','Info'); Start-Sleep 16; $n.Dispose()`;
  execFile("powershell.exe", ["-NoProfile", "-WindowStyle", "Hidden", "-Command", ps], () => {});
}
